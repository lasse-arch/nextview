import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { renderer } from "@/lib/sites/renderer";

export const runtime = "nodejs";

const hashOf = (css: string) => `sha256-${createHash("sha256").update(css).digest("base64")}`;

/*
 * GET: one page of one saved version of a site, rendered by the engine
 * exactly as it would be published - for the Website-builder's preview
 * (an iframe in Arpo). Admins only. The page's own links, styles, fonts and
 * pictures are pointed back here, its forms at a test address that keeps
 * nothing, and it is closed to Google like every preview.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; n: string; path?: string[] }> }) {
  if (!(await guardSiteAdmin())) return new Response("Log ind igen.", { status: 401 });
  const { id, n, path = [] } = await params;
  const number = Number(n);
  if (!Number.isInteger(number) || number < 1) return new Response("Ukendt version.", { status: 404 });
  const version = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number } }, select: { content: true } });
  if (!version) return new Response("Ukendt version.", { status: 404 });

  const r = await renderer();
  const checked = r.check(version.content);
  if (!checked.ok) return new Response("Versionen passer ikke til kontrakten.", { status: 500 });
  const page = `/${path.map((p) => encodeURIComponent(p)).join("/")}`;
  const base = `/api/sites/${id}/v/${number}`;
  const res = await r.render(page, { site: checked.site, indexable: false, endpoint: `/api/sites/${id}/proeve-formular` });
  const type = res.headers.get("content-type") ?? "text/html; charset=utf-8";
  let body = await res.text();
  if (type.startsWith("text/html")) {
    const to = (p: string) =>
      /^\/(_astro|fonts)\//.test(p) ? `/api/sites/filer${p}` : p.startsWith("/site/") ? `/api/sites/${id}/medier${p.slice(5)}` : `${base}${p === "/" ? "" : p}`;
    body = body.replace(/(href|src)="(\/(?!\/)[^"]*)"/g, (_m, attr: string, p: string) => `${attr}="${to(p)}"`);
    // The design's fonts point here too - and that style's hash in the page's policy follows it, or the browser would (rightly) refuse it.
    const hashes: [string, string][] = [];
    body = body.replace(/<style>([^<]*url\(\/fonts\/[^<]*)<\/style>/g, (_m, css: string) => {
      const moved = css.replace(/url\((\/fonts\/[^)]+)\)/g, (_u, p: string) => `url(${to(p)})`);
      hashes.push([hashOf(css), hashOf(moved)]);
      return `<style>${moved}</style>`;
    });
    for (const [was, now] of hashes) body = body.replace(`'${was}'`, `'${now}'`);
  }
  return new Response(body, {
    status: res.status,
    headers: { "content-type": type, "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" },
  });
}
