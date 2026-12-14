"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { storeSiteFile } from "@/lib/sites/files";
import { getTourConfig } from "@/lib/tours";
import { tourStartPicture } from "@/lib/tour-start-picture";

/** Only our own published tour addresses: https://tour.nextview360.dk/<slug>. */
const TOUR = /^https:\/\/tour\.nextview360\.dk\/([a-z0-9][a-z0-9-]{0,79})\/?(?:[?#].*)?$/;

/**
 * "Hent fra touren" in the site editor: a picture of the view the tour opens on, stored as one of the site's own
 * pictures. Admins only; the tour is looked up by its address in our own database, never fetched from the link.
 */
export async function pictureFromTour(siteId: string, href: string): Promise<{ ok: true; file: { id: string; url: string; name: string; width: number; height: number; size: number } } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const slug = typeof href === "string" ? TOUR.exec(href.trim())?.[1] : undefined;
  if (!slug) return { ok: false, error: "Linket er ikke en tour på tour.nextview360.dk." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { id: true } });
  if (!site) return { ok: false, error: "Hjemmesiden findes ikke." };
  const tour = await getTourConfig(slug);
  if (!tour) return { ok: false, error: "Touren findes ikke i Arpo." };
  try {
    const picture = await tourStartPicture(tour);
    const file = await storeSiteFile(site.id, `${slug}-start.jpg`, picture, user.name);
    return { ok: true, file };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Billedet kunne ikke laves." };
  }
}
