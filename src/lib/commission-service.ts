import { prisma } from "@/lib/db";
import { calculateCommissionAmount, calculateCommissionDueDate } from "@/lib/commission";
import { totalContractValue } from "@/lib/labels";

/** The deal's own commission (its tillægskontrakter each have their own - see recalcAddOnCommission). */
export async function recalcCommission(dealId: string) {
  const deal = await prisma.deal.findUniqueOrThrow({
    where: { id: dealId },
    include: { owner: true },
  });

  // Commission base is the full contract value (monthly fee x binding period) plus the establishment fee.
  const baseAmount = totalContractValue(deal) + (deal.establishmentFee ?? 0);
  const existing = await prisma.commission.findFirst({ where: { dealId, addOnId: null }, select: { id: true } });

  if (deal.commissionExcluded || !deal.owner.isCommissionBased || !deal.soldAt || baseAmount <= 0) {
    await prisma.commission.deleteMany({ where: { dealId, addOnId: null } });
  } else {
    const rate = deal.commissionRateOverride ?? deal.owner.commissionRate;
    const amount = calculateCommissionAmount(baseAmount, rate);
    const dueDate = calculateCommissionDueDate(deal.soldAt, deal.owner.payoutFrequency);
    const data = { sellerId: deal.ownerId, rate, baseAmount, amount, frequency: deal.owner.payoutFrequency, dueDate };
    if (existing) await prisma.commission.update({ where: { id: existing.id }, data });
    else await prisma.commission.create({ data: { dealId, ...data } });
  }
  // Its tillægskontrakter follow along (e.g. the deal excluded from commission).
  const addOns = await prisma.contractAddOn.findMany({ where: { dealId, contractStatus: "SIGNED" }, select: { id: true } });
  for (const a of addOns) await recalcAddOnCommission(a.id);
}

/**
 * A signed tillægskontrakt is a new sale: commission to the one who sent it (if they're on commission), of its own
 * value (monthly price x its binding + its setup fee), due from the day it was signed. A deal excluded from commission
 * excludes its add-ons too. A commission already paid out is never changed.
 */
export async function recalcAddOnCommission(addOnId: string) {
  const addOn = await prisma.contractAddOn.findUniqueOrThrow({
    where: { id: addOnId },
    include: { sentBy: true, deal: { select: { id: true, commissionExcluded: true } }, commission: { select: { status: true } } },
  });
  if (addOn.commission?.status === "PAID") return;
  const baseAmount = addOn.saleAmount * addOn.bindingMonths + addOn.establishmentFee;
  if (addOn.deal.commissionExcluded || !addOn.sentBy.isCommissionBased || !addOn.signedAt || baseAmount <= 0) {
    await prisma.commission.deleteMany({ where: { addOnId } });
    return;
  }
  const rate = addOn.sentBy.commissionRate;
  const data = {
    sellerId: addOn.sentById,
    rate,
    baseAmount,
    amount: calculateCommissionAmount(baseAmount, rate),
    frequency: addOn.sentBy.payoutFrequency,
    dueDate: calculateCommissionDueDate(addOn.signedAt, addOn.sentBy.payoutFrequency),
  };
  await prisma.commission.upsert({ where: { addOnId }, create: { dealId: addOn.dealId, addOnId, ...data }, update: data });
}
