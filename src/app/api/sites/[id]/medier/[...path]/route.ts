import { prisma } from "@/lib/db";
import { guardSitePreview } from "@/lib/sites/access";
import { siteMedia } from "@/lib/sites/renderer";

export const runtime = "nodejs";

/** GET: one of a site's own pictures for the Website-builder's preview. Admins and sellers (read-only); only that site's files. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  if (!(await guardSitePreview())) return new Response(null, { status: 401 });
  const { id, path } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { slug: true } });
  const file = site ? await siteMedia(site.slug, path.join("/")) : null;
  if (!file) return new Response(null, { status: 404 });
  const body = new Uint8Array(file.body);
  const headers: Record<string, string> = { "content-type": file.type, "cache-control": "private, max-age=3600", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "accept-ranges": "bytes" };
  // A piece of the file (a film is played from the middle, e.g. an ad clip's start): browsers can only seek with this.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = body.length;
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    end = Math.min(end, size - 1);
    start = Math.max(0, start);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(body.subarray(start, end + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(body, { headers: { ...headers, "content-length": String(body.length) } });
}
