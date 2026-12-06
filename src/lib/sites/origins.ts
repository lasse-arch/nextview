import "server-only";
import { prisma } from "@/lib/db";

/**
 * The addresses a site's own pages are served from: its domain (with and
 * without www) and Cloudflare's address for it. Only these may send forms and
 * counts for the site (CORS) - another site can't post in its name from a
 * browser. Null when the site doesn't exist or isn't published.
 */
type Known = { id: string; origins: Set<string>; paths: Set<string> };
/** Kept a minute per server instance - every page view asks, and a site changes when it is published. */
const cache = new Map<string, { at: number; v: Known | null }>();

export async function siteOrigins(siteId: string): Promise<Known | null> {
  if (typeof siteId !== "string" || !/^[a-z0-9]{10,40}$/.test(siteId)) return null;
  const hit = cache.get(siteId);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const v = await readOrigins(siteId);
  if (cache.size > 2000) cache.clear();
  cache.set(siteId, { at: Date.now(), v });
  return v;
}

async function readOrigins(siteId: string): Promise<Known | null> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, liveVersion: true, liveUrl: true } });
  if (!site?.liveVersion) return null;
  const live = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: site.liveVersion } }, select: { content: true } });
  const content = live?.content as { domain?: string; pages?: { slug: string }[] } | null;
  const origins = new Set<string>();
  if (site.liveUrl) origins.add(new URL(site.liveUrl).origin);
  if (content?.domain) for (const h of [content.domain, `www.${content.domain}`]) origins.add(`https://${h}`);
  const paths = new Set((content?.pages ?? []).map((p) => (p.slug ? `/${p.slug}` : "/")));
  return { id: site.id, origins, paths };
}

/** Is this the site's own page asking? Cloudflare's preview addresses of a deployment (<hash>.<project>.pages.dev) count too. */
export function allowedOrigin(origin: string | null, origins: Set<string>): string | null {
  if (!origin) return null;
  if (origins.has(origin)) return origin;
  for (const o of origins) {
    const host = new URL(o).host;
    if (host.endsWith(".pages.dev") && new RegExp(`^https://[a-f0-9]{8}\\.${host.replace(/\./g, "\\.")}$`).test(origin)) return origin;
  }
  return null;
}

export const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
});
