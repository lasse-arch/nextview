import { addMonths } from "date-fns";

/*
 * The contract's current period and the last day to give notice, from the
 * contract's terms (section 3): the binding period starts when the product is
 * delivered (billingStartDate) and, unless notice is given with the notice
 * period before its end, the contract renews - for a period of the same
 * length, or of renewalMonths when the contract says so - again and again. A contract that doesn't renew (autoRenew off) ends
 * with the binding period; a terminated one on its contractEndDate.
 */

/**
 * The end of the k'th period (k = 1: the binding period): the binding period first, then each renewal - as long as
 * the binding period, or `renewalMonths` when set.
 */
export function periodEndAt(start: Date, bindingMonths: number, renewalMonths: number | null | undefined, k: number): Date {
  const renewal = renewalMonths && renewalMonths > 0 ? renewalMonths : bindingMonths;
  return addMonths(start, bindingMonths + (k - 1) * renewal);
}

/**
 * The monthly price running on a given day: the contract's price during the binding period, then the renewal price
 * when the contract has one of its own (renewalAmount) - from the day the binding period ends.
 */
export function monthlyPriceOn(
  d: { saleAmount: number | null; renewalAmount?: number | null; billingStartDate: Date | null; bindingMonths: number | null },
  on: Date
): number {
  if (d.renewalAmount != null && d.billingStartDate && d.bindingMonths && on >= addMonths(d.billingStartDate, d.bindingMonths)) return d.renewalAmount;
  return d.saleAmount ?? 0;
}

export type ContractTerm =
  | { kind: "not-started" }
  | { kind: "ends"; end: Date; noticeGivenAt: Date | null }
  | {
      kind: "renews";
      /** The running period's end - it renews then, unless notice was given by `noticeBy`. */
      periodEnd: Date;
      noticeBy: Date;
      /** `noticeBy` has passed: the next chance, and the period end it applies to. */
      late: null | { periodEnd: Date; noticeBy: Date };
      months: number;
    };

export function contractTerm(
  d: { billingStartDate: Date | null; bindingMonths: number | null; renewalMonths?: number | null; autoRenew: boolean; noticePeriodMonths: number; terminationNoticeAt: Date | null; contractEndDate: Date | null },
  now: Date = new Date()
): ContractTerm {
  if (d.contractEndDate) return { kind: "ends", end: d.contractEndDate, noticeGivenAt: d.terminationNoticeAt };
  if (!d.billingStartDate || !d.bindingMonths) return { kind: "not-started" };
  if (!d.autoRenew) return { kind: "ends", end: addMonths(d.billingStartDate, d.bindingMonths), noticeGivenAt: null };
  // The running period: the first period end that is still ahead.
  const end = (k: number) => periodEndAt(d.billingStartDate!, d.bindingMonths!, d.renewalMonths, k);
  let k = 1;
  while (end(k) <= now && k < 1000) k++;
  const periodEnd = end(k);
  const noticeBy = addMonths(periodEnd, -d.noticePeriodMonths);
  const nextEnd = end(k + 1);
  return { kind: "renews", periodEnd, noticeBy, late: noticeBy < now ? { periodEnd: nextEnd, noticeBy: addMonths(nextEnd, -d.noticePeriodMonths) } : null, months: d.renewalMonths && d.renewalMonths > 0 ? d.renewalMonths : d.bindingMonths };
}
