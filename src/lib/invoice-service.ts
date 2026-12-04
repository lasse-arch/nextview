import { addMonths, subMonths, addDays, startOfMonth, max as maxDate, startOfDay } from "date-fns";
import { prisma } from "@/lib/db";
import { isDineroConfigured, createQuarterlyInvoiceDraft, getInvoicePaymentStatus, getInvoiceTotals, type DineroInvoiceLine } from "@/lib/dinero";
import { computeBillingPeriods, computePeriodAmounts } from "@/lib/invoice-schedule";
import { totalContractValue, invoicePeriodLabel, formatDate, dealName } from "@/lib/labels";
import {
  parseContractProducts,
  establishmentLineItems,
  recurringLineItems,
  allSelectedProductLabels,
  recurringProductLabels,
} from "@/lib/contract-template-data";
import type { BsMandateStatus, DealStage, PaymentMethod } from "@prisma/client";
import { collectionDateForPeriod, deliveryDeadline, earliestCollectionDate, utcDay } from "@/lib/betalingsservice/banking-days";
import { ensureBsCustomerNumber, resolveBsPayer } from "@/lib/betalingsservice/service";
import { addOnEnd } from "@/lib/add-on-revenue";

const ACTIVE_CUSTOMER_STAGES: DealStage[] = ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"];
export const HANDLED_STATUSES = ["DRAFT_CREATED", "IMPORTED", "SENT_MANUALLY"];
/** How far past "now" to keep generating rolling periods for, so upcoming
 * quarters are always ready to draft ahead of their trigger date. */
const ROLLING_HORIZON_MONTHS = 4;

/** The CRM only started being used for invoicing from Q4 2026 - some deals'
 * billingStartDate predates that (backfilled from before the system was in
 * use), so without this floor both the automated due-line generator and the
 * "marker kvartal sendt manuelt" picker would treat Q1-Q3 2026 as real,
 * unhandled quarters - e.g. marking Q4 done by hand and then hitting "Opret
 * faktura-kladde" would draft Q3 right after, since nothing had marked it
 * handled and it hadn't technically finished yet. Periods before this floor
 * are skipped entirely, the same as already-elapsed ones. */
export const INVOICING_FLOOR = new Date(2026, 9, 1);

export type InvoiceRunSummary = {
  configured: boolean;
  checked: number;
  created: number;
  failed: number;
  churned?: number;
  paymentsChecked?: number;
  paymentsNewlyPaid?: number;
  /** Set only when nothing was due right now - when the next quarterly (or establishment) draft will actually become due. */
  nextDueDateLabel?: string;
};

type DueLine = { quarterIndex: number; amount: number; scheduledDate: Date };

/**
 * Due lines for a deal's *current* contract term: a one-time establishment
 * fee (quarterIndex 0) plus calendar-quarter-aligned recurring periods
 * (quarterIndex 1+), each draftable a short lead time before it starts (see
 * DRAFT_LEAD_TIME_DAYS in invoice-schedule.ts). Only lines whose trigger
 * date has passed are returned.
 *
 * The establishment fee bills the day after the contract is signed -
 * independent of billingStartDate, since that's the delivery/go-live date
 * and signing typically happens well before delivery. Deals imported
 * without a recorded signing date fall back to billingStartDate so they
 * still get invoiced.
 *
 * The recurring periods still depend on billingStartDate. Billing only
 * ever applies going forward from today - never retroactively backfill
 * quarters that have already fully elapsed (e.g. a customer whose
 * billingStartDate predates this automation existing).
 *
 * Billing isn't cut off just because the binding period has ended - most
 * contracts roll on until they're actually terminated (with notice). So
 * periods are generated up to the deal's computed `contractEndDate` if a
 * termination notice has been given, or otherwise up to a rolling horizon
 * a few months ahead, so upcoming quarters are always ready in time.
 *
 * `handledQuarterIndexes` (e.g. one marked "sendt manuelt") is skipped
 * entirely - not just excluded from the due lines, but also from
 * `nextDueDate`, so an already-handled quarter's trigger date doesn't get
 * reported as the next thing coming up when a later, still-unhandled
 * quarter is actually next.
 */
function computeDueLines(
  deal: {
    saleAmount: number | null;
    /** The monthly price after the binding (null: the same price runs on). */
    renewalAmount: number | null;
    bindingMonths: number | null;
    establishmentFee: number | null;
    billingStartDate: Date | null;
    contractSignedAt: Date | null;
    contractEndDate: Date | null;
    stage?: string;
    establishmentAwaitingApproval?: boolean;
  },
  options: { sendEstablishmentNow?: boolean; sendPeriodsNow?: boolean; betalingsservice?: boolean; termNumber?: number } = {},
  handledQuarterIndexes: Set<number> = new Set()
): { lines: DueLine[]; nextDueDate: Date | null } {
  const now = new Date();
  const lines: DueLine[] = [];
  let nextDueDate: Date | null = null;

  const establishmentDueDate = deal.contractSignedAt ? addDays(deal.contractSignedAt, 2) : deal.billingStartDate;
  // Normally the establishment fee waits 48 hours after signing (customers
  // felt an invoice the next day came too fast), so it's not drafted right
  // after a contract gets signed. A seller
  // choosing to send it same-day via the deal page's manual button can
  // override that wait with sendEstablishmentNow.
  const establishmentReady = options.sendEstablishmentNow
    ? Boolean(deal.contractSignedAt || deal.billingStartDate)
    : Boolean(establishmentDueDate && establishmentDueDate <= now);
  // A customer who was already live and being billed before the CRM started
  // invoicing (see INVOICING_FLOOR), or whose contract has already ended,
  // had their establishment fee billed outside it - there's just no record
  // of that here, so it must never be billed again. Signing before the floor
  // alone doesn't count: a customer signed in late September and not live
  // yet still owes it.
  const establishmentPredatesInvoicing =
    Boolean(deal.billingStartDate && deal.billingStartDate < INVOICING_FLOOR) ||
    Boolean(deal.contractEndDate && deal.contractEndDate < now);
  if (
    deal.establishmentFee &&
    deal.establishmentFee > 0 &&
    !handledQuarterIndexes.has(0) &&
    !establishmentPredatesInvoicing &&
    // Agreed with the customer: only once they've approved the product -
    // which is when the deal is set Live. Never by itself before that.
    !(deal.establishmentAwaitingApproval && deal.stage !== "LIVE")
  ) {
    if (establishmentReady) {
      lines.push({
        quarterIndex: 0,
        amount: deal.establishmentFee,
        scheduledDate: establishmentDueDate ?? now,
      });
    } else if (establishmentDueDate) {
      nextDueDate = establishmentDueDate;
    }
  }

  if (!deal.billingStartDate || !deal.saleAmount || !deal.bindingMonths) return { lines, nextDueDate };

  const contractEnd = addMonths(deal.billingStartDate, deal.bindingMonths);
  const until = deal.contractEndDate ?? maxDate([contractEnd, addMonths(now, ROLLING_HORIZON_MONTHS)]);

  const periods = computeBillingPeriods(deal.billingStartDate, deal.bindingMonths, until);
  // saleAmount is the monthly fee; computePeriodAmounts wants the contract's total value for the binding period.
  const amounts = computePeriodAmounts(totalContractValue(deal), periods, deal.billingStartDate, deal.bindingMonths, deal.renewalAmount);

  // firstRelevantIndex is the first period that hasn't ended yet and starts
  // at or after the system's real invoicing floor; anything before it is
  // stale history and is skipped entirely. findIndex returns -1 when NO
  // period qualifies (e.g. a short contract that fully ended before the
  // floor) - that must mean "skip all of them", not "skip none": `i < -1`
  // is never true, so treating -1 literally would have flooded every
  // historical period back in as newly due all at once.
  const firstRelevantIndexRaw = periods.findIndex((p) => p.endDate >= now && p.startDate >= INVOICING_FLOOR);
  const firstRelevantIndex = firstRelevantIndexRaw === -1 ? periods.length : firstRelevantIndexRaw;

  // A seller manually clicking "Opret faktura-kladde" (sendPeriodsNow) can
  // jump the gun on the very next NOT-YET-DUE period's own lead time, the
  // same way sendEstablishmentNow already does for the establishment fee -
  // but only that single one: `sawFirstNotDuePeriod` makes sure a period
  // further out is never forced just because an earlier one it was blocked
  // on (see below) wasn't - it's either that period or nothing this run,
  // not "skip ahead to whichever period after it happens to be forceable".
  //
  // A period starting 1 January additionally can't be forced at all until
  // December (the last month of the preceding quarter) has actually
  // started - jumping it earlier would risk a seller sending a new year's
  // first invoice while still deep in the old year.
  let sawFirstNotDuePeriod = false;
  periods.forEach((period, i) => {
    if (i < firstRelevantIndex) return;
    if (handledQuarterIndexes.has(period.index)) return;

    // A Betalingsservice customer's quarter has to be in a BS file by the
    // 6th last banking day of the month before it starts, so its invoice is
    // made from the 1st of that month instead of a week before - except the
    // first period, which is a normal invoice (see collectsViaBs).
    const draftTriggerDate =
      options.betalingsservice && collectsViaBs("BETALINGSSERVICE", options.termNumber ?? 1, period.index)
        ? startOfMonth(subMonths(period.startDate, 1))
        : period.draftTriggerDate;

    if (draftTriggerDate <= now) {
      lines.push({ quarterIndex: period.index, amount: amounts[i], scheduledDate: period.startDate });
      return;
    }

    if (!nextDueDate || draftTriggerDate < nextDueDate) nextDueDate = draftTriggerDate;
    if (sawFirstNotDuePeriod) return;
    sawFirstNotDuePeriod = true;

    const isCalendarYearStart = period.startDate.getMonth() === 0 && period.startDate.getDate() === 1;
    const canForceThisPeriod = !isCalendarYearStart || now >= startOfMonth(subMonths(period.startDate, 1));
    if (options.sendPeriodsNow && canForceThisPeriod) {
      lines.push({ quarterIndex: period.index, amount: amounts[i], scheduledDate: period.startDate });
    }
  });

  return { lines, nextDueDate };
}

type DraftableDeal = {
  id: string;
  companyName: string;
  displayName: string | null;
  cvrNumber: string | null;
  invoiceEmail: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  eanNumber: string | null;
  contactName: string | null;
  dineroContactGuid: string | null;
  soldProduct: string | null;
  contractProducts: unknown;
  paymentMethod: PaymentMethod;
  bsCustomerNumber: string | null;
  bsMandateStatus: BsMandateStatus | null;
};

/** What a Betalingsservice customer's invoice text needs: whether they're
 * signed up for automatic payment, and the numbers to sign up with if not. */
export type BsInvoiceInfo = {
  mandateActive: boolean;
  customerNumber: string | null;
  pbsNumber: string | null;
  debtorGroupNumber: string | null;
  /** The BS Tilmeldingslink (sign-up with MitID), if set up. */
  signupLink?: string | null;
};

async function bsInvoiceTemplateId(): Promise<string | null> {
  const settings = await prisma.bsSettings.findUnique({ where: { id: "default" }, select: { dineroInvoiceTemplateId: true } });
  return settings?.dineroInvoiceTemplateId ?? null;
}

async function bsInvoiceInfo(deal: { id: string }): Promise<BsInvoiceInfo> {
  // A branch billed together with its parent signs up (and is collected)
  // under the parent's customer number - see bsPayerOf.
  const payer = await resolveBsPayer(deal.id);
  // Every deal starts out on Betalingsservice, so a new one may not have
  // its customer number yet - its invoice text needs it to sign up with.
  const customerNumber = payer.bsCustomerNumber ?? (await ensureBsCustomerNumber(payer.id));
  const settings = await prisma.bsSettings.findUnique({
    where: { id: "default" },
    select: { pbsNumber: true, debtorGroupNumber: true, signupLink: true },
  });
  return {
    mandateActive: payer.bsMandateStatus === "ACTIVE",
    customerNumber,
    pbsNumber: settings?.pbsNumber ?? null,
    debtorGroupNumber: settings?.debtorGroupNumber ?? null,
    signupLink: settings?.signupLink ?? null,
  };
}

/** Where to sign up: the BS Tilmeldingslink (MitID) when set up, otherwise
 * the online bank. (betalingsservice.dk itself has no sign-up.) */
function signUpWhere(info: BsInvoiceInfo, language: "da" | "en"): string {
  if (info.signupLink) {
    return language === "en"
      ? `Sign up with MitID here: ${info.signupLink} - or in your online banking.`
      : `Tilmeld jer med MitID her: ${info.signupLink} - eller i jeres netbank.`;
  }
  return language === "en" ? "Sign up in your online banking." : "Tilmelding sker i jeres netbank.";
}

/**
 * The Betalingsservice block at the top of the invoice - modelled on how
 * utilities word it: automatic payment says so; otherwise it says the
 * invoice is NOT on automatic payment, that a payment slip is coming, not to
 * pay by bank transfer, and exactly what to sign up with.
 */
export function bsInvoiceNotice(info: BsInvoiceInfo | undefined, dateLabel: string, language: "da" | "en"): string {
  const signUp =
    info?.pbsNumber && info.debtorGroupNumber && info.customerNumber
      ? language === "en"
        ? `\nTo sign up for automatic payment via Betalingsservice, use:\nPBS no.: ${info.pbsNumber}   Debtor group no.: ${info.debtorGroupNumber}   PBS customer no.: ${info.customerNumber}\n${signUpWhere(info, "en")}`
        : `\nVed tilmelding til Betalingsservice skal følgende oplysninger benyttes:\nPBS-nr.: ${info.pbsNumber}   Deb.gr.nr.: ${info.debtorGroupNumber}   PBS-kundenr.: ${info.customerNumber}\n${signUpWhere(info, "da")}`
      : "";
  if (info?.mandateActive) {
    return language === "en"
      ? `This invoice is paid automatically via Betalingsservice on ${dateLabel} - you don't need to do anything. Please do NOT pay it by bank transfer.`
      : `Denne faktura betales automatisk via Betalingsservice d. ${dateLabel} - du skal ikke foretage dig noget. Betal den IKKE via bankoverførsel.`;
  }
  return language === "en"
    ? `This invoice is NOT signed up for automatic payment.\nYou will receive a payment slip from Betalingsservice with payment on ${dateLabel} - please do NOT pay this invoice by bank transfer.${signUp}`
    : `Denne faktura er IKKE tilmeldt automatisk betaling.\nDu modtager et indbetalingskort fra Betalingsservice med betaling d. ${dateLabel} - betal IKKE denne faktura via bankoverførsel.${signUp}`;
}

/** An EAN customer (public institution) gets e-invoices - never
 * Betalingsservice, whatever the deal's payment method says. */
function effectivePaymentMethod(deal: { paymentMethod: PaymentMethod; eanNumber: string | null }): PaymentMethod {
  return deal.eanNumber ? "INVOICE" : deal.paymentMethod;
}

/**
 * Whether an invoice for a Betalingsservice customer is collected through
 * Betalingsservice. The establishment fee and the very first period are
 * normal invoices the customer pays straight away (FI code / bank
 * transfer) - a new customer would otherwise wait up to a month for the
 * next BS deadline - and every period after that goes through BS.
 */
export function collectsViaBs(paymentMethod: PaymentMethod, termNumber: number, quarterIndex: number): boolean {
  return paymentMethod === "BETALINGSSERVICE" && quarterIndex > 0 && !(termNumber === 1 && quarterIndex === 1);
}

/** On a Betalingsservice customer's normal invoices (establishment, first
 * period) while they haven't signed up yet: pay this one as usual, and
 * sign up so the next ones are paid automatically. */
export function bsSignupNotice(info: BsInvoiceInfo | undefined, language: "da" | "en"): string | null {
  if (!info || info.mandateActive || !info.pbsNumber || !info.debtorGroupNumber || !info.customerNumber) return null;
  return language === "en"
    ? `Sign up your invoices for automatic payment via Betalingsservice with:\nPBS no.: ${info.pbsNumber}   Debtor group no.: ${info.debtorGroupNumber}   PBS customer no.: ${info.customerNumber}\n${signUpWhere(info, "en")}\nThis invoice is paid as usual by the due date.`
    : `Tilmeld jeres fakturaer til automatisk betaling via Betalingsservice med:\nPBS-nr.: ${info.pbsNumber}   Deb.gr.nr.: ${info.debtorGroupNumber}   PBS-kundenr.: ${info.customerNumber}\n${signUpWhere(info, "da")}\nDenne faktura betales som normalt inden forfaldsdatoen.`;
}

/**
 * Builds the invoice-level note and per-product line items for a due line.
 * Itemizes by product using the deal's contractProducts snapshot (recorded
 * when the contract was signed) - one line per product's setup fee for the
 * establishment invoice (quarterIndex 0), or one line per recurring
 * product proportional to its share of the period's total for later
 * quarters. Deals without a usable contractProducts snapshot (e.g. older
 * or imported deals) fall back to a single flat line, as before.
 */
/**
 * The invoice's wording (note + line item descriptions) follows the
 * language the customer's contract was actually sent in - stored as
 * `language` inside the deal's own snapshotted contractProducts (see
 * ContractProducts) - so a customer who signed an English contract also
 * gets an English invoice, not a Danish one just because we operate in
 * Danish internally.
 */
function buildInvoiceContent(
  deal: { soldProduct: string | null; contractProducts: unknown },
  quarterIndex: number,
  totalAmount: number,
  scheduledDate: Date
): { note: string; lines: DineroInvoiceLine[] } {
  const products = parseContractProducts(deal.contractProducts);
  const language = products?.language ?? "da";
  const setupFeeFallback = language === "en" ? "Setup fee" : "Etableringsgebyr";
  const serviceFallback = language === "en" ? "Service" : "Ydelse";

  if (quarterIndex === 0) {
    if (!products) return { note: setupFeeFallback, lines: [{ description: setupFeeFallback, amount: totalAmount }] };
    const labels = allSelectedProductLabels(products, language);
    return {
      note: labels.length > 0 ? `${language === "en" ? "Setup of" : "Etablering af"} ${labels.join(" + ")}` : setupFeeFallback,
      lines: establishmentLineItems(products, totalAmount, language),
    };
  }

  const quarter = invoicePeriodLabel(scheduledDate, language);
  const fallback = { note: `${deal.soldProduct ?? serviceFallback} - ${quarter}` };
  if (!products) return { ...fallback, lines: [{ description: deal.soldProduct ?? serviceFallback, amount: totalAmount }] };

  const recurringLabels = recurringProductLabels(products, language);
  const lines = recurringLineItems(products, totalAmount, language);
  if (lines.length === 0) return { ...fallback, lines: [{ description: deal.soldProduct ?? serviceFallback, amount: totalAmount }] };

  return { note: `${recurringLabels.join(" + ")} - ${quarter}`, lines };
}

/**
 * Same as buildInvoiceContent, but merges several due lines - possibly from
 * different deals - into ONE Dinero invoice's note + line items (see
 * Deal.combinedInvoicing). Each deal's own line descriptions are prefixed
 * with that deal's name whenever more than one distinct deal is actually
 * involved, so a combined invoice still reads clearly as covering two
 * separate things rather than looking like one doubled-up line item.
 */
function buildCombinedInvoiceContent(
  items: { deal: { companyName: string; displayName: string | null; soldProduct: string | null; contractProducts: unknown }; quarterIndex: number; amount: number; scheduledDate: Date }[]
): { note: string; lines: DineroInvoiceLine[] } {
  const distinctDealNames = new Set(items.map((i) => dealName(i.deal)));
  const multipleDeals = distinctDealNames.size > 1;

  const parts = items.map((item) => ({
    dealLabel: dealName(item.deal),
    ...buildInvoiceContent(item.deal, item.quarterIndex, item.amount, item.scheduledDate),
  }));

  const lines = parts.flatMap((p) =>
    p.lines.map((line) => ({ ...line, description: multipleDeals ? `${p.dealLabel} - ${line.description}` : line.description }))
  );
  const note = parts.map((p) => (multipleDeals ? `${p.dealLabel}: ${p.note}` : p.note)).join(" + ");

  return { note, lines };
}

/**
 * A recurring period's Dinero invoice date. Normally backdated 8 days
 * (Dinero's own Netto+8 payment terms, see createQuarterlyInvoiceDraft) so
 * the due date lands exactly on the period's own start date, regardless of
 * which day within the draft's lead-time window it's actually drafted on -
 * except a period starting 1 January, which is dated that same 1 January
 * with no backdating (due date landing 9 January instead), so a new
 * calendar year's first invoice is never dated into the year before the
 * revenue it covers, and a period that has already started, which is dated
 * today.
 */
function computeRecurringInvoiceDate(periodStart: Date, now = new Date()): Date {
  // A period that has already started (e.g. a customer going live mid-month
  // and invoiced that same day) can't be due on its start date - it's dated
  // today with the normal 8 days to pay instead.
  if (periodStart <= now) return now;
  const isCalendarYearStart = periodStart.getMonth() === 0 && periodStart.getDate() === 1;
  return isCalendarYearStart ? periodStart : addDays(periodStart, -8);
}

/** 8 days after it is sent: the due date of a normal invoice (a quarter dated ahead gets the days in between - see invoiceTerms). */
function invoiceDueDate(invoiceDate: Date): Date {
  return addDays(invoiceDate, 8);
}

type InvoiceTerms = {
  invoiceDate: Date;
  paymentDays: number;
  dueDate: Date;
  collectViaBs: boolean;
  /** Appended to the invoice's note (Dinero "Kommentarer"). */
  noteSuffix: string | null;
};

/** Today's calendar day in Copenhagen, as UTC midnight (see banking-days.ts). */
function copenhagenToday(now: Date): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(now).split("-").map(Number);
  return utcDay(y, m - 1, d);
}

/**
 * Dinero date, payment terms and due date for an invoice. A normal customer
 * - and every establishment fee - gets Netto 8 (see
 * computeRecurringInvoiceDate). A Betalingsservice customer's quarterly
 * invoice is dated today and due on its collection date - the first banking
 * day of the quarter, or for a quarter drafted too late for its own month's
 * BS deadline the first reachable first-of-month - with a note telling them
 * not to pay by bank transfer, since the amount is collected through
 * Betalingsservice.
 */
export function invoiceTerms(
  paymentMethod: PaymentMethod,
  quarterIndex: number,
  scheduledDate: Date,
  language: "da" | "en",
  now = new Date(),
  bs?: BsInvoiceInfo
): InvoiceTerms {
  // The establishment fee is always a normal invoice the customer pays
  // themselves - only the recurring quarters go through Betalingsservice
  // (callers pass "INVOICE" for a BS customer's first period too, see
  // collectsViaBs). A BS customer not signed up yet is told how to.
  if (paymentMethod !== "BETALINGSSERVICE" || quarterIndex === 0) {
    if (quarterIndex === 0) {
      const invoiceDate = new Date();
      return { invoiceDate, paymentDays: 8, dueDate: invoiceDueDate(invoiceDate), collectViaBs: false, noteSuffix: bsSignupNotice(bs, language) };
    }
    // A quarter: sent a week before it starts and due as before (on its first day - 1 January: the 9th) - but dated
    // the day it starts, so the invoice and its VAT belong to the quarter it's for (VAT follows the delivery; Dinero
    // goes by the invoice date). A quarter already started: dated today, as before.
    const sendDate = computeRecurringInvoiceDate(scheduledDate, now);
    const dueDate = invoiceDueDate(sendDate);
    const periodStart = copenhagenToday(scheduledDate);
    const invoiceDate = periodStart > copenhagenToday(now) ? periodStart : sendDate;
    return {
      invoiceDate,
      paymentDays: Math.max(0, Math.round((dueDate.getTime() - invoiceDate.getTime()) / 86_400_000)),
      dueDate,
      collectViaBs: false,
      noteSuffix: bsSignupNotice(bs, language),
    };
  }

  const today = copenhagenToday(now);
  let collectionDate = collectionDateForPeriod(scheduledDate);
  if (deliveryDeadline(collectionDate).getTime() - now.getTime() < 24 * 60 * 60 * 1000) {
    collectionDate = earliestCollectionDate(now);
  }
  // Dated the day its period starts (e.g. 1 January for Q1), though made the month before so Betalingsservice can
  // collect it in time: the invoice - and its VAT - then belongs to the period it's for (Dinero goes by the invoice
  // date). The collection itself is Arpo's own BS file, by the due date - the invoice date doesn't move it.
  const periodStart = copenhagenToday(scheduledDate);
  const invoiceDate = periodStart > today ? periodStart : today;
  const paymentDays = Math.max(0, Math.round((collectionDate.getTime() - invoiceDate.getTime()) / (24 * 60 * 60 * 1000)));
  const dateLabel = new Intl.DateTimeFormat(language === "en" ? "en-GB" : "da-DK", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(collectionDate);
  const noteSuffix = bsInvoiceNotice(bs, dateLabel, language);
  return { invoiceDate, paymentDays, dueDate: collectionDate, collectViaBs: true, noteSuffix };
}

/** The Betalingsservice notice goes first, so it's the first thing the
 * customer reads on the invoice. */
function withNoteSuffix(note: string, suffix: string | null): string {
  return suffix ? `${suffix}\n\n${note}` : note;
}

/** On the establishment invoice (the first one) only: that it was made automatically - approved by Lasse. */
const AUTO_INVOICE_NOTE = {
  da: "Denne faktura er dannet automatisk, efter at aftalen er underskrevet. Har du spørgsmål til den, er du altid velkommen til at skrive til info@nextview360.dk.",
  en: "This invoice was created automatically after the agreement was signed. If you have any questions about it, you're always welcome to write to info@nextview360.dk.",
} as const;

function invoiceLanguage(deal: { contractProducts: unknown }): "da" | "en" {
  return parseContractProducts(deal.contractProducts)?.language === "en" ? "en" : "da";
}

/**
 * Attempts to draft one invoice line in Dinero and records the outcome on
 * its Invoice row. Shared by the bulk quarterly run and the single-invoice
 * "Prøv igen" retry, so both go through the exact same success/failure
 * bookkeeping (contact-guid caching, failureReason, etc).
 *
 * `contactGuidHint` is passed in explicitly (rather than always reading
 * `deal.dineroContactGuid`) so a caller drafting several lines for the same
 * deal back-to-back (e.g. establishment + a quarter, both due at once) can
 * carry forward the contact just created by an earlier line in the same
 * batch - otherwise a fresh contact might not show up yet in Dinero's own
 * CVR lookup by the time the very next line runs, creating a duplicate.
 */
async function draftInvoiceLine(
  deal: DraftableDeal,
  invoiceRow: { id: string; amount: number; termNumber: number; quarterIndex: number; scheduledDate: Date },
  contactGuidHint: string | null
): Promise<{ success: true; contactGuid: string } | { success: false; error: string }> {
  try {
    const content = buildInvoiceContent(deal, invoiceRow.quarterIndex, invoiceRow.amount, invoiceRow.scheduledDate);
    const { note, lines } = (await sharesCvrWithOtherCustomers(deal)) ? withLocationName(deal, content) : content;
    // See computeRecurringInvoiceDate. The one-off establishment fee has no
    // period to align a due date to, so it's simply dated whenever it's
    // actually drafted.
    const terms = invoiceTerms(
      collectsViaBs(effectivePaymentMethod(deal), invoiceRow.termNumber, invoiceRow.quarterIndex) ? "BETALINGSSERVICE" : "INVOICE",
      invoiceRow.quarterIndex,
      invoiceRow.scheduledDate,
      invoiceLanguage(deal),
      new Date(),
      effectivePaymentMethod(deal) === "BETALINGSSERVICE" ? await bsInvoiceInfo(deal) : undefined
    );
    const { invoiceDate } = terms;
    const result = await createQuarterlyInvoiceDraft({
      existingContactGuid: contactGuidHint,
      companyName: deal.companyName,
      cvrNumber: deal.cvrNumber,
      contactEmail: deal.invoiceEmail || deal.contactEmail,
      contactPhone: deal.contactPhone,
      address: deal.address,
      eanNumber: deal.eanNumber,
      attPerson: deal.contactName,
      // The Betalingsservice notice first, then (establishment only) that it was made automatically, then what it's for.
      note: withNoteSuffix(invoiceRow.quarterIndex === 0 ? `${AUTO_INVOICE_NOTE[invoiceLanguage(deal)]}\n\n${note}` : note, terms.noteSuffix),
      lines,
      invoiceDate,
      paymentDays: terms.paymentDays,
      collectedViaBetalingsservice: terms.collectViaBs,
      invoiceTemplateId: terms.collectViaBs ? await bsInvoiceTemplateId() : null,
    });

    await prisma.$transaction([
      prisma.invoice.update({
        where: { id: invoiceRow.id },
        data: {
          status: "DRAFT_CREATED",
          dineroInvoiceGuid: result.invoiceGuid,
          dineroInvoiceNumber: result.invoiceNumber,
          sentAt: result.sendError ? null : new Date(),
          dueDate: terms.dueDate,
          collectViaBs: terms.collectViaBs,
          // The draft itself was created successfully - keep that status even
          // if the automatic booking/emailing step afterwards failed, so a
          // retry never creates a second, duplicate draft for the same
          // period. The send error is kept here just to stay visible; it
          // needs a human to book/send the existing draft by hand in Dinero.
          failureReason: result.sendError ? `Oprettet, men ikke sendt automatisk: ${result.sendError}` : null,
        },
      }),
      // Keep the cached contact GUID in sync with whatever Dinero actually
      // used - not just the first time it's set. Dinero can end up creating
      // a different (e.g. freshly recovered) contact than the one cached
      // here, and leaving the stale GUID in place would make every future
      // invoice for this deal keep failing against a dead contact ID.
      ...(result.isTest || deal.dineroContactGuid === result.contactGuid
        ? []
        : [prisma.deal.update({ where: { id: deal.id }, data: { dineroContactGuid: result.contactGuid } })]),
    ]);

    return { success: true, contactGuid: result.contactGuid };
  } catch (err) {
    const error = err instanceof Error ? err.message : "Ukendt fejl";
    await prisma.invoice.update({ where: { id: invoiceRow.id }, data: { status: "FAILED", failureReason: error } });
    return { success: false, error };
  }
}

/**
 * Whether another active customer has the same CVR - e.g. two locations of
 * one company, each with its own tour. Their invoices all go to the same
 * Dinero contact, so each one has to say which location it's for.
 */
async function sharesCvrWithOtherCustomers(deal: { id: string; cvrNumber: string | null }): Promise<boolean> {
  if (!deal.cvrNumber?.trim()) return false;
  const others = await prisma.deal.count({
    where: {
      id: { not: deal.id },
      cvrNumber: deal.cvrNumber,
      churnedAt: null,
      stage: { in: ACTIVE_CUSTOMER_STAGES },
    },
  });
  return others > 0;
}

/** Puts the deal's own name (e.g. "Boxdepotet Otterup") in front of the
 * invoice's note and lines - same style as a combined invoice. */
function withLocationName(
  deal: { companyName: string; displayName: string | null },
  content: { note: string; lines: DineroInvoiceLine[] }
): { note: string; lines: DineroInvoiceLine[] } {
  const name = dealName(deal);
  return {
    note: `${name}: ${content.note}`,
    lines: content.lines.map((line) => ({ ...line, description: `${name} - ${line.description}` })),
  };
}

/** Re-attempts drafting a single already-existing invoice row - e.g. after fixing a config
 * issue that made it fail - without re-running the full bulk generation. */
export async function retrySingleInvoice(invoiceId: string): Promise<{ success: boolean; error?: string }> {
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { deal: true } });
  const result = await draftInvoiceLine(invoice.deal, invoice, invoice.deal.dineroContactGuid);
  return result.success ? { success: true } : { success: false, error: result.error };
}

type DealWithInvoices = DraftableDeal & {
  id: string;
  displayName: string | null;
  parentDealId: string | null;
  currentTermNumber: number;
  saleAmount: number | null;
  renewalAmount: number | null;
  bindingMonths: number | null;
  establishmentFee: number | null;
  billingStartDate: Date | null;
  contractSignedAt: Date | null;
  contractEndDate: Date | null;
  invoices: { id: string; termNumber: number; quarterIndex: number; status: string; addOnId: string | null }[];
};

/** Splits rows into those collected via Betalingsservice and the rest (see collectsViaBs). */
function groupByCollection<T extends { invoiceRow: { termNumber: number; quarterIndex: number } }>(
  paymentMethod: PaymentMethod,
  rows: T[]
): T[][] {
  const viaBs = rows.filter((r) => collectsViaBs(paymentMethod, r.invoiceRow.termNumber, r.invoiceRow.quarterIndex));
  const normal = rows.filter((r) => !collectsViaBs(paymentMethod, r.invoiceRow.termNumber, r.invoiceRow.quarterIndex));
  return [normal, viaBs].filter((g) => g.length > 0);
}

/*
 * Tillægskontrakter (ContractAddOn): one more product on the same customer, with its own contract and binding. Each is
 * billed like a deal of its own - its setup fee per its contract (2 days after signing, or once it's live when that
 * was agreed), its monthly price in calendar quarters from the day it went live (liveAt) for its own binding - but on
 * the same customer: lines due at the same time as the deal's own go out on one invoice. Its rows carry addOnId (and
 * addOnKey = its id), so they never mix with the deal's own quarters.
 */
type AddOnForBilling = {
  id: string;
  soldProduct: string;
  products: unknown;
  saleAmount: number;
  renewalAmount: number | null;
  establishmentFee: number;
  bindingMonths: number;
  autoRenew: boolean;
  establishmentOnApproval: boolean;
  signedAt: Date | null;
  liveAt: Date | null;
  endDate: Date | null;
  invoices: { id: string; quarterIndex: number; status: string }[];
};

/** Signed add-ons of a deal, with their invoice rows - only these are billed. */
function signedAddOns(dealId: string): Promise<AddOnForBilling[]> {
  return prisma.contractAddOn.findMany({
    where: { dealId, contractStatus: "SIGNED", signedAt: { not: null } },
    include: { invoices: { select: { id: true, quarterIndex: true, status: true } } },
    orderBy: { signedAt: "asc" },
  });
}

function addOnDueLines(
  addOn: AddOnForBilling,
  deal: { contractEndDate: Date | null; paymentMethod: PaymentMethod; eanNumber: string | null },
  options: { sendEstablishmentNow?: boolean; sendPeriodsNow?: boolean }
) {
  const handled = new Set(addOn.invoices.filter((inv) => HANDLED_STATUSES.includes(inv.status)).map((inv) => inv.quarterIndex));
  return computeDueLines(
    {
      saleAmount: addOn.saleAmount,
      renewalAmount: addOn.renewalAmount,
      bindingMonths: addOn.bindingMonths,
      establishmentFee: addOn.establishmentFee,
      billingStartDate: addOn.liveAt,
      contractSignedAt: addOn.signedAt,
      contractEndDate: addOnEnd(addOn, deal),
      // "Etablering faktureres ved underskrift" off: it waits until the product is live, like a deal waits for Live.
      stage: addOn.liveAt && addOn.liveAt <= new Date() ? "LIVE" : "PENDING",
      establishmentAwaitingApproval: addOn.establishmentOnApproval,
    },
    { ...options, betalingsservice: effectivePaymentMethod(deal) === "BETALINGSSERVICE", termNumber: 1 },
    handled
  );
}

type DraftEntry = {
  deal: DraftableDeal;
  invoiceRow: { id: string; termNumber: number; quarterIndex: number; amount: number; scheduledDate: Date };
};

/** The due add-on lines of a deal as invoice rows (created, or a failed one reset), each with the add-on's own products
 * for the invoice's wording. Also when the next not-yet-due one becomes due. */
async function addOnEntries(
  deal: DraftableDeal & { contractEndDate: Date | null },
  addOns: AddOnForBilling[],
  options: { sendEstablishmentNow?: boolean; sendPeriodsNow?: boolean }
): Promise<{ entries: DraftEntry[]; nextDueDate: Date | null }> {
  const entries: DraftEntry[] = [];
  let nextDueDate: Date | null = null;
  for (const addOn of addOns) {
    const { lines, nextDueDate: next } = addOnDueLines(addOn, deal, options);
    if (next && (!nextDueDate || next < nextDueDate)) nextDueDate = next;
    for (const line of lines) {
      const existing = addOn.invoices.find((inv) => inv.quarterIndex === line.quarterIndex);
      if (existing && HANDLED_STATUSES.includes(existing.status)) continue;
      const invoiceRow = existing
        ? await prisma.invoice.update({ where: { id: existing.id }, data: { amount: line.amount, status: "PENDING", failureReason: null } })
        : await prisma.invoice.create({
            data: { dealId: deal.id, addOnId: addOn.id, addOnKey: addOn.id, termNumber: 1, quarterIndex: line.quarterIndex, amount: line.amount, scheduledDate: line.scheduledDate, status: "PENDING" },
          });
      entries.push({ deal: { ...deal, soldProduct: addOn.soldProduct, contractProducts: addOn.products }, invoiceRow });
    }
  }
  return { entries, nextDueDate };
}

/** Drafts every currently-due invoice line for one deal. Shared by the bulk
 * daily run and the "Opret faktura-kladde" button on the deal page. */
async function processDealDueInvoices(
  deal: DealWithInvoices,
  options: { sendEstablishmentNow?: boolean; sendPeriodsNow?: boolean } = {}
): Promise<{ checked: number; created: number; failed: number; nextDueDate: Date | null }> {
  const termInvoices = deal.invoices.filter((inv) => inv.termNumber === deal.currentTermNumber && !inv.addOnId);
  const handledQuarterIndexes = new Set(
    termInvoices.filter((inv) => HANDLED_STATUSES.includes(inv.status)).map((inv) => inv.quarterIndex)
  );
  const { lines: dueLines, nextDueDate } = computeDueLines(
    deal,
    { ...options, betalingsservice: effectivePaymentMethod(deal) === "BETALINGSSERVICE", termNumber: deal.currentTermNumber },
    handledQuarterIndexes
  );

  let checked = 0;
  let created = 0;
  let failed = 0;
  // Carried forward across lines so a contact just created for e.g. the
  // establishment fee is reused directly for the next due line (a quarter)
  // in the same run, instead of re-querying Dinero's CVR lookup - which may
  // not see a contact created moments earlier yet, creating a duplicate.
  let contactGuidHint = deal.dineroContactGuid;

  const rows: DraftEntry[] = [];
  for (const line of dueLines) {
    const existingInvoice = termInvoices.find((inv) => inv.quarterIndex === line.quarterIndex);
    if (existingInvoice && HANDLED_STATUSES.includes(existingInvoice.status)) continue;

    checked++;

    rows.push({
      deal,
      invoiceRow: existingInvoice
        ? await prisma.invoice.update({
            where: { id: existingInvoice.id },
            data: { amount: line.amount, status: "PENDING", failureReason: null },
          })
        : await prisma.invoice.create({
            data: {
              dealId: deal.id,
              termNumber: deal.currentTermNumber,
              quarterIndex: line.quarterIndex,
              amount: line.amount,
              scheduledDate: line.scheduledDate,
              status: "PENDING",
            },
          }),
    });
  }

  // The customer's tillægskontrakter: their due lines go on the same invoice as the deal's own when due together.
  const addOns = await addOnEntries(deal, await signedAddOns(deal.id), options);
  checked += addOns.entries.length;
  rows.push(...addOns.entries);
  const nextDue = [nextDueDate, addOns.nextDueDate].filter((d): d is Date => Boolean(d)).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

  // Lines due together go out as one invoice - e.g. the setup fee and the
  // first period when a deal goes Live - as long as they're paid the same
  // way: a Betalingsservice-collected quarter is never pulled onto a normal
  // invoice (or the other way round).
  for (const group of groupByCollection(effectivePaymentMethod(deal), rows)) {
    if (group.length > 1) {
      const result = await draftRowsAsOneInvoice(deal, group);
      created += result.created;
      failed += result.failed;
      if (result.created > 0) contactGuidHint = (await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).dineroContactGuid;
      continue;
    }
    const result = await draftInvoiceLine(group[0].deal, group[0].invoiceRow, contactGuidHint);
    if (result.success) {
      created++;
      contactGuidHint = result.contactGuid;
    } else {
      failed++;
    }
  }

  return { checked, created, failed, nextDueDate: nextDue };
}

/**
 * Drafts several due invoice rows as ONE Dinero invoice - every row ends up
 * pointing at the same invoice (guid/number), so each keeps its own amount,
 * status and payment tracking. Used for a combined-invoicing group of
 * deals (see Deal.combinedInvoicing), and for one deal with several lines
 * due in the same run (e.g. its setup fee and first period, both released
 * when it goes Live) - the customer then gets one invoice, not one each.
 * The rows must agree on Betalingsservice (see groupByCollection).
 */
async function draftRowsAsOneInvoice(
  leadDeal: DraftableDeal,
  invoiceRows: {
    deal: DraftableDeal;
    invoiceRow: { id: string; termNumber: number; quarterIndex: number; amount: number; scheduledDate: Date };
  }[]
): Promise<{ created: number; failed: number }> {
  const combined = buildCombinedInvoiceContent(
    invoiceRows.map(({ deal, invoiceRow }) => ({
      deal,
      quarterIndex: invoiceRow.quarterIndex,
      amount: invoiceRow.amount,
      scheduledDate: invoiceRow.scheduledDate,
    }))
  );
  // One deal's lines get the location name like its single invoices would
  // (several deals' lines are already prefixed with each deal's name).
  const singleDeal = new Set(invoiceRows.map((r) => r.deal.id)).size === 1;
  const { note, lines } =
    singleDeal && (await sharesCvrWithOtherCustomers(leadDeal)) ? withLocationName(leadDeal, combined) : combined;
  const anyRecurringLine = invoiceRows.find((r) => r.invoiceRow.quarterIndex > 0);
  // A combined invoice is only collected through Betalingsservice when every
  // line on it would be - one that includes an establishment fee or a
  // first period is a normal invoice as a whole (see collectsViaBs).
  const allViaBs = invoiceRows.every((r) =>
    collectsViaBs(effectivePaymentMethod(leadDeal), r.invoiceRow.termNumber, r.invoiceRow.quarterIndex)
  );
  const terms = invoiceTerms(
    allViaBs ? "BETALINGSSERVICE" : "INVOICE",
    anyRecurringLine ? anyRecurringLine.invoiceRow.quarterIndex : 0,
    (anyRecurringLine ?? invoiceRows[0]).invoiceRow.scheduledDate,
    invoiceLanguage(leadDeal),
    new Date(),
    effectivePaymentMethod(leadDeal) === "BETALINGSSERVICE" ? await bsInvoiceInfo(leadDeal) : undefined
  );
  const { invoiceDate } = terms;

  try {
    const result = await createQuarterlyInvoiceDraft({
      existingContactGuid: leadDeal.dineroContactGuid,
      companyName: leadDeal.companyName,
      cvrNumber: leadDeal.cvrNumber,
      contactEmail: leadDeal.invoiceEmail || leadDeal.contactEmail,
      contactPhone: leadDeal.contactPhone,
      address: leadDeal.address,
      eanNumber: leadDeal.eanNumber,
      attPerson: leadDeal.contactName,
      note: withNoteSuffix(note, terms.noteSuffix),
      lines,
      invoiceDate,
      paymentDays: terms.paymentDays,
      collectedViaBetalingsservice: terms.collectViaBs,
      invoiceTemplateId: terms.collectViaBs ? await bsInvoiceTemplateId() : null,
    });

    await prisma.$transaction([
      ...invoiceRows.map(({ invoiceRow }) =>
        prisma.invoice.update({
          where: { id: invoiceRow.id },
          data: {
            status: "DRAFT_CREATED",
            dineroInvoiceGuid: result.invoiceGuid,
            dineroInvoiceNumber: result.invoiceNumber,
            sentAt: result.sendError ? null : new Date(),
            dueDate: terms.dueDate,
            collectViaBs: terms.collectViaBs,
            failureReason: result.sendError ? `Oprettet, men ikke sendt automatisk: ${result.sendError}` : null,
          },
        })
      ),
      ...(result.isTest || leadDeal.dineroContactGuid === result.contactGuid
        ? []
        : [prisma.deal.update({ where: { id: leadDeal.id }, data: { dineroContactGuid: result.contactGuid } })]),
    ]);

    return { created: invoiceRows.length, failed: 0 };
  } catch (err) {
    const error = err instanceof Error ? err.message : "Ukendt fejl";
    await prisma.$transaction(
      invoiceRows.map(({ invoiceRow }) =>
        prisma.invoice.update({ where: { id: invoiceRow.id }, data: { status: "FAILED", failureReason: error } })
      )
    );
    return { created: 0, failed: invoiceRows.length };
  }
}

/**
 * Finds every group of 2+ deals that should be billed as one combined
 * Dinero invoice (see Deal.combinedInvoicing): a parent with the flag set,
 * clustered with whichever of its branches share its exact cvrNumber. Most
 * linked branches (independent legal entities, each with their own CVR)
 * never match anything here and keep billing separately, flag or no flag -
 * only an actual CVR match inside an opted-in group forms a combined group.
 */
async function findCombinedBillingGroups(): Promise<string[][]> {
  const parents = await prisma.deal.findMany({
    where: { combinedInvoicing: true },
    select: { id: true, cvrNumber: true, branches: { select: { id: true, cvrNumber: true } } },
  });

  const groups: string[][] = [];
  for (const parent of parents) {
    const family = [{ id: parent.id, cvrNumber: parent.cvrNumber }, ...parent.branches];
    const byCvr = new Map<string, string[]>();
    for (const member of family) {
      if (!member.cvrNumber) continue;
      const ids = byCvr.get(member.cvrNumber) ?? [];
      ids.push(member.id);
      byCvr.set(member.cvrNumber, ids);
    }
    for (const ids of byCvr.values()) {
      if (ids.length >= 2) groups.push(ids);
    }
  }
  return groups;
}

/**
 * Same job as processDealDueInvoices, but across a whole combined-billing
 * group (see findCombinedBillingGroups): every member's own due lines are
 * computed exactly as normal (each deal still tracks its own term/billing
 * dates independently), then - if 2+ deals actually have something due in
 * this run - drafted as ONE Dinero invoice instead of one each. A group
 * where only one member happens to have something due this run is just
 * passed straight through to the normal single-deal path, since there's
 * nothing to combine yet.
 */
async function processCombinedDueInvoices(
  deals: DealWithInvoices[],
  options: { sendEstablishmentNow?: boolean; sendPeriodsNow?: boolean } = {}
): Promise<{ checked: number; created: number; failed: number }> {
  const perDeal = deals.map((deal) => {
    const termInvoices = deal.invoices.filter((inv) => inv.termNumber === deal.currentTermNumber && !inv.addOnId);
    const handledQuarterIndexes = new Set(
      termInvoices.filter((inv) => HANDLED_STATUSES.includes(inv.status)).map((inv) => inv.quarterIndex)
    );
    const { lines } = computeDueLines(
      deal,
      { ...options, betalingsservice: effectivePaymentMethod(deal) === "BETALINGSSERVICE", termNumber: deal.currentTermNumber },
      handledQuarterIndexes
    );
    const dueLines = lines.filter((line) => {
      const existing = termInvoices.find((inv) => inv.quarterIndex === line.quarterIndex);
      return !(existing && HANDLED_STATUSES.includes(existing.status));
    });
    return { deal, termInvoices, dueLines };
  });
  // A member with only a tillægskontrakt due counts as due too.
  const addOnsByDeal = new Map(await Promise.all(deals.map(async (d) => [d.id, await signedAddOns(d.id)] as const)));
  const addOnDue = (d: DealWithInvoices) =>
    (addOnsByDeal.get(d.id) ?? []).some((a) =>
      addOnDueLines(a, d, options).lines.some((l) => !a.invoices.some((inv) => inv.quarterIndex === l.quarterIndex && HANDLED_STATUSES.includes(inv.status)))
    );

  const withDue = perDeal.filter((p) => p.dueLines.length > 0 || addOnDue(p.deal));
  if (withDue.length === 0) return { checked: 0, created: 0, failed: 0 };
  if (withDue.length === 1) {
    const { nextDueDate: _nextDueDate, ...rest } = await processDealDueInvoices(withDue[0].deal, options);
    return rest;
  }

  let checked = 0;
  const invoiceRows: DraftEntry[] = [];

  for (const { deal, termInvoices, dueLines } of withDue) {
    for (const line of dueLines) {
      checked++;
      const existing = termInvoices.find((inv) => inv.quarterIndex === line.quarterIndex);
      const invoiceRow = existing
        ? await prisma.invoice.update({
            where: { id: existing.id },
            data: { amount: line.amount, status: "PENDING", failureReason: null },
          })
        : await prisma.invoice.create({
            data: {
              dealId: deal.id,
              termNumber: deal.currentTermNumber,
              quarterIndex: line.quarterIndex,
              amount: line.amount,
              scheduledDate: line.scheduledDate,
              status: "PENDING",
            },
          });
      invoiceRows.push({ deal, invoiceRow });
    }
    const addOns = await addOnEntries(deal, addOnsByDeal.get(deal.id) ?? [], options);
    checked += addOns.entries.length;
    invoiceRows.push(...addOns.entries);
  }

  // The parent (no parentDealId) carries the group's actual contact details
  // - every member shares the same CVR by construction, but only the
  // parent is guaranteed to be the one actually filled in/maintained.
  const leadDeal = withDue.find((p) => !p.deal.parentDealId)?.deal ?? withDue[0].deal;
  const result = await draftRowsAsOneInvoice(leadDeal, invoiceRows);
  return { checked, ...result };
}

/**
 * Creates Dinero invoice drafts for every due line (establishment fee +
 * calendar-aligned recurring periods) across all active, non-churned
 * deals. Safe to call repeatedly (e.g. from a daily cron): lines already
 * successfully drafted (or imported as historical) are skipped, but a
 * previously failed attempt is retried.
 */
export async function runQuarterlyInvoiceGeneration(): Promise<InvoiceRunSummary> {
  if (!(await isDineroConfigured())) {
    return { configured: false, checked: 0, created: 0, failed: 0 };
  }

  const [deals, combinedGroups] = await Promise.all([
    prisma.deal.findMany({
      where: {
        stage: { in: ACTIVE_CUSTOMER_STAGES },
        saleAmount: { not: null },
        bindingMonths: { not: null },
        churnedAt: null,
      },
      include: { invoices: true },
    }),
    findCombinedBillingGroups(),
  ]);
  const dealById = new Map(deals.map((d) => [d.id, d]));

  let checked = 0;
  let created = 0;
  let failed = 0;
  const involvedIds = new Set<string>();

  for (const group of combinedGroups) {
    const groupDeals = group.map((id) => dealById.get(id)).filter((d): d is (typeof deals)[number] => Boolean(d));
    // Fewer than 2 of this group's members are actually billable right now
    // (e.g. one has since churned, or never got saleAmount/bindingMonths
    // filled in) - nothing to combine, so leave them for the normal
    // per-deal loop below instead of marking them "handled" here.
    if (groupDeals.length < 2) continue;
    groupDeals.forEach((d) => involvedIds.add(d.id));

    const result = await processCombinedDueInvoices(groupDeals);
    checked += result.checked;
    created += result.created;
    failed += result.failed;
    if (result.checked > 0) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  for (const deal of deals) {
    if (involvedIds.has(deal.id)) continue;
    const result = await processDealDueInvoices(deal);
    checked += result.checked;
    created += result.created;
    failed += result.failed;

    // Space out bulk runs a little - each due line is already several
    // sequential Dinero calls (contact lookup/create/update, invoice
    // create), and firing that for many deals back-to-back with no gap can
    // still burst past Dinero's rate limit even though dineroFetch retries
    // individual 429s.
    if (result.checked > 0) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  return { configured: true, checked, created, failed };
}

/**
 * Manually drafts invoice lines for a single deal - the "Opret faktura-
 * kladde" button on the deal page, for when an admin doesn't want to wait
 * for the daily cron. Both the establishment fee and the very next
 * recurring period are drafted right away even if their own lead time
 * hasn't started yet (sendEstablishmentNow/sendPeriodsNow) - a seller
 * clicking this button has already decided it's time, regardless of what
 * the automatic schedule would otherwise wait for.
 *
 * If this deal is part of a combined-billing group (Deal.combinedInvoicing
 * + a shared cvrNumber with at least one linked branch), clicking the
 * button on EITHER member drafts one combined invoice for the whole group,
 * not just this one deal.
 */
export async function generateInvoiceForDeal(dealId: string): Promise<InvoiceRunSummary> {
  if (!(await isDineroConfigured())) {
    return { configured: false, checked: 0, created: 0, failed: 0 };
  }

  const combinedGroups = await findCombinedBillingGroups();
  const myGroup = combinedGroups.find((group) => group.includes(dealId));
  if (myGroup) {
    const groupDeals = await prisma.deal.findMany({ where: { id: { in: myGroup } }, include: { invoices: true } });
    const eligible = groupDeals.filter((d) => d.saleAmount && d.bindingMonths && !d.churnedAt);
    if (eligible.length >= 2) {
      const result = await processCombinedDueInvoices(eligible, { sendEstablishmentNow: true, sendPeriodsNow: true });
      return { configured: true, ...result };
    }
  }

  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, include: { invoices: true } });
  const { nextDueDate, ...result } = await processDealDueInvoices(deal, {
    sendEstablishmentNow: true,
    sendPeriodsNow: true,
  });
  return {
    configured: true,
    ...result,
    nextDueDateLabel: result.checked === 0 && nextDueDate ? formatDate(nextDueDate) : undefined,
  };
}

export type InvoicePreviewLine = { label: string; amount: number };

/**
 * What "Opret faktura-kladde" would actually draft and send right now, for
 * the confirmation dialog shown before it commits to anything - computed
 * the same way generateInvoiceForDeal decides what's due, but without
 * creating any Invoice rows or calling Dinero.
 */
export async function previewInvoiceForDeal(dealId: string): Promise<InvoicePreviewLine[]> {
  if (!(await isDineroConfigured())) return [];

  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, include: { invoices: true } });
  const termInvoices = deal.invoices.filter((inv) => inv.termNumber === deal.currentTermNumber && !inv.addOnId);
  const handledQuarterIndexes = new Set(
    termInvoices.filter((inv) => HANDLED_STATUSES.includes(inv.status)).map((inv) => inv.quarterIndex)
  );
  const { lines } = computeDueLines(deal, { sendEstablishmentNow: true, sendPeriodsNow: true }, handledQuarterIndexes);

  const addOnLines = (await signedAddOns(deal.id)).flatMap((addOn) =>
    addOnDueLines(addOn, deal, { sendEstablishmentNow: true, sendPeriodsNow: true })
      .lines.filter((l) => !addOn.invoices.some((inv) => inv.quarterIndex === l.quarterIndex && HANDLED_STATUSES.includes(inv.status)))
      .map((line) => ({ label: `${addOn.soldProduct}: ${line.quarterIndex === 0 ? "Etableringspris" : invoicePeriodLabel(line.scheduledDate)}`, amount: line.amount }))
  );

  return [
    ...lines.map((line) => ({
      label: line.quarterIndex === 0 ? "Etableringspris" : invoicePeriodLabel(line.scheduledDate),
      amount: line.amount,
    })),
    ...addOnLines,
  ];
}

/**
 * Marks deals as inactive once their computed contract end date (from a
 * termination notice) has passed. Runs independently of whether Dinero is
 * configured, since churn is a CRM concern, not a billing-integration one.
 *
 * The customer counts as active through the whole of contractEndDate itself
 * (e.g. a 36-month binding still counts them on day 36) and only drops off
 * starting the day after - so this only churns once "today" is strictly
 * past that calendar day, not merely on-or-after it.
 */
export async function runAutoChurn(): Promise<{ churned: number }> {
  const today = startOfDay(new Date());
  const dueDeals = await prisma.deal.findMany({
    where: { churnedAt: null, contractEndDate: { lt: today } },
    select: { id: true, contractEndDate: true, addOns: { where: { contractStatus: "SIGNED" }, select: { endDate: true, liveAt: true, bindingMonths: true, autoRenew: true } } },
  });

  let churned = 0;
  for (const deal of dueDeals) {
    // A tillægskontrakt with a longer binding keeps the customer (and its billing) going until it ends too - the
    // deal's own billing already stopped at contractEndDate. Stopped when the last of them ends.
    const ends = deal.addOns.map((a) => addOnEnd(a, deal));
    if (ends.some((e) => !e || e >= today)) continue;
    const last = [deal.contractEndDate!, ...(ends as Date[])].reduce((x, y) => (y > x ? y : x));
    await prisma.deal.update({ where: { id: deal.id }, data: { churnedAt: last } });
    churned++;
  }

  return { churned };
}

/**
 * Marks a deal's establishment invoice as handled by hand outside Dinero-kladden
 * (e.g. the seller sent it directly themselves) - creates the tracking row if none
 * exists yet, or overwrites whatever state an existing one was in. Either way, the
 * automated generator will never touch this line again (see HANDLED_STATUSES).
 */
export async function markEstablishmentSentManually(dealId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  if (!deal.establishmentFee || deal.establishmentFee <= 0) {
    return { ok: false, error: "Denne deal har intet etableringsgebyr." };
  }

  await prisma.invoice.upsert({
    where: { dealId_termNumber_quarterIndex_addOnKey: { dealId, termNumber: deal.currentTermNumber, quarterIndex: 0, addOnKey: "" } },
    create: {
      dealId,
      termNumber: deal.currentTermNumber,
      quarterIndex: 0,
      amount: deal.establishmentFee,
      scheduledDate: new Date(),
      status: "SENT_MANUALLY",
    },
    update: { status: "SENT_MANUALLY", failureReason: null },
  });

  return { ok: true };
}

export type InvoicePeriodOption = {
  quarterIndex: number;
  label: string;
  amount: number;
  scheduledDate: Date;
  status: string | null;
};

/**
 * Every recurring period (quarterIndex 1+) in a deal's current term from the
 * current one through the rolling horizon - not just the ones currently due
 * like computeDueLines returns, but excluding anything that's already fully
 * elapsed (not useful to hand-pick once it's long past). Used by the "marker
 * kvartal sendt manuelt" picker, for when a quarter was invoiced entirely
 * outside the system (e.g. sent directly in Dinero) and just needs to be
 * recorded here so the automated generator doesn't also try to draft it.
 */
export async function listRecurringPeriodsForDeal(dealId: string): Promise<InvoicePeriodOption[]> {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, include: { invoices: true } });
  if (!deal.billingStartDate || !deal.saleAmount || !deal.bindingMonths) return [];

  const now = new Date();
  const contractEnd = addMonths(deal.billingStartDate, deal.bindingMonths);
  const until = deal.contractEndDate ?? maxDate([contractEnd, addMonths(now, ROLLING_HORIZON_MONTHS)]);
  const periods = computeBillingPeriods(deal.billingStartDate, deal.bindingMonths, until);
  const amounts = computePeriodAmounts(totalContractValue(deal), periods, deal.billingStartDate, deal.bindingMonths, deal.renewalAmount);
  const termInvoices = deal.invoices.filter((inv) => inv.termNumber === deal.currentTermNumber && !inv.addOnId);

  return periods
    .map((period, i) => ({
      quarterIndex: period.index,
      label: invoicePeriodLabel(period.startDate),
      amount: amounts[i],
      scheduledDate: period.startDate,
      status: termInvoices.find((inv) => inv.quarterIndex === period.index)?.status ?? null,
      endDate: period.endDate,
    }))
    // Quarters that have already fully elapsed are long past being useful to
    // pick here - only the current one onward is worth choosing manually.
    // Also never offer anything before Q4 2026, regardless of a deal's real
    // billingStartDate - see INVOICING_FLOOR.
    .filter((option) => option.endDate >= now && option.scheduledDate >= INVOICING_FLOOR)
    .map(({ endDate: _endDate, ...option }) => option);
}

/**
 * Marks one specific, chosen recurring period as handled by hand outside
 * Dinero-kladden (e.g. a batch of quarters sent directly in Dinero without
 * going through this system at all) - same idea as
 * markEstablishmentSentManually, but for an admin-picked quarter instead of
 * always quarterIndex 0. Creates the tracking row if none exists yet, or
 * overwrites whatever state an existing one was in; either way the
 * automated generator will never touch this line again.
 */
export async function markPeriodSentManually(
  dealId: string,
  quarterIndex: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (quarterIndex < 1) return { ok: false, error: "Ugyldigt kvartal." };

  const periods = await listRecurringPeriodsForDeal(dealId);
  const period = periods.find((p) => p.quarterIndex === quarterIndex);
  if (!period) return { ok: false, error: "Dette kvartal findes ikke for denne deal." };

  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  await prisma.invoice.upsert({
    where: { dealId_termNumber_quarterIndex_addOnKey: { dealId, termNumber: deal.currentTermNumber, quarterIndex, addOnKey: "" } },
    create: {
      dealId,
      termNumber: deal.currentTermNumber,
      quarterIndex,
      amount: period.amount,
      scheduledDate: period.scheduledDate,
      status: "SENT_MANUALLY",
    },
    update: { status: "SENT_MANUALLY", failureReason: null },
  });

  return { ok: true };
}

/** Looks up whether a drafted invoice has since been paid in Dinero. Only
 * applies to invoices we actually have a real Dinero guid for - see
 * markInvoicePaidManually for invoices without one (e.g. sent outside the
 * system entirely). `rawStatus` is threaded through so it stays visible
 * rather than trusted blindly, since a previous guess at the right Dinero
 * field turned out wrong. */
export async function checkInvoicePayment(
  invoiceId: string
): Promise<
  | { ok: true; paid: boolean; rawStatus: string | null; dealId: string }
  | { ok: false; error: string; dealId: string }
> {
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (!invoice.dineroInvoiceGuid || invoice.dineroInvoiceGuid.startsWith("TEST-")) {
    return { ok: false, error: "Ingen rigtig Dinero-faktura at tjekke for denne linje.", dealId: invoice.dealId };
  }

  try {
    const { paid, paidDate, rawStatus } = await getInvoicePaymentStatus(invoice.dineroInvoiceGuid);
    // Invoices made before the number was read back after booking were
    // stored without their Dinero invoice number - fill it in while here.
    const number = invoice.dineroInvoiceNumber ?? (await getInvoiceTotals(invoice.dineroInvoiceGuid).then((t) => t.number).catch(() => null));
    const newlyPaid = paid && !invoice.paidAt;
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        // Never un-mark a paid invoice here: only set it once Dinero says paid.
        paidAt: paid ? invoice.paidAt ?? (paidDate ? new Date(paidDate) : new Date()) : invoice.paidAt,
        ...(number && !invoice.dineroInvoiceNumber ? { dineroInvoiceNumber: number } : {}),
        // A Betalingsservice collection that failed and was then paid some
        // other way (e.g. bank transfer after a reminder) is settled.
        ...(newlyPaid && invoice.bsPaymentError ? { bsPaymentError: null } : {}),
      },
    });
    if (newlyPaid && invoice.bsPaymentError && (number ?? invoice.dineroInvoiceNumber)) {
      // ...and the "chase the customer" task made for it is done too.
      await prisma.task.updateMany({
        where: {
          dealId: invoice.dealId,
          done: false,
          title: { startsWith: "Ryk ", contains: `Betalingsservice-betaling` },
          AND: { title: { contains: `faktura ${number ?? invoice.dineroInvoiceNumber},` } },
        },
        data: { done: true },
      });
    }
    return { ok: true, paid, rawStatus, dealId: invoice.dealId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Ukendt fejl", dealId: invoice.dealId };
  }
}

/**
 * Directly marks (or unmarks) an invoice as paid, bypassing Dinero entirely -
 * for lines sent manually outside the system (e.g. "Etablering sendt
 * manuelt"), which have no real Dinero guid for "Tjek betaling" to check.
 */
export async function markInvoicePaidManually(
  invoiceId: string,
  paid: boolean
): Promise<{ ok: true; dealId: string } | { ok: false; error: string }> {
  try {
    const invoice = await prisma.invoice.update({
      where: { id: invoiceId },
      data: { paidAt: paid ? new Date() : null },
    });
    return { ok: true, dealId: invoice.dealId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Ukendt fejl" };
  }
}

/**
 * Daily sweep (part of the same cron as invoice generation): checks every
 * drafted-or-manually-sent invoice that isn't marked paid yet against
 * Dinero, and records it as paid here the moment Dinero shows it as such.
 * Best-effort per invoice - one failing lookup (e.g. a transient Dinero
 * error) doesn't stop the rest of the sweep.
 */
export async function checkAllPendingPayments(): Promise<{ checked: number; paid: number }> {
  if (!(await isDineroConfigured())) return { checked: 0, paid: 0 };

  const invoices = await prisma.invoice.findMany({
    where: { paidAt: null, creditedFull: false, dineroInvoiceGuid: { not: null }, status: { in: ["DRAFT_CREATED", "SENT_MANUALLY"] } },
    select: { id: true },
  });

  let checked = 0;
  let paid = 0;
  for (const invoice of invoices) {
    const result = await checkInvoicePayment(invoice.id);
    if (!result.ok) continue;
    checked++;
    if (result.paid) paid++;
  }

  return { checked, paid };
}
