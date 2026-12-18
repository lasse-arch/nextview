"use server";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { adsForMeta, strategyOf, type Campaign, type MetaIds } from "@/lib/sites/strategy";
import sharp from "sharp";
import { createMetaLeads, createMetaPaused, metaAccount, metaCampaignState, metaConfigured, scheduleMeta, setMetaStatus, type MetaAccount } from "@/lib/meta-ads";
import { siteMedia } from "@/lib/sites/renderer";

/** Annoncer → Meta: is the token there, and can it see the site's ad account. */
export async function metaCheck(account: string): Promise<{ ok: true; configured: boolean; account: MetaAccount | null } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  if (!metaConfigured()) return { ok: true, configured: false, account: null };
  const a = String(account ?? "").replace(/^act_/, "");
  if (!a) return { ok: true, configured: true, account: null };
  const r = await metaAccount(a);
  return r.ok ? { ok: true, configured: true, account: r.account } : r;
}

const clicks = new Map<string, number>();

/**
 * "Opret i Meta": the campaign as a paused traffic campaign, ad set and (with a Facebook page) ad in the site's ad account.
 * The account, page, texts and budget come from the saved strategy, never the browser; only the link comes from the
 * page, and it must point at the site's own domain or Nextview360's tours. The ids are saved on the campaign.
 */
export async function metaCreate(siteId: string, campaignId: string, link: string): Promise<{ ok: true; meta: MetaIds } | { ok: false; error: string; meta?: MetaIds }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string" || typeof campaignId !== "string" || typeof link !== "string") return { ok: false, error: "Forkerte oplysninger." };
  const key = `${siteId}:${campaignId}`;
  const last = clicks.get(key) ?? 0;
  if (Date.now() - last < 15_000) return { ok: false, error: "Vent et øjeblik, og prøv igen." };
  clicks.set(key, Date.now());

  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { name: true, strategy: true, draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const s = strategyOf(site.strategy);
  const c = s.campaigns.find((x) => x.id === campaignId);
  if (!c) return { ok: false, error: "Gem kampagnen først (vent et øjeblik, og prøv igen)." };
  if (c.channel !== "meta") return { ok: false, error: "Kampagnen er ikke en Meta-kampagne." };
  if (!s.metaAccount) return { ok: false, error: "Skriv annoncekontoens id under Meta øverst." };
  if (!(c.metaDaily >= 10 && c.metaDaily <= 20000)) return { ok: false, error: "Sæt et dagligt budget på mindst 10 kr." };
  const headline = c.headlines.find((h) => h.trim()) ?? "";
  const text = c.texts.find((t) => t.trim()) ?? "";
  if (s.metaPage && !c.ads.length && (!headline || !text)) return { ok: false, error: "Kampagnen skal have mindst én overskrift og én tekst." };

  // The link must go to the site itself or to one of our tours - never anywhere else.
  const content = (site.draft ?? site.versions[0]?.content ?? {}) as { domain?: unknown };
  const domain = typeof content.domain === "string" ? content.domain.toLowerCase().replace(/^www\./, "") : "";
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { ok: false, error: "Linket er ikke gyldigt." };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (url.protocol !== "https:" || !(host === domain || host === "nextview360.dk" || host.endsWith(".nextview360.dk")) || link.length > 1000) return { ok: false, error: "Linket skal gå til kundens egen side eller touren." };

  const save = async (meta: MetaIds) => {
    // Read again right before writing, so an edit saved meanwhile is kept.
    const fresh = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
    const f = strategyOf(fresh?.strategy);
    for (const x of f.campaigns) if (x.id === campaignId) x.meta = meta;
    await prisma.site.update({ where: { id: siteId }, data: { strategy: f as unknown as Prisma.InputJsonValue } });
  };

  // With ads (audiences and angles): a leads campaign with Advantage+, optimised for contacts and booked meetings.
  if (c.ads.length && c.meta.kind !== "trafik") {
    const pixel = (content as { tags?: { metaPixel?: unknown } }).tags?.metaPixel;
    if (typeof pixel !== "string" || !/^\d{8,20}$/.test(pixel)) return { ok: false, error: "Siden har ingen Meta-pixel (Google og måling). Uden den kan Meta ikke se henvendelserne." };
    if (!/^\d{5,25}$/.test(s.metaPage)) return { ok: false, error: "Skriv Facebook-sidens id under Meta øverst - annoncerne vises fra den." };
    // Only the ads the team ticked, each with its picture or film - the rest wait, and don't hold the others back.
    const ads = adsForMeta(c);
    if (!ads.length) return { ok: false, error: "Vælg mindst én annonce med billede eller film, overskrift og tekst." };
    const slug = (await prisma.site.findUnique({ where: { id: siteId }, select: { slug: true } }))?.slug ?? "";
    const r = await createMetaLeads(
      {
        account: s.metaAccount,
        page: s.metaPage,
        pixel,
        name: c.name || "Kampagne",
        daily: c.metaDaily,
        start: c.start,
        link: url.toString(),
        beneficiary: site.name,
        instagram: s.metaInstagram,
        ads: ads.map((a) => ({ id: a.id, group: a.group, headline: a.headline.trim(), text: a.text.trim(), media: a.media })),
        picture: async (src) => {
          if (!src.startsWith("/site/")) return null;
          const f = await siteMedia(slug, src.slice(6)).catch(() => null);
          if (!f) return null;
          // Meta takes JPEG and PNG; our pictures are WebP.
          return sharp(f.body).rotate().resize({ width: 1440, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer().catch(() => null);
        },
      },
      { campaign: c.meta.campaign, adsets: c.meta.adsets, ads: c.meta.ads, media: c.meta.media },
    );
    const meta: MetaIds = { ...c.meta, ...r.ids, kind: "leads", status: c.meta.status || (r.ids.campaign ? "PAUSED" : ""), at: new Date().toISOString() };
    if (JSON.stringify(r.ids) !== JSON.stringify({ campaign: c.meta.campaign, adsets: c.meta.adsets, ads: c.meta.ads, media: c.meta.media })) await save(meta);
    if (!r.ok) return { ok: false, error: r.error, meta };
    if (r.waiting) return { ok: false, error: `Meta behandler ${r.waiting === 1 ? "en film" : `${r.waiting} film`} endnu. Tryk igen om et minut eller to.`, meta };
    return { ok: true, meta };
  }

  const r = await createMetaPaused(
    { account: s.metaAccount, page: s.metaPage, name: c.name || "Kampagne", daily: c.metaDaily, start: c.start, link: url.toString(), headline, text, beneficiary: site.name, instagram: s.metaInstagram },
    { campaign: c.meta.campaign, adset: c.meta.adset, ad: c.meta.ad }
  );
  const meta: MetaIds = { ...c.meta, ...r.ids, kind: "trafik", status: c.meta.status || (r.ids.campaign ? "PAUSED" : ""), at: new Date().toISOString() };
  if (r.ids.campaign !== c.meta.campaign || r.ids.adset !== c.meta.adset || r.ids.ad !== c.meta.ad) await save(meta);
  return r.ok ? { ok: true, meta } : { ok: false, error: r.error, meta };
}

type RunIds = { campaign: string; adsets: string[]; ads: string[]; pause?: string[] };

/** What goes on (and what is paused) when a campaign runs: for leads only the ticked ads and their ad sets. */
function runIds(c: Campaign, on: boolean): { ok: true; ids: RunIds } | { ok: false; error: string } {
  let ids: RunIds = { campaign: c.meta.campaign, adsets: [...Object.values(c.meta.adsets), c.meta.adset].filter(Boolean), ads: [...Object.values(c.meta.ads), c.meta.ad].filter(Boolean) };
  if (c.meta.kind === "leads") {
    // Only the ticked ads go on; ones created earlier and unticked since are paused.
    const chosen = adsForMeta(c);
    if (on && !chosen.length) return { ok: false, error: "Vælg mindst én annonce med billede eller film." };
    if (on && chosen.some((a) => !c.meta.ads[a.id])) return { ok: false, error: "Ikke alle valgte annoncer er oprettet i Meta endnu. Tryk Gør færdig i Meta først." };
    const keep = new Set(chosen.map((a) => a.id));
    const groups = new Set(chosen.map((a) => a.group));
    ids = {
      campaign: c.meta.campaign,
      ads: chosen.map((a) => c.meta.ads[a.id]),
      adsets: Object.entries(c.meta.adsets).filter(([g]) => groups.has(g)).map(([, id]) => id),
      pause: [...Object.entries(c.meta.ads).filter(([a]) => !keep.has(a)).map(([, id]) => id), ...Object.entries(c.meta.adsets).filter(([g]) => !groups.has(g)).map(([, id]) => id)],
    };
  }
  return { ok: true, ids };
}

const toggles = new Map<string, number>();

/**
 * Tænd / sluk a campaign Arpo created - turning it on spends money, so: team only, the budget comes from the saved
 * campaign (shown in the confirm on the page), it is rate limited, and who did it is written in the campaign's log.
 */
export async function metaToggle(siteId: string, campaignId: string, on: boolean): Promise<{ ok: true; meta: MetaIds; status: string } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string" || typeof campaignId !== "string" || typeof on !== "boolean") return { ok: false, error: "Forkerte oplysninger." };
  const key = `${siteId}:${campaignId}`;
  if (Date.now() - (toggles.get(key) ?? 0) < 5_000) return { ok: false, error: "Vent et øjeblik, og prøv igen." };
  toggles.set(key, Date.now());
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const c = strategyOf(site.strategy).campaigns.find((x) => x.id === campaignId);
  if (!c?.meta.campaign) return { ok: false, error: "Kampagnen er ikke oprettet i Meta endnu." };
  const run = runIds(c, on);
  if (!run.ok) return run;
  const ids = run.ids;
  const r = await setMetaStatus(ids, on);
  if (!r.ok) return r;
  const fresh = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  const f = strategyOf(fresh?.strategy);
  let meta = c.meta;
  for (const x of f.campaigns)
    if (x.id === campaignId) {
      x.meta = { ...x.meta, status: on ? "ACTIVE" : "PAUSED", log: [...x.meta.log, { at: new Date().toISOString(), who: user.name ?? "", what: on ? `Tændt (${x.metaDaily} kr. om dagen)` : "Slukket" }].slice(-30) };
      meta = x.meta;
    }
  await prisma.site.update({ where: { id: siteId }, data: { strategy: f as unknown as Prisma.InputJsonValue } });
  return { ok: true, meta, status: r.status };
}

/** "2026-09-01T07:00" in Danish time as an ISO time with Copenhagen's offset that day ("...T07:00:00+02:00"). */
function cphTime(local: string): string {
  const off = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Copenhagen", timeZoneName: "longOffset" }).formatToParts(new Date(`${local}:00Z`)).find((p) => p.type === "timeZoneName")?.value ?? "GMT+01:00";
  const m = /([+-]\d{2}):?(\d{2})/.exec(off);
  return `${local}:00${m ? `${m[1]}:${m[2]}` : "+01:00"}`;
}

const plans = new Map<string, number>();

/**
 * Planlæg: the campaign starts by itself at a time in the future (and stops after `end`, the whole day included), with
 * a daily budget and at most `max` kr. in all. It spends money, so: team only, the amounts are checked here (the page
 * showed them in the confirm), the team member must tick that the amount is agreed with the customer, it is rate
 * limited, and who planned what is written in the campaign's log.
 */
export async function metaSchedule(
  siteId: string,
  campaignId: string,
  input: { start: string; end: string; daily: number; max: number; agreed: boolean },
): Promise<{ ok: true; meta: MetaIds; metaDaily: number; status: string } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string" || typeof campaignId !== "string" || !input || typeof input !== "object") return { ok: false, error: "Forkerte oplysninger." };
  if (input.agreed !== true) return { ok: false, error: "Sæt flueben i, at beløbet er aftalt med kunden." };
  const start = String(input.start ?? "");
  const end = String(input.end ?? "");
  const daily = Number(input.daily);
  const max = Number(input.max) || 0;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)) return { ok: false, error: "Vælg dag og klokkeslæt for starten." };
  if (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) return { ok: false, error: "Slutdatoen er ikke gyldig." };
  const startAt = new Date(cphTime(start));
  if (!(startAt.getTime() > Date.now() + 5 * 60_000)) return { ok: false, error: "Starten skal ligge mindst 5 minutter ude i fremtiden." };
  if (startAt.getTime() > Date.now() + 366 * 86_400_000) return { ok: false, error: "Starten kan højst ligge et år ude i fremtiden." };
  if (end && end < start.slice(0, 10)) return { ok: false, error: "Slutdatoen ligger før starten." };
  if (!Number.isInteger(daily) || daily < 10 || daily > 20000) return { ok: false, error: "Dagsbudgettet skal være mellem 10 og 20.000 kr." };
  if (!Number.isInteger(max) || max < 0 || max > 10_000_000 || (max > 0 && max < daily)) return { ok: false, error: "Højst i alt skal være mindst ét dagsbudget, eller tomt." };
  const key = `${siteId}:${campaignId}`;
  if (Date.now() - (plans.get(key) ?? 0) < 10_000) return { ok: false, error: "Vent et øjeblik, og prøv igen." };
  plans.set(key, Date.now());

  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const c = strategyOf(site.strategy).campaigns.find((x) => x.id === campaignId);
  if (!c?.meta.campaign || !c.meta.kind) return { ok: false, error: "Kampagnen er ikke oprettet i Meta endnu." };
  const run = runIds(c, true);
  if (!run.ok) return run;
  const r = await scheduleMeta(run.ids, { kind: c.meta.kind, start: cphTime(start), end: end ? cphTime(`${end}T23:59`) : "", hadEnd: Boolean(c.meta.schedule?.end), daily, max, hadMax: Boolean(c.meta.schedule?.max) });
  if (!r.ok) return r;

  const when = (d: Date) => d.toLocaleString("da-DK", { timeZone: "Europe/Copenhagen", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const what = `Planlagt fra ${when(startAt)}${end ? ` til ${new Date(`${end}T12:00:00Z`).toLocaleDateString("da-DK", { day: "numeric", month: "short" })}` : ""}, ${daily} kr./dag${max ? `, højst ${max} kr.` : ""} (aftalt med kunden)`;
  const fresh = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  const f = strategyOf(fresh?.strategy);
  let meta = c.meta;
  for (const x of f.campaigns)
    if (x.id === campaignId) {
      x.metaDaily = daily;
      x.meta = { ...x.meta, status: "ACTIVE", schedule: { start, end, max }, log: [...x.meta.log, { at: new Date().toISOString(), who: user.name ?? "", what: what.slice(0, 120) }].slice(-30) };
      meta = x.meta;
    }
  await prisma.site.update({ where: { id: siteId }, data: { strategy: f as unknown as Prisma.InputJsonValue } });
  return { ok: true, meta, metaDaily: daily, status: r.status };
}

/** The campaign as it stands in Meta (on, off, in review, rejected) and what it has spent and brought in. */
export async function metaState(siteId: string, campaignId: string): Promise<{ ok: true; status: string; spend: number; leads: number } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { strategy: true } });
  const c = site ? strategyOf(site.strategy).campaigns.find((x) => x.id === campaignId) : null;
  if (!c?.meta.campaign) return { ok: false, error: "Ikke oprettet." };
  return metaCampaignState(c.meta.campaign);
}
