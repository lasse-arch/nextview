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

/**
 * Deals already Tabt with a contract still out for signing (marked lost before this existed, or set lost some other
 * way): withdrawn the same way, with a note on each. Run by the contract check (lib/contract-sync.ts).
 */
export async function withdrawContractsOnLostDeals(): Promise<number> {
  const deals = await prisma.deal.findMany({
    where: { stage: "LOST", OR: [{ contractStatus: { in: ["SENT", "VIEWED"] } }, { addOns: { some: { contractStatus: { in: ["SENT", "VIEWED"] } } } }] },
    select: { id: true, ownerId: true },
    take: 50,
  });
  let n = 0;
  for (const d of deals) {
    try {
      const w = await withdrawContractsOnLost(d.id);
      if (!w.contract && !w.addOns) continue;
      n++;
      const what = [w.contract ? "den sendte kontrakt" : "", w.addOns ? (w.addOns === 1 ? "en sendt tillægskontrakt" : `${w.addOns} sendte tillægskontrakter`) : ""].filter(Boolean).join(" og ");
      await prisma.note.create({ data: { dealId: d.id, authorId: d.ownerId, kind: "MANUAL", body: `Dealen er tabt - ${what} er trukket tilbage af Arpo, og kundens link virker ikke længere.` } }).catch(() => {});
    } catch (err) {
      console.error(`[lost] kontrakten på ${d.id} kunne ikke trækkes tilbage`, err instanceof Error ? err.message : err);
    }
  }
  return n;
}
