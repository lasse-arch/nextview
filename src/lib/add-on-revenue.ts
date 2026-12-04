import { addMonths, max as maxDate } from "date-fns";
import { prisma } from "@/lib/db";
import { contractedMonths } from "@/lib/labels";

/*
 * Tillægskontrakter (ContractAddOn) in the numbers: their monthly price counts in MRR from the day the product went
 * live until it stops, their value in what's sold, their setup fee in establishment - just like a deal's own. Shared
 * by the dashboards, the forecast, the goals and the invoicing, so they all agree.
 */

export type AddOnForRevenue = {
  id: string;
  dealId: string;
  soldProduct: string;
  saleAmount: number;
  /** The monthly price after its binding (null: the same price runs on). */
  renewalAmount: number | null;
  establishmentFee: number;
  bindingMonths: number;
  renewalMonths: number | null;
  autoRenew: boolean;
  signedAt: Date | null;
  liveAt: Date | null;
  endDate: Date | null;
  sentById: string;
  deal: { churnedAt: Date | null; contractEndDate: Date | null; stage: string; ownerId: string; companyName: string; displayName: string | null };
};

/** Every signed add-on (optionally one seller's or one customer's), with what the numbers need of its deal. */
export function signedAddOnsForRevenue(where: { sentById?: string; dealOwnerId?: string } = {}): Promise<AddOnForRevenue[]> {
  return prisma.contractAddOn.findMany({
    where: {
      contractStatus: "SIGNED",
      signedAt: { not: null },
      ...(where.sentById ? { sentById: where.sentById } : {}),
      ...(where.dealOwnerId ? { deal: { ownerId: where.dealOwnerId } } : {}),
    },
    select: {
      id: true,
      dealId: true,
      soldProduct: true,
      saleAmount: true,
      renewalAmount: true,
      establishmentFee: true,
      bindingMonths: true,
      renewalMonths: true,
      autoRenew: true,
      signedAt: true,
      liveAt: true,
      endDate: true,
      sentById: true,
      deal: { select: { churnedAt: true, contractEndDate: true, stage: true, ownerId: true, companyName: true, displayName: true } },
    },
  });
}

/**
 * When an add-on's billing ends (null = it rolls on): its own end date; else, when it isn't renewed, its binding's
 * end; else - if the customer has given notice - that end, but never before the add-on's own binding is over.
 */
export function addOnEnd(
  a: { endDate: Date | null; liveAt: Date | null; bindingMonths: number; autoRenew: boolean },
  deal: { contractEndDate: Date | null }
): Date | null {
  if (a.endDate) return a.endDate;
  const bindingEnd = a.liveAt ? addMonths(a.liveAt, a.bindingMonths) : null;
  if (!a.autoRenew) return bindingEnd;
  if (deal.contractEndDate) return bindingEnd ? maxDate([deal.contractEndDate, bindingEnd]) : deal.contractEndDate;
  return null;
}

/** The day it stopped or stops: the customer stopped (konkurs and the like) - then everything stops - or its own end. */
export function addOnStop(a: AddOnForRevenue): Date | null {
  return a.deal.churnedAt ?? addOnEnd(a, a.deal);
}

/** Billed at this moment: live, and not stopped yet. */
export function addOnBillingAt(a: AddOnForRevenue, at: Date): boolean {
  const stop = addOnStop(a);
  return Boolean(a.liveAt && a.liveAt <= at && (!stop || stop >= at));
}

/** Signed but not live yet (and the customer hasn't stopped) - like a deal in the pipeline. */
export function addOnPending(a: AddOnForRevenue, now: Date): boolean {
  return !a.deal.churnedAt && (!a.liveAt || a.liveAt > now);
}

/** Its sold value: the setup fee plus the monthly price (the renewal price after the binding, if it has one) over the months it's contracted for (labels.ts contractedMonths). */
export function addOnContractedValue(a: AddOnForRevenue, now: Date): number {
  const stop = addOnStop(a);
  const months = contractedMonths(
    { bindingMonths: a.bindingMonths, renewalMonths: a.renewalMonths, billingStartDate: a.liveAt, liveAt: a.liveAt, churnedAt: stop && stop <= now ? stop : null, contractEndDate: stop },
    now
  );
  // The binding's months at its price, the months after it at the renewal price (when it has one of its own).
  const binding = Math.min(months, a.bindingMonths);
  return a.establishmentFee + a.saleAmount * binding + (a.renewalAmount ?? a.saleAmount) * (months - binding);
}

/** Its full value as sold: setup fee + monthly price x binding. */
export const addOnSoldValue = (a: { saleAmount: number; bindingMonths: number; establishmentFee: number }) => a.establishmentFee + a.saleAmount * a.bindingMonths;
