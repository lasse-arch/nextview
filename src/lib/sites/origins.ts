import "server-only";
import { prisma } from "@/lib/db";
import { linksOf, type SiteContent } from "./content";

/**
 * The addresses a site's own pages are served from: its domain (with and
 * without www) and Cloudflare's address for it. Only these may send forms and
 * counts for the site (CORS) - another site can't post in its name from a
 * browser. Null when the site doesn't exist or isn't published.
 */
/**
 * Per page of the live version: its blocks' types (a skin section as "section:<template>"), the button/link texts on
 * it, and per block how many items and short lines it has - all a count may name.
 */
export type KnownPage = { blocks: string[]; labels: Set<string>; items: number[]; lists: number[] };
type Known = { id: string; origins: Set<string>; paths: Set<string>; pages: Map<string, KnownPage>; shared: Set<string>; /** The live version, and the services its cookie banner asks about. */ version: number; services: string[] };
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
  const content = live?.content as SiteContent | null;
  const origins = new Set<string>();
  if (site.liveUrl) origins.add(new URL(site.liveUrl).origin);
  if (content?.domain) for (const h of [content.domain, `www.${content.domain}`]) origins.add(`https://${h}`);
  const clean = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, 60);
  const pages = new Map<string, KnownPage>();
  const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  for (const p of content?.pages ?? [])
    pages.set(p.slug ? `/${p.slug}` : "/", {
      blocks: p.blocks.map((b) => (b.type === "section" ? `section:${(b as { template?: string }).template ?? ""}` : b.type)),
      labels: new Set(p.blocks.flatMap((b) => linksOf(b).map((l) => clean(l.label)))),
      items: p.blocks.map((b) => len((b as { items?: unknown }).items)),
      lists: p.blocks.map((b) => len((b as { list?: unknown }).list)),
    });
  // The top bar's and the footer's links: the menu, the main button and the footer's columns.
  const shared = new Set([...(content?.pages ?? []).flatMap((p) => (p.nav ? [p.nav.label] : [])), ...(content?.header?.cta ? [content.header.cta.label] : []), ...(content?.footer?.columns ?? []).flatMap((c) => c.links.map((l) => l.label))].map(clean));
  const tags = (content as { tags?: Record<string, unknown> } | null)?.tags ?? {};
  const services = ["ga4", "googleAds", "metaPixel", "linkedin"].filter((k) => typeof tags[k] === "string" && (tags[k] as string).trim());
  return { id: site.id, origins, paths: new Set(pages.keys()), pages, shared, version: site.liveVersion, services };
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
