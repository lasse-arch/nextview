import { prisma } from "@/lib/db";
import { guardSitePreview } from "@/lib/sites/access";
import { previewPage } from "@/lib/sites/preview";

export const runtime = "nodejs";

/*
 * GET: one page of the site as it is being worked on - the draft the editor
 * saves automatically, or the newest version when there is no draft. The
 * editor reloads it after every autosave. Admins and sellers (read-only).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; path?: string[] }> }) {
  if (!(await guardSitePreview())) return new Response("Log ind igen.", { status: 401 });
  const { id, path = [] } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  const content = site?.draft ?? site?.versions[0]?.content;
  if (!content) return new Response("Ukendt hjemmeside.", { status: 404 });
  return previewPage(id, content, `/api/sites/${id}/kladde`, path);
}
