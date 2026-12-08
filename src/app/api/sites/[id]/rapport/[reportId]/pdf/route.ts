import { guardSiteAdmin } from "@/lib/sites/access";
import { siteReportPdf } from "@/lib/sites/report-pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

/** A site's report as a PDF for the team (also a draft, to see it before approving). Admins only. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; reportId: string }> }) {
  if (!(await guardSiteAdmin())) return new Response("Kun admin.", { status: 401 });
  const { id, reportId } = await params;
  const out = await siteReportPdf(String(reportId), String(id));
  if (!out) return new Response("Findes ikke.", { status: 404 });
  return new Response(new Uint8Array(out.pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "private, no-store" } });
}
