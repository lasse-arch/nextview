"use server";

import { headers } from "next/headers";
import { guardSiteAdmin } from "@/lib/sites/access";
import { tourUrl } from "@/lib/public-urls";
import { tourAdStats, toursOfSite, type AdTourStat } from "@/lib/sites/ad-tours";

export type AdTour = { slug: string; name: string; published: boolean; url: string };

/** Annoncer: the customer's tours an ad can send into, and each campaign's visits in them (lib/sites/ad-tours.ts). */
export async function adTours(siteId: string): Promise<{ tours: AdTour[]; stats: Record<string, AdTourStat> } | null> {
  if (!(await guardSiteAdmin()) || typeof siteId !== "string") return null;
  const rows = await toursOfSite(siteId);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? "arpo.nextview360.dk"}`;
  const tours = rows.map((t) => ({ slug: t.slug, name: t.name, published: t.published, url: tourUrl(t.slug, origin, t.liveVersion != null) }));
  return { tours, stats: await tourAdStats(tours.map((t) => t.slug)) };
}
