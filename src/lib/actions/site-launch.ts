"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { sitePages } from "@/lib/site-pages";
import type { SiteContent } from "@/lib/sites/content";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * The old site's addresses for the moving list: from its sitemap and front page (lib/site-pages.ts - through the
 * SSRF guard, capped, cached a week). Only the paths come back; the editor suggests where each should go.
 * Admins only.
 */
export async function oldSitePaths(siteId: string, domain?: string): Promise<Result<{ paths: { path: string; title: string }[] }>> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!site) return { ok: false, error: "Hjemmesiden findes ikke." };
  const own = ((site.draft ?? site.versions[0]?.content) as unknown as SiteContent | null)?.domain ?? "";
  const host = String(domain || own)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return { ok: false, error: "Skriv den gamle sides domæne, fx advokat-hansen.dk." };
  try {
    const pages = await sitePages(`https://${host}`);
    const seen = new Set<string>();
    const paths: { path: string; title: string }[] = [];
    for (const p of pages) {
      let path: string;
      try {
        path = decodeURI(new URL(p.url).pathname);
      } catch {
        continue;
      }
      path = encodeURI(path).replace(/[^A-Za-z0-9\-._~%/]/g, "");
      const key = path.replace(/\/+$/, "") || "/";
      if (key === "/" || seen.has(key) || key.length > 300) continue;
      seen.add(key);
      paths.push({ path, title: String(p.title ?? "").slice(0, 120) });
      if (paths.length >= 300) break;
    }
    return { ok: true, paths };
  } catch (err) {
    return { ok: false, error: `Kunne ikke hente den gamle side (${err instanceof Error ? err.message : "ukendt fejl"}).` };
  }
}
