import { getCurrentCustomer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dealsWith } from "@/lib/customer-roles";
import { tooManyFrom } from "@/lib/ip-limit";
import { siteReportPdf } from "@/lib/sites/report-pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * A customer's own report as a PDF (lib/sites/report-pdf.ts): only an approved one, on a site of their own deal, for a
 * role that sees the statistics. Anything else gets the same "not found".
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) return new Response("Log ind igen.", { status: 401 });
  if (tooManyFrom(request, "kunde-rapport-pdf", 10)) return new Response("Prøv igen om lidt.", { status: 429 });
  const id = String((await params).id);
  const report = await prisma.siteReport.findFirst({ where: { id, status: "godkendt", site: { dealId: { in: dealsWith(customer, "stats") } } }, select: { id: true, siteId: true } });
  const lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "da";
  const out = report ? await siteReportPdf(report.id, report.siteId, lang) : null;
  if (!out) return new Response("Findes ikke.", { status: 404 });
  return new Response(new Uint8Array(out.pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "private, no-store" } });
}
