import { getCurrentCustomer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dealsWith } from "@/lib/customer-roles";
import { tooManyFrom } from "@/lib/ip-limit";
import { seoAuditPdf } from "@/lib/seo-audit/pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * A customer's own analysis as a PDF: only one on their own deal (a role that
 * sees the statistics), and only once the team has shared or sent it. Anything
 * else gets the same "not found" - nothing to learn from trying ids.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) return new Response("Log ind igen.", { status: 401 });
  if (tooManyFrom(request, "kunde-seo-pdf", 10)) return new Response("Prøv igen om lidt.", { status: 429 });
  const id = (await params).id;
  const audit = await prisma.seoAudit.findFirst({ where: { id: String(id), dealId: { in: dealsWith(customer, "stats") }, sharedAt: { not: null }, status: "DONE" }, select: { id: true } });
  const out = audit ? await seoAuditPdf(audit.id) : null;
  if (!out) return new Response("Findes ikke.", { status: 404 });
  return new Response(new Uint8Array(out.pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "private, no-store" } });
}
