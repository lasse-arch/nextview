import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { previewPage } from "@/lib/sites/preview";

export const runtime = "nodejs";

/*
 * POST (the content as JSON) → one page of the site as nextviewAI suggests it, before anyone has approved it: the
 * Website-builder shows it in the preview with "Godkend / Afvis". Nothing is saved. Admins only, as the editor; the
 * content goes through the engine's contract like any draft (previewPage), and links in it point at the draft.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; path?: string[] }> }) {
  if (!(await guardSiteAdmin())) return new Response("Log ind igen.", { status: 401 });
  const { id, path = [] } = await params;
  const text = await request.text();
  if (text.length > 2_000_000) return new Response("For stort.", { status: 413 });
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    return new Response("Kunne ikke læses.", { status: 400 });
  }
  if (!(await prisma.site.findUnique({ where: { id }, select: { id: true } }))) return new Response("Ukendt hjemmeside.", { status: 404 });
  return previewPage(id, content, `/api/sites/${id}/kladde`, path);
}
