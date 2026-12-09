import "server-only";
import { prisma } from "@/lib/db";
import { metaAdDays, metaAdsOf, metaConfigured } from "@/lib/meta-ads";
import { strategyOf } from "@/lib/sites/strategy";
import type { OverviewData } from "@/lib/sites/ad-overview";

/*
 * Annoncer → Overblik: the numbers of the ads Arpo made in Meta, per ad per day, copied into SiteAdDay so the overview
 * (and the customer's /kunde) never waits on Meta. The nightly cron (api/cron/ad-insights) runs it for every site, and
 * "Hent tallene nu" for one. Meta keeps adjusting the last days for a while (late conversions), so the last 3 days are
 * always fetched again; a campaign with nothing stored yet gets its last 90 days.
 */

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function syncSiteAds(siteId: string): Promise<{ ok: true; campaigns: number; rows: number } | { ok: false; error: string }> {
  if (!metaConfigured()) return { ok: false, error: "Meta er ikke forbundet endnu." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const campaigns = strategyOf(site.strategy).campaigns.filter((c) => c.channel === "meta" && c.meta.campaign);
  const today = new Date();
  let rows = 0;
  const errors: string[] = [];
  for (const c of campaigns) {
    const ads = await metaAdsOf(c.meta.campaign);
    if (!ads.ok) {
      errors.push(ads.error);
      continue;
    }
    for (const a of ads.ads)
      await prisma.siteMetaAd.upsert({ where: { id: a.id }, create: { id: a.id, siteId, campaignId: c.id, name: a.name, status: a.status }, update: { siteId, campaignId: c.id, name: a.name, status: a.status } });
    const known = new Set(ads.ads.map((a) => a.id));
    const last = await prisma.siteAdDay.findFirst({ where: { siteId, ad: { campaignId: c.id } }, orderBy: { day: "desc" }, select: { day: true } });
    const from = new Date(today);
    from.setUTCDate(from.getUTCDate() - (last ? Math.min(90, Math.max(3, Math.ceil((today.getTime() - last.day.getTime()) / 86_400_000) + 3)) : 90));
    const r = await metaAdDays(c.meta.campaign, ymd(from), ymd(today));
    if (!r.ok) {
      errors.push(r.error);
      continue;
    }
    for (const d of r.days) {
      // An ad the list above didn't have (deleted in Ads Manager since): kept with the name the numbers carry.
      if (!known.has(d.ad)) {
        await prisma.siteMetaAd.upsert({ where: { id: d.ad }, create: { id: d.ad, siteId, campaignId: c.id, name: d.name, status: "DELETED" }, update: {} });
        known.add(d.ad);
      }
      const day = new Date(`${d.day}T00:00:00Z`);
      const data = { spend: d.spend, impressions: d.impressions, clicks: d.clicks, leads: d.leads };
      await prisma.siteAdDay.upsert({ where: { adId_day: { adId: d.ad, day } }, create: { adId: d.ad, siteId, day, ...data }, update: data });
      rows++;
    }
  }
  if (errors.length && !rows) return { ok: false, error: errors[0] };
  return { ok: true, campaigns: campaigns.length, rows };
}

/** Every site with a campaign in Meta - for the nightly cron. */
export async function sitesWithMetaAds(): Promise<string[]> {
  const sites = await prisma.site.findMany({ select: { id: true, strategy: true } });
  return sites.filter((s) => strategyOf(s.strategy).campaigns.some((c) => c.channel === "meta" && c.meta.campaign)).map((s) => s.id);
}

const cph = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * What Annoncer → Overblik and /kunde's "Jeres annoncer" show (lib/sites/ad-overview.ts works it out): the Meta
 * campaigns Arpo made, their ads and their days for the last 180 days, and the site's own henvendelser with one of the
 * campaigns' tags - only the day and the tag, never who wrote. The caller has already checked who is asking.
 */
export async function loadOverview(siteId: string): Promise<OverviewData | null> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  if (!site) return null;
  const campaigns = strategyOf(site.strategy).campaigns.filter((c) => c.channel === "meta" && c.meta.campaign);
  const since = new Date(Date.now() - 181 * 86_400_000);
  const tags = campaigns.map((c) => c.tag || slugOf(c.name)).filter(Boolean);
  const [ads, days, leads] = await Promise.all([
    prisma.siteMetaAd.findMany({ where: { siteId, campaignId: { in: campaigns.map((c) => c.id) } }, select: { id: true, campaignId: true, name: true, status: true, updatedAt: true } }),
    prisma.siteAdDay.findMany({ where: { siteId, day: { gte: since } }, select: { adId: true, day: true, spend: true, impressions: true, clicks: true, leads: true }, orderBy: { day: "asc" } }),
    tags.length ? prisma.siteLead.findMany({ where: { siteId, utmCampaign: { in: tags }, createdAt: { gte: since } }, select: { utmCampaign: true, createdAt: true } }) : Promise.resolve([]),
  ]);
  const known = new Set(ads.map((a) => a.id));
  return {
    today: cph.format(new Date()),
    ads: ads.map(({ id, campaignId, name, status }) => ({ id, campaignId, name, status })),
    days: days.filter((d) => known.has(d.adId)).map((d) => ({ ad: d.adId, day: d.day.toISOString().slice(0, 10), spend: d.spend, impressions: d.impressions, clicks: d.clicks, leads: d.leads })),
    leads: leads.map((l) => ({ day: cph.format(l.createdAt), tag: l.utmCampaign ?? "" })),
    campaigns: campaigns.map((c) => ({ id: c.id, name: c.name || "Kampagne", tag: c.tag || slugOf(c.name), daily: c.metaDaily, start: c.start, end: "", max: 0, status: c.meta.status })),
    fetchedAt: ads.length ? new Date(Math.max(...ads.map((a) => a.updatedAt.getTime()))).toISOString() : null,
  };
}

/** The campaign's tag when none is written - the same as the link's utm_campaign (ads-panel.tsx slug). */
const slugOf = (s: string) =>
  s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
