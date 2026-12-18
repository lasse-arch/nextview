import "server-only";
import { prisma } from "@/lib/db";
import { dataForSeoReady, googleResults, phoneResult, placeFor, placeOf, searchVolumes } from "@/lib/dataforseo";
import { hostOf, MAX_RANK_WORDS, type PhoneRank, type WebRank } from "./seo-watch";
import { strategyOf } from "./strategy";
import type { SiteContent } from "./content";

/*
 * The search words' places on Google, every day (api/cron/site-ranks): for
 * each live site, the strategy's first search words searched on google.dk
 * through DataForSEO (the first 30 results, about 0,04 kr. a word), one
 * SiteRank row per word and day. The weekly SEO watch and the customer's page
 * read the newest day from here instead of searching again.
 *
 * Each word is also searched on a phone from the customer's town (their postcode, else their town, else all of
 * Denmark), the first page only and with Google's AI answer loaded: the phone place, whether Google shows map
 * results and the customer among them, and whether the AI answer uses or names the customer. That is 2 more searches
 * a word (about 0,03 kr.).
 */

/** How deep we look: 100 results = 10 of Google's pages (paid per 10), so the exact place is known down to nr. 100. */
export const RANK_DEPTH = 100;

const today = () => new Date(new Date().toISOString().slice(0, 10));

/** The words for one site: the strategy's search words, at most MAX_RANK_WORDS. */
export function rankWords(strategy: unknown): string[] {
  return [...new Set(strategyOf(strategy).keywords.map((k) => k.trim()).filter(Boolean))].slice(0, MAX_RANK_WORDS);
}

/**
 * The address to look for on Google: the customer's own domain from the content - the old site's before the domain is
 * moved (that is the starting point the launch watch compares with), ours after. Cloudflare's own address is never
 * looked for, it isn't what anybody finds.
 */
async function rankTarget(site: { id: string; liveUrl: string | null }): Promise<{ host: string; name: string; address: SiteContent["business"]["address"] } | null> {
  const v = await prisma.siteVersion.findFirst({ where: { siteId: site.id }, orderBy: { number: "desc" }, select: { content: true } });
  const c = v?.content as unknown as SiteContent | null;
  const own = site.liveUrl ? hostOf(site.liveUrl) : null;
  const host = c?.domain ? hostOf(`https://${c.domain}/`) : own && !own.endsWith(".pages.dev") ? own : null;
  return host ? { host, name: c?.business?.name ?? "", address: c?.business?.address } : null;
}

/** Today's places for one site (words already done today are skipped). Returns how many were searched. A site that isn't out yet is measured too - its starting point. */
export async function rankSite(siteId: string): Promise<{ searched: number; failed: number }> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, liveUrl: true, strategy: true } });
  if (!site) return { searched: 0, failed: 0 };
  const target = await rankTarget(site);
  if (!target) return { searched: 0, failed: 0 };
  const { host } = target;
  // Google's own place for the customer's town; all of Denmark when there is no address or Google doesn't know it.
  const place = await placeFor(target.address).catch(() => null);
  const day = today();
  const done = new Set((await prisma.siteRank.findMany({ where: { siteId, day }, select: { query: true } })).map((r) => r.query));
  const words = rankWords(site.strategy).filter((w) => !done.has(w));
  let searched = 0;
  let failed = 0;
  for (const query of words) {
    try {
      const { items } = await googleResults(query, RANK_DEPTH);
      const hit = placeOf(items, host);
      const top = items.slice(0, 5).map((i) => ({ host: i.domain, title: i.title }));
      // The phone is a bonus: when it fails, the day's computer place is kept without it.
      const phone = await phoneResult(query, place?.code ?? null, host, target.name).then((r) => r.result).catch(() => null);
      const mobile = phone
        ? { mobilePlace: place?.name ?? "Danmark", mobilePosition: phone.position, mapShown: phone.map.shown, mapPosition: phone.map.position, aiShown: phone.ai.shown, aiCited: phone.ai.cited }
        : {};
      await prisma.siteRank.upsert({
        where: { siteId_query_day: { siteId, query, day } },
        create: { siteId, query, day, position: hit?.rank ?? null, url: hit?.url ?? null, top, ...mobile },
        update: { position: hit?.rank ?? null, url: hit?.url ?? null, top, ...mobile },
      });
      searched++;
    } catch {
      failed++;
    }
  }
  return { searched, failed };
}

/** Every live site's places today - and every site whose starting point is being measured before launch (it has places already) - a few sites at a time, within the time given. */
export async function rankAllSites(budgetMs = 270_000): Promise<{ sites: number; searched: number; failed: number; skipped: number }> {
  if (!dataForSeoReady()) return { sites: 0, searched: 0, failed: 0, skipped: 0 };
  const started = Date.now();
  const sites = await prisma.site.findMany({ where: { OR: [{ liveVersion: { not: null } }, { ranks: { some: {} } }] }, select: { id: true, strategy: true }, orderBy: { updatedAt: "asc" } });
  // The words' monthly searches, kept 30 days - all sites' words in one call when some are missing.
  await searchVolumes(sites.flatMap((s) => rankWords(s.strategy))).catch(() => null);
  let searched = 0;
  let failed = 0;
  let i = 0;
  const worker = async () => {
    while (i < sites.length && Date.now() - started < budgetMs) {
      const s = sites[i++];
      const r = await rankSite(s.id).catch(() => ({ searched: 0, failed: 1 }));
      searched += r.searched;
      failed += r.failed;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { sites: Math.min(i, sites.length), searched, failed, skipped: Math.max(0, sites.length - i) };
}

/** The newest day's places for a site, as the SEO watch shows them - null when there are none from the last 3 days. */
export async function latestRanks(siteId: string, host: string): Promise<WebRank[] | null> {
  const newest = await prisma.siteRank.findFirst({ where: { siteId }, orderBy: { day: "desc" }, select: { day: true } });
  if (!newest || Date.now() - newest.day.getTime() > 3 * 86_400_000) return null;
  const rows = await prisma.siteRank.findMany({ where: { siteId, day: newest.day } });
  return rows.map((r) => ({
    query: r.query,
    position: r.position,
    top: ((r.top as { host: string; title: string }[] | null) ?? []).map((t) => ({ host: t.host, title: t.title })),
    page: r.url ? pathOf(r.url, host) : null,
  }));
}

/** Each word's place day by day, the last `days` days (oldest first). */
export async function rankHistory(siteId: string, days = 90): Promise<Record<string, { day: string; position: number | null }[]>> {
  const rows = await prisma.siteRank.findMany({ where: { siteId, day: { gte: new Date(Date.now() - days * 86_400_000) } }, orderBy: { day: "asc" }, select: { query: true, day: true, position: true } });
  const out: Record<string, { day: string; position: number | null }[]> = {};
  for (const r of rows) (out[r.query] ??= []).push({ day: r.day.toISOString().slice(0, 10), position: r.position });
  return out;
}

/** Each word's newest phone measurement (the last 3 days), and the place it was searched from. */
export async function latestPhone(siteId: string): Promise<{ place: string | null; words: Record<string, PhoneRank> }> {
  const rows = await prisma.siteRank.findMany({
    where: { siteId, mobilePlace: { not: null }, day: { gte: new Date(Date.now() - 3 * 86_400_000) } },
    orderBy: { day: "desc" },
    select: { query: true, mobilePlace: true, mobilePosition: true, mapShown: true, mapPosition: true, aiShown: true, aiCited: true },
  });
  const words: Record<string, PhoneRank> = {};
  for (const r of rows) words[r.query] ??= { position: r.mobilePosition, mapShown: Boolean(r.mapShown), mapPosition: r.mapPosition, aiShown: Boolean(r.aiShown), aiCited: Boolean(r.aiCited) };
  return { place: rows[0]?.mobilePlace ?? null, words };
}

function pathOf(url: string, host: string): string | null {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "").endsWith(host.replace(/^www\./, "")) ? u.pathname.replace(/^\/|\/$/g, "") : null;
  } catch {
    return null;
  }
}
