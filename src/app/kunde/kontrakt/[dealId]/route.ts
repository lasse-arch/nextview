import { NextResponse } from "next/server";
import { getCurrentCustomer, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { downloadCompletedPdf } from "@/lib/docuseal";
import { can } from "@/lib/customer-roles";

/** The signed contract as a PDF - only for a customer login with access to that deal (or an admin looking at the page as the customer). */
export async function GET(req: Request, { params }: { params: Promise<{ dealId: string }> }) {
  const { dealId } = await params;
  const account = await getCurrentCustomer();
  const allowed = account ? can(account, dealId, "contract") : (await getCurrentUser())?.role === "ADMIN";
  if (!allowed) return new NextResponse(null, { status: 404 });
  // ?tillaeg=<id>: one of the deal's signed tillægskontrakter - only one that belongs to this very deal.
  const addOnId = new URL(req.url).searchParams.get("tillaeg");
  const deal = addOnId
    ? await prisma.contractAddOn
        .findFirst({ where: { id: addOnId, dealId, contractStatus: "SIGNED", signedAt: { not: null } }, select: { docusealSubmissionId: true, signedAt: true } })
        .then((a) => (a ? { docusealSubmissionId: a.docusealSubmissionId, contractSignedAt: a.signedAt } : null))
    : await prisma.deal.findUnique({ where: { id: dealId }, select: { docusealSubmissionId: true, contractSignedAt: true } });
  if (!deal?.docusealSubmissionId || !deal.contractSignedAt) return new NextResponse(null, { status: 404 });
  try {
    const pdf = await downloadCompletedPdf(deal.docusealSubmissionId);
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${addOnId ? "tillaegskontrakt" : "kontrakt"}-nextview360.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch {
    return new NextResponse("Kontrakten kunne ikke hentes lige nu - prøv igen om lidt, eller skriv til os.", { status: 502 });
  }
}
