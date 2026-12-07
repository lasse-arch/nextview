import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";

/** GET → one picture from a mobile check of this site (JPEG). Admins only; the picture must belong to the site's own check. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; shot: string }> }) {
  if (!(await guardSiteAdmin())) return new Response("Kun admin.", { status: 401 });
  const { id, shot } = await params;
  const row = await prisma.siteMobileShot.findFirst({ where: { id: String(shot), check: { siteId: String(id) } }, select: { jpeg: true } });
  if (!row) return new Response("Findes ikke.", { status: 404 });
  return new Response(Buffer.from(row.jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
