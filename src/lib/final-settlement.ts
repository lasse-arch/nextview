import { periodEndAt } from "@/lib/contract-term";
import { prisma } from "@/lib/db";
import { createQuarterlyInvoiceDraft, isDineroConfigured, type DineroInvoiceLine } from "@/lib/dinero";
import { computeBillingPeriods, computePeriodAmounts } from "@/lib/invoice-schedule";
import { HANDLED_STATUSES, INVOICING_FLOOR } from "@/lib/invoice-service";
import { parseContractProducts } from "@/lib/contract-template-data";

/*
 * "Hæv aftalen og fakturér resten" (contract section 4, approved 2026-11-30): when an agreement is terminated for
 * non-payment, the rest falls due at once - the monthly price for the rest of the binding period and a setup fee not
 * yet invoiced, for the deal's own products and each tillægskontrakt. One final invoice in Dinero (dated today, net 8)
 * covers all of it; each part is its own Invoice row (finalSettlement), so nothing is ever billed twice. Invoices
 * already sent stay as they are - they're owed too - and every unpaid one is marked as handed to debt collection.
 */

/** The final invoice's own words (customer-facing) - approved 2026-11-30. */
export const FINAL_INVOICE_TEXT_APPROVED = true;

/** The day the new section 4 (rest of the binding falls due) went into the contracts. Signed before: older wording. */
export const NEW_PAYMENT_TERMS_FROM = new Date("2026-11-30T00:00:00Z");

export type SettlementPart = {
  /** Which product (and whose rows): the deal's own (addOnId null) or a tillægskontrakt. */
  addOnId: string | null;
  product: string;
  kind: "establishment" | "binding";
  /** quarterIndex of the row it becomes (0 = setup fee, 1+ = the period). */
  quarterIndex: number;
  termNumber: number;
  amount: number;
  /** The binding left: from, to (inclusive). */
  from?: Date;
  to?: Date;
};

const fmt = (d: Date, en: boolean) => new Intl.DateTimeFormat(en ? "en-GB" : "da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);

/** The running period on a given day - its start and end: the binding period, then each renewal (renewalMonths, or as long as the binding). */
function termOn(start: Date, bindingMonths: number, renewalMonths: number | null, autoRenew: boolean, on: Date): { start: Date; end: Date } {
  let k = 1;
  while (autoRenew && periodEndAt(start, bindingMonths, renewalMonths, k) <= on && k < 1000) k++;
  return { start: k === 1 ? start : periodEndAt(start, bindingMonths, renewalMonths, k - 1), end: periodEndAt(start, bindingMonths, renewalMonths, k) };
}

/**
 * One product's part: its setup fee if not invoiced yet, and every not-yet-invoiced period of the binding term running
 * on `on` (from the start of billing, or - never delivered - the whole binding from `on`).
 */
function partsFor(
  p: { addOnId: string | null; product: string; saleAmount: number | null; renewalAmount?: number | null; bindingMonths: number | null; renewalMonths?: number | null; establishmentFee: number | null; billingStart: Date | null; autoRenew: boolean; termNumber: number },
  invoices: { quarterIndex: number; status: string }[],
  on: Date
): SettlementPart[] {
  const handled = new Set(invoices.filter((i) => HANDLED_STATUSES.includes(i.status)).map((i) => i.quarterIndex));
  const parts: SettlementPart[] = [];
  const predates = Boolean(p.billingStart && p.billingStart < INVOICING_FLOOR);
  if ((p.establishmentFee ?? 0) > 0 && !handled.has(0) && !predates)
    parts.push({ addOnId: p.addOnId, product: p.product, kind: "establishment", quarterIndex: 0, termNumber: p.termNumber, amount: p.establishmentFee! });
  if (!p.saleAmount || !p.bindingMonths) return parts;
  const start = p.billingStart ?? on;
  const term = termOn(start, p.bindingMonths, p.renewalMonths ?? null, p.autoRenew, on);
  const end = term.end;
  const periods = computeBillingPeriods(start, p.bindingMonths, end);
  // Priced exactly like the normal run (same periods, same numbers), so nothing differs from what would have come.
  const termStart = term.start;
  const amounts = computePeriodAmounts(p.saleAmount * p.bindingMonths, periods, start, p.bindingMonths, p.renewalAmount);
  const open = periods.map((x, i) => ({ ...x, amount: amounts[i] })).filter((x) => !handled.has(x.index) && x.startDate >= INVOICING_FLOOR && x.endDate >= termStart);
  for (const x of open)
    parts.push({ addOnId: p.addOnId, product: p.product, kind: "binding", quarterIndex: x.index, termNumber: p.termNumber, amount: x.amount, from: x.startDate, to: x.endDate });
  return parts;
}

/** What the final invoice would hold for a customer terminated on `on` (nothing is written). */
export async function finalSettlementParts(dealId: string, on: Date): Promise<SettlementPart[]> {
  const deal = await prisma.deal.findUniqueOrThrow({
    where: { id: dealId },
    include: {
      invoices: { select: { quarterIndex: true, status: true, termNumber: true, addOnId: true } },
      addOns: { where: { contractStatus: "SIGNED" }, include: { invoices: { select: { quarterIndex: true, status: true } } } },
    },
  });
  const parts = partsFor(
    {
      addOnId: null,
      product: deal.soldProduct ?? "Aftalen",
      saleAmount: deal.saleAmount,
      renewalAmount: deal.renewalAmount,
      bindingMonths: deal.bindingMonths,
      renewalMonths: deal.renewalMonths,
      establishmentFee: deal.establishmentFee,
      billingStart: deal.billingStartDate,
      autoRenew: deal.autoRenew,
      termNumber: deal.currentTermNumber,
    },
    deal.invoices.filter((i) => !i.addOnId && i.termNumber === deal.currentTermNumber),
    on
  );
  for (const a of deal.addOns) {
    if (a.endDate && a.endDate < on) continue;
    parts.push(
      ...partsFor(
        { addOnId: a.id, product: a.soldProduct, saleAmount: a.saleAmount, renewalAmount: a.renewalAmount, bindingMonths: a.bindingMonths, renewalMonths: a.renewalMonths, establishmentFee: a.establishmentFee, billingStart: a.liveAt, autoRenew: a.autoRenew, termNumber: 1 },
        a.invoices,
        on
      )
    );
  }
  return parts;
}

/** The final invoice's note and lines (one line per product and kind - the periods of a product summed). */
export function finalInvoiceContent(parts: SettlementPart[], on: Date, language: "da" | "en"): { note: string; lines: DineroInvoiceLine[] } {
  const en = language === "en";
  const lines: DineroInvoiceLine[] = [];
  const keys = [...new Set(parts.map((p) => `${p.addOnId ?? ""}|${p.kind}`))];
  for (const key of keys) {
    const group = parts.filter((p) => `${p.addOnId ?? ""}|${p.kind}` === key);
    const amount = group.reduce((s, p) => s + p.amount, 0);
    const product = group[0].product;
    if (group[0].kind === "establishment") {
      lines.push({ description: en ? `Setup of ${product}` : `Etablering af ${product}`, amount });
    } else {
      const from = group.reduce((m, p) => (p.from! < m ? p.from! : m), group[0].from!);
      const to = group.reduce((m, p) => (p.to! > m ? p.to! : m), group[0].to!);
      lines.push({ description: en ? `${product}: remainder of the binding period ${fmt(from, true)} - ${fmt(to, true)}` : `${product}: resterende bindingsperiode ${fmt(from, false)} - ${fmt(to, false)}`, amount });
    }
  }
  const note = en
    ? `Final invoice: The agreement has been terminated as of ${fmt(on, true)} due to non-payment. This invoice covers the remainder of the binding period${parts.some((p) => p.kind === "establishment") ? " and the setup fee" : ""}. Previous unpaid invoices must still be paid.`
    : `Slutfaktura: Aftalen er ophævet pr. ${fmt(on, false)} på grund af manglende betaling. Fakturaen dækker den resterende del af bindingsperioden${parts.some((p) => p.kind === "establishment") ? " og etableringen" : ""}. Tidligere fakturaer, der ikke er betalt, skal stadig betales.`;
  return { note, lines };
}

/**
 * Writes and sends the final invoice: the parts become Invoice rows (finalSettlement) on one Dinero invoice dated today,
 * net 8 - never through Betalingsservice. Then every unpaid invoice of the customer is marked as handed to debt
 * collection. The caller checks who may do it (admin) and stops the customer.
 */
export async function sendFinalInvoice(dealId: string, on: Date): Promise<{ ok: true; amount: number; number: string | null } | { ok: false; error: string }> {
  if (!FINAL_INVOICE_TEXT_APPROVED) return { ok: false, error: "Teksten på slutfakturaen er ikke godkendt endnu." };
  if (!(await isDineroConfigured())) return { ok: false, error: "Dinero er ikke sat op - slutfakturaen kan ikke laves." };
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  const parts = await finalSettlementParts(dealId, on);
  const amount = parts.reduce((s, p) => s + p.amount, 0);
  if (!parts.length || amount <= 0) return { ok: false, error: "Der er ikke mere at fakturere - resten af bindingen er allerede faktureret." };
  const language = parseContractProducts(deal.contractProducts)?.language === "en" ? "en" : "da";
  const { note, lines } = finalInvoiceContent(parts, on, language);

  const today = new Date();
  const rows = await prisma.$transaction(
    parts.map((p) =>
      prisma.invoice.upsert({
        where: { dealId_termNumber_quarterIndex_addOnKey: { dealId, termNumber: p.termNumber, quarterIndex: p.quarterIndex, addOnKey: p.addOnId ?? "" } },
        create: { dealId, addOnId: p.addOnId, addOnKey: p.addOnId ?? "", termNumber: p.termNumber, quarterIndex: p.quarterIndex, amount: p.amount, scheduledDate: p.from ?? today, status: "PENDING", finalSettlement: true },
        update: { amount: p.amount, status: "PENDING", failureReason: null, finalSettlement: true },
      })
    )
  );
  try {
    const result = await createQuarterlyInvoiceDraft({
      existingContactGuid: deal.dineroContactGuid,
      companyName: deal.companyName,
      cvrNumber: deal.cvrNumber,
      contactEmail: deal.invoiceEmail || deal.contactEmail,
      contactPhone: deal.contactPhone,
      address: deal.address,
      eanNumber: deal.eanNumber,
      attPerson: deal.contactName,
      note,
      lines,
      invoiceDate: today,
      paymentDays: 8,
      collectedViaBetalingsservice: false,
      invoiceTemplateId: null,
    });
    const dueDate = new Date(today.getTime() + 8 * 86_400_000);
    await prisma.$transaction([
      ...rows.map((r) =>
        prisma.invoice.update({
          where: { id: r.id },
          data: {
            status: "DRAFT_CREATED",
            dineroInvoiceGuid: result.invoiceGuid,
            dineroInvoiceNumber: result.invoiceNumber,
            sentAt: result.sendError ? null : today,
            dueDate,
            collectViaBs: false,
            failureReason: result.sendError ? `Oprettet, men ikke sendt automatisk: ${result.sendError}` : null,
          },
        })
      ),
      ...(result.isTest || deal.dineroContactGuid === result.contactGuid ? [] : [prisma.deal.update({ where: { id: deal.id }, data: { dineroContactGuid: result.contactGuid } })]),
    ]);
    return { ok: true, amount, number: result.invoiceNumber };
  } catch (err) {
    const error = err instanceof Error ? err.message : "Ukendt fejl";
    await prisma.invoice.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { status: "FAILED", failureReason: error } });
    return { ok: false, error: `Slutfakturaen kunne ikke laves i Dinero: ${error}` };
  }
}

/** Every unpaid invoice of the customer (sent, not paid, not fully credited) is marked as handed to debt collection. */
export async function markUnpaidForDebtCollection(dealId: string): Promise<number> {
  const r = await prisma.invoice.updateMany({
    where: { dealId, paidAt: null, creditedFull: false, debtCollectionAt: null, status: { in: ["DRAFT_CREATED", "SENT_MANUALLY"] } },
    data: { debtCollectionAt: new Date() },
  });
  return r.count;
}
