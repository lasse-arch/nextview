import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";

/** GET → the picture of the spot a customer's review feedback is about (JPEG). Admins only; the feedback must belong to this site. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; fb: string }> }) {
  if (!(await guardSiteAdmin())) return new Response("Kun admin.", { status: 401 });
  const { id, fb } = await params;
  const row = await prisma.siteFeedback.findFirst({ where: { id: String(fb), siteId: String(id) }, select: { image: true } });
  if (!row?.image) return new Response("Findes ikke.", { status: 404 });
  return new Response(Buffer.from(row.image), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
