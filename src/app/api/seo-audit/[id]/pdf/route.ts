import { getCurrentUser } from "@/lib/auth";
import { tooManyFrom } from "@/lib/ip-limit";
import { seoAuditPdf } from "@/lib/seo-audit/pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

/** The analysis as a PDF - for the team (customers have /api/kunde/seo/<id>/pdf). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Log ind igen.", { status: 401 });
  if (tooManyFrom(request, "seo-pdf", 10)) return new Response("Prøv igen om lidt.", { status: 429 });
  const out = await seoAuditPdf((await params).id);
  if (!out) return new Response("Analysen findes ikke eller er ikke færdig.", { status: 404 });
  return new Response(new Uint8Array(out.pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "private, no-store" } });
}
