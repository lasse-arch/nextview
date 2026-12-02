import "server-only";
import { prisma } from "@/lib/db";
import { cancelDocuSealSubmission } from "@/lib/docuseal";
import { completeContractFollowUpTasks } from "@/lib/task-automation";

/*
 * A deal marked Tabt: a contract sent but not signed is withdrawn - archived in DocuSeal, so the customer's signing
 * link stops working - and so is a tillægskontrakt waiting for a signature. A signed contract is never touched.
 * Called by the actions that set the stage (actions/deals.ts) after they've checked who's asking.
 */
export async function withdrawContractsOnLost(dealId: string): Promise<{ contract: boolean; addOns: number }> {
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, select: { contractStatus: true, docusealSubmissionId: true } });
  let contract = false;
  if (deal && (deal.contractStatus === "SENT" || deal.contractStatus === "VIEWED")) {
    if (deal.docusealSubmissionId) await cancelDocuSealSubmission(deal.docusealSubmissionId).catch((err) => console.error("[lost] DocuSeal kunne ikke arkivere kontrakten", err instanceof Error ? err.message : err));
    await prisma.deal.update({ where: { id: dealId }, data: { contractStatus: "VOIDED", docusealSubmissionId: null, contractSentAt: null, contractViewedAt: null } });
    await prisma.contractEvent.create({ data: { dealId, type: "SENT_CONTRACT_ARCHIVED", occurredAt: new Date() } });
    await completeContractFollowUpTasks(dealId).catch(() => {});
    contract = true;
  }
  const waiting = await prisma.contractAddOn.findMany({ where: { dealId, contractStatus: { in: ["SENT", "VIEWED"] } }, select: { id: true, docusealSubmissionId: true } });
  for (const a of waiting) {
    if (a.docusealSubmissionId) await cancelDocuSealSubmission(a.docusealSubmissionId).catch(() => {});
    await prisma.contractAddOn.delete({ where: { id: a.id } });
  }
  return { contract, addOns: waiting.length };
}
