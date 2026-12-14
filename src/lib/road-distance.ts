import "server-only";
import { prisma } from "@/lib/db";

/*
 * Driving distance from our office to an address and back, by Google's Routes API (the route planner behind Google
 * Maps): each way asked on its own, with alternative routes, and the shortest kept. Only the office and the
 * customer's business address are sent - no names. The key is GOOGLE_MAPS_API_KEY in Vercel (never in the code);
 * without it, or when Google can't find the address, the answer is null and the caller falls back to its estimate.
 * Answers are kept 180 days per address (SiteCache), so each address is only asked about once.
 */

const ORIGIN = "Danmarksgade 23, 9000 Aalborg, Danmark";
const KEEP_MS = 180 * 86_400_000;

export const roadDistanceReady = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

const norm = (a: string) => a.replace(/\s+/g, " ").trim().toLowerCase();

async function shortestKm(from: string, to: string, key: string): Promise<number | null> {
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.distanceMeters" },
    body: JSON.stringify({ origin: { address: from }, destination: { address: to }, travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", computeAlternativeRoutes: true, regionCode: "dk", languageCode: "da" }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { routes?: { distanceMeters?: number }[] } | null;
  const metres = (data?.routes ?? []).map((r) => r.distanceMeters ?? 0).filter((m) => m > 0);
  return metres.length ? Math.min(...metres) / 1000 : null;
}

/** Km from the office to `address` and back (each way its shortest route), one decimal - null when it can't be told. */
export async function roadKmRoundTrip(address: string | null | undefined): Promise<number | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  const to = address?.trim();
  if (!key || !to) return null;
  const dest = /danmark|denmark/i.test(to) ? to : `${to}, Danmark`;
  const cacheKey = `route:${norm(dest)}`;
  const hit = await prisma.siteCache.findUnique({ where: { url: cacheKey } }).catch(() => null);
  if (hit && Date.now() - hit.fetchedAt.getTime() < KEEP_MS) {
    const km = Number(hit.text);
    return Number.isFinite(km) && km > 0 ? km : null;
  }
  try {
    const [out, back] = await Promise.all([shortestKm(ORIGIN, dest, key), shortestKm(dest, ORIGIN, key)]);
    if (out == null || back == null) return null;
    const km = Math.round((out + back) * 10) / 10;
    await prisma.siteCache.upsert({ where: { url: cacheKey }, create: { url: cacheKey, text: String(km) }, update: { text: String(km), fetchedAt: new Date() } }).catch(() => {});
    return km;
  } catch {
    return null;
  }
}
