import { prisma } from "@/lib/db";
import { guardSitePreview } from "@/lib/sites/access";
import { previewPage } from "@/lib/sites/preview";

export const runtime = "nodejs";

/*
 * GET: one page of one saved version of a site, rendered by the engine
 * exactly as it would be published - for the Website-builder's preview
 * (an iframe in Arpo, lib/sites/preview.ts). Admins and sellers (read-only).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; n: string; path?: string[] }> }) {
  if (!(await guardSitePreview())) return new Response("Log ind igen.", { status: 401 });
  const { id, n, path = [] } = await params;
  const number = Number(n);
  if (!Number.isInteger(number) || number < 1) return new Response("Ukendt version.", { status: 404 });
  const version = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number } }, select: { content: true } });
  if (!version) return new Response("Ukendt version.", { status: 404 });
  return previewPage(id, version.content, `/api/sites/${id}/v/${number}`, path);
}
