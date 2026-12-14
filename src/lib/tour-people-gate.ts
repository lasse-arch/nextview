import "server-only";
import { prisma } from "@/lib/db";
import { fetchScanImages } from "@/lib/matterport-graph";
import { fetchMpskinsCfg } from "@/lib/mpskins";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/** The tour's Matterport model (its own ID, else the one from its old MPSkins page) - null when it has none. */
export async function modelOfTour(slug: string): Promise<{ modelId: string; config: TourConfig } | null> {
  const tour = await prisma.tour.findUnique({ where: { slug }, select: { config: true } });
  if (!tour) return null;
  const config = tour.config as unknown as TourConfig;
  const modelId = config.modelId ?? (config.tourPage ? (await fetchMpskinsCfg(config.tourPage).catch(() => null))?.mpModel : null);
  return modelId ? { modelId, config } : null;
}

/**
 * "Personer i scans" must be done before a tour goes to the customer for review: every scan checked, and every
 * person found decided (hidden or kept). Returns what is missing, or null when it's done (or the tour has no
 * Matterport model, so there are no scans to check). The caller has checked the viewer may work on the tour.
 */
export async function peopleReviewProblem(slug: string, name?: string): Promise<string | null> {
  const m = await modelOfTour(slug);
  if (!m) return null;
  const where = name ? `"${name}": ` : "";
  let scans: { sweepId: string }[];
  try {
    scans = await fetchScanImages(m.modelId);
  } catch {
    return `${where}Scannene kunne ikke hentes fra Matterport, så det kan ikke ses, om de er tjekket for personer. Prøv igen om lidt.`;
  }
  // Only checks of this model count (a tour given a new model is checked anew).
  const checks = await prisma.tourScanCheck.findMany({
    where: { tourSlug: slug, ...(m.config.modelId ? { modelId: m.modelId } : { OR: [{ modelId: m.modelId }, { modelId: null }] }) },
    select: { sweepId: true, status: true },
  });
  const done = new Set(checks.map((c) => c.sweepId));
  const todo = scans.filter((s) => !done.has(s.sweepId)).length;
  const open = checks.filter((c) => c.status === "person" && scans.some((s) => s.sweepId === c.sweepId)).length;
  if (todo) return `${where}${todo} af ${scans.length} scan er ikke tjekket for personer endnu. Gennemgå dem under Tours → Personer i scans før touren sendes til gennemgang.`;
  if (open) return `${where}${open} scan med en person venter på at blive skjult eller beholdt under Tours → Personer i scans.`;
  return null;
}
