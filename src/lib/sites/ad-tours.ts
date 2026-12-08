import "server-only";
import { prisma } from "@/lib/db";

/*
 * The tour as an ad's landing page (Annoncer): an ad can send people straight into the customer's tour instead of a
 * page. The campaign's link then points at the tour with the ad's tags; the engine counts the visit under the
 * campaign (TourEvent "ad_visit", label = the campaign's tag) and passes the tags on to the customer's own links, so a
 * lead on their site still counts for the ad. Per campaign tag: how many came into the tour from it, and how many of
 * those pressed a contact or booking button in the tour.
 */

export type AdTourStat = { visits: number; actions: number; mobile: number };

const ACTIONS = ["contact_click", "cta_click", "contact_form", "live_book"];
const DAYS = 120;

/** The tours of the site's customer (the same deal). */
export async function toursOfSite(siteId: string) {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { dealId: true } });
  if (!site?.dealId) return [];
  return prisma.tour.findMany({ where: { dealId: site.dealId }, select: { slug: true, name: true, published: true, liveVersion: true }, orderBy: { name: "asc" }, take: 20 });
}

export async function tourAdStats(slugs: string[]): Promise<Record<string, AdTourStat>> {
  const stats: Record<string, AdTourStat> = {};
  if (!slugs.length) return stats;
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const visits = await prisma.tourEvent.findMany({ where: { tourSlug: { in: slugs }, name: "ad_visit", createdAt: { gte: since } }, select: { session: true, label: true, device: true }, take: 20000 });
  const tagOf = new Map<string, string>();
  for (const v of visits) {
    if (!v.label || tagOf.has(v.session)) continue;
    tagOf.set(v.session, v.label);
    const s = (stats[v.label] ??= { visits: 0, actions: 0, mobile: 0 });
    s.visits++;
    if (v.device === "mobil") s.mobile++;
  }
  if (tagOf.size) {
    const acted = await prisma.tourEvent.findMany({ where: { tourSlug: { in: slugs }, session: { in: [...tagOf.keys()] }, name: { in: ACTIONS }, createdAt: { gte: since } }, select: { session: true }, distinct: ["session"], take: 20000 });
    for (const a of acted) stats[tagOf.get(a.session)!].actions++;
  }
  return stats;
}
