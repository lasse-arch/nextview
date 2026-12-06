import "server-only";
import { prisma } from "@/lib/db";
import { INSPIRATION_STALE_MS, type Inspiration, type InspirationResult } from "./inspiration";

/** A site's inspiration sites, oldest first - a run that never finished shows as failed. Callers check access. */
export async function listInspirations(siteId: string): Promise<Inspiration[]> {
  const rows = await prisma.siteInspiration.findMany({ where: { siteId }, orderBy: { createdAt: "asc" } });
  return rows.map((r) => ({
    id: r.id,
    url: r.url,
    host: r.host,
    status: r.status === "RUNNING" && Date.now() - r.createdAt.getTime() > INSPIRATION_STALE_MS ? "FAILED" : r.status === "DONE" ? "DONE" : r.status === "FAILED" ? "FAILED" : "RUNNING",
    result: (r.result as InspirationResult | null) ?? null,
    error: r.status === "RUNNING" && Date.now() - r.createdAt.getTime() > INSPIRATION_STALE_MS ? "Læsningen blev ikke færdig. Prøv igen." : r.error,
    at: r.createdAt.toISOString(),
  }));
}
