import { prisma } from "@/lib/db";
import { createQuarterlyInvoiceDraft, isDineroConfigured } from "@/lib/dinero";
import { parseContractProducts } from "@/lib/contract-template-data";

/*
 * "Kunden aflyste for sent" (contract section 4, approved 2026-11-30): a booked filming cancelled or moved less than
 * 12 hours before - one full working day, 8 hours at 350 kr. excl. VAT = 2,800 kr. One invoice in Dinero, dated today,
 * net 8, never through Betalingsservice. Its Invoice row is told apart by addOnKey "fee:<filming day>" (quarterIndex -2,
 * termNumber 0), so it never counts as a setup fee or a quarter - and the same filming can't be charged twice.
 * Only for contracts with the clause: one with a filming (tour or drone), sent after it went in.
 */

export const CANCELLATION_FEE = 2800;
export const FEE_KEY_PREFIX = "fee:";
/** The fee's own invoice words - customer-facing, so off until the text is approved. */
export const CANCELLATION_FEE_TEXT_APPROVED = false;
/** When the clause went into the contracts - a contract sent before it doesn't have it. */
export const CANCELLATION_CLAUSE_FROM = new Date("2026-11-30T16:30:00Z");

export const isFeeRow = (inv: { addOnKey: string }) => inv.addOnKey.startsWith(FEE_KEY_PREFIX);

const fmt = (d: Date, en: boolean) => new Intl.DateTimeFormat(en ? "en-GB" : "da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);

export function cancellationFeeContent(filmingDay: Date, en: boolean) {
  return en
    ? {
        note: `Cancellation fee: The filming on ${fmt(filmingDay, true)} was cancelled or rescheduled less than 12 hours before the agreed time, cf. section 4 of the agreement.`,
        line: `Cancellation of filming on ${fmt(filmingDay, true)} - one full working day (8 hours at DKK 350 excl. VAT)`,
      }
    : {
        note: `Gebyr for aflysning af optagelse: Optagelsen d. ${fmt(filmingDay, false)} blev aflyst eller flyttet mindre end 12 timer før det aftalte tidspunkt, jf. aftalens afsnit 4.`,
        line: `Aflysning af optagelse d. ${fmt(filmingDay, false)} - én fuld arbejdsdag (8 timer à 350 kr. ekskl. moms)`,
      };
}

/** Why this customer can't be charged the fee (null = they can). */
export function cancellationFeeProblem(deal: { contractStatus: string; contractSentAt: Date | null; contractProducts: unknown }): string | null {
  const p = parseContractProducts(deal.contractProducts);
  if (deal.contractStatus !== "SIGNED" || !p) return "Kunden har ikke en underskrevet kontrakt.";
  if (!p.nextviewTour.selected && !p.droneOptagelse.selected) return "Kontrakten har ingen optagelse - gebyret står ikke i den.";
  if (!deal.contractSentAt || deal.contractSentAt < CANCELLATION_CLAUSE_FROM) return "Kunden skrev under før aflysningsgebyret kom i kontrakten - det kan ikke opkræves.";
  return null;
}

/** Sends the fee for a filming on `day` (YYYY-MM-DD). The caller checks who may. */
export async function sendCancellationFee(dealId: string, day: string): Promise<{ ok: true; number: string | null } | { ok: false; error: string }> {
  if (!CANCELLATION_FEE_TEXT_APPROVED) return { ok: false, error: "Teksten på fakturaen for aflysning er ikke godkendt endnu." };
  if (!(await isDineroConfigured())) return { ok: false, error: "Dinero er ikke sat op." };
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  const problem = cancellationFeeProblem(deal);
  if (problem) return { ok: false, error: problem };
  const filmingDay = new Date(`${day}T00:00:00Z`);
  const key = `${FEE_KEY_PREFIX}${day}`;
  const existing = await prisma.invoice.findUnique({ where: { dealId_termNumber_quarterIndex_addOnKey: { dealId, termNumber: 0, quarterIndex: -2, addOnKey: key } } });
  if (existing && existing.status !== "FAILED") return { ok: false, error: "Aflysningen den dag er allerede faktureret." };
  const row = existing
    ? await prisma.invoice.update({ where: { id: existing.id }, data: { status: "PENDING", failureReason: null } })
    : await prisma.invoice.create({ data: { dealId, termNumber: 0, quarterIndex: -2, addOnKey: key, amount: CANCELLATION_FEE, scheduledDate: filmingDay, status: "PENDING" } });
  const en = parseContractProducts(deal.contractProducts)?.language === "en";
  const { note, line } = cancellationFeeContent(filmingDay, en);
  const today = new Date();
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
      lines: [{ description: line, amount: CANCELLATION_FEE }],
      invoiceDate: today,
      paymentDays: 8,
      collectedViaBetalingsservice: false,
      invoiceTemplateId: null,
    });
    await prisma.$transaction([
      prisma.invoice.update({
        where: { id: row.id },
        data: {
          status: "DRAFT_CREATED",
          dineroInvoiceGuid: result.invoiceGuid,
          dineroInvoiceNumber: result.invoiceNumber,
          sentAt: result.sendError ? null : today,
          dueDate: new Date(today.getTime() + 8 * 86_400_000),
          collectViaBs: false,
          failureReason: result.sendError ? `Oprettet, men ikke sendt automatisk: ${result.sendError}` : null,
        },
      }),
      ...(result.isTest || deal.dineroContactGuid === result.contactGuid ? [] : [prisma.deal.update({ where: { id: deal.id }, data: { dineroContactGuid: result.contactGuid } })]),
    ]);
    return { ok: true, number: result.invoiceNumber };
  } catch (err) {
    const error = err instanceof Error ? err.message : "Ukendt fejl";
    await prisma.invoice.update({ where: { id: row.id }, data: { status: "FAILED", failureReason: error } });
    return { ok: false, error: `Fakturaen kunne ikke laves i Dinero: ${error}` };
  }
}
