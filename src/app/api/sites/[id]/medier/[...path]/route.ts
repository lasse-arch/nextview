import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { siteMedia } from "@/lib/sites/renderer";

export const runtime = "nodejs";

/** GET: one of a site's own pictures for the Website-builder's preview. Admins only; only that site's files. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  if (!(await guardSiteAdmin())) return new Response(null, { status: 401 });
  const { id, path } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { slug: true } });
  const file = site ? await siteMedia(site.slug, path.join("/")) : null;
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.body), { headers: { "content-type": file.type, "cache-control": "private, max-age=3600", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
}
