import { differenceInCalendarMonths, getQuarter, getYear, endOfMonth } from "date-fns";

const DANISH_MONTHS = [
  "januar",
  "februar",
  "marts",
  "april",
  "maj",
  "juni",
  "juli",
  "august",
  "september",
  "oktober",
  "november",
  "december",
];

const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "a, b og c" - the Danish convention for joining a list in running text. */
function joinDanish(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} og ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} og ${items[items.length - 1]}`;
}

/** "a, b and c" - the English equivalent of joinDanish. */
function joinEnglish(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * "Q4 Kvartal oktober, november og december 2026" for a period starting on
 * the 1st of a quarter, or "Q3 Kvartal 4. juli til 31. juli, august og
 * september 2026" for one starting mid-quarter (e.g. the first, stub period
 * of a contract that begins partway through a quarter). Approximates the
 * period's end as the end of its calendar quarter, since we don't persist
 * the exact end date on the Invoice row - accurate for every period except
 * one cut short by termination or the rolling-horizon cap.
 *
 * `language` only affects the wording (used when this text ends up on an
 * invoice sent to a customer whose contract was in English) - the CRM's own
 * internal displays always call this without a language, defaulting to
 * Danish.
 */
export function invoicePeriodLabel(scheduledDate: Date, language: "da" | "en" = "da"): string {
  const quarter = getQuarter(scheduledDate);
  const year = getYear(scheduledDate);

  if (language === "en") {
    const quarterMonths = ENGLISH_MONTHS.slice((quarter - 1) * 3, quarter * 3);
    const startMonth = ENGLISH_MONTHS[scheduledDate.getMonth()];

    if (scheduledDate.getDate() === 1) {
      return `Q${quarter} Quarter ${joinEnglish(quarterMonths)} ${year}`;
    }

    const lastDayOfStartMonth = endOfMonth(scheduledDate).getDate();
    const remainingMonths = quarterMonths.slice(quarterMonths.indexOf(startMonth) + 1);
    const monthsSuffix = remainingMonths.length > 0 ? `, ${joinEnglish(remainingMonths)}` : "";
    return `Q${quarter} Quarter ${scheduledDate.getDate()} ${startMonth} to ${lastDayOfStartMonth} ${startMonth}${monthsSuffix} ${year}`;
  }

  const quarterMonths = DANISH_MONTHS.slice((quarter - 1) * 3, quarter * 3);
  const startMonth = DANISH_MONTHS[scheduledDate.getMonth()];

  if (scheduledDate.getDate() === 1) {
    return `Q${quarter} Kvartal ${joinDanish(quarterMonths)} ${year}`;
  }

  const lastDayOfStartMonth = endOfMonth(scheduledDate).getDate();
  const remainingMonths = quarterMonths.slice(quarterMonths.indexOf(startMonth) + 1);
  const monthsSuffix = remainingMonths.length > 0 ? `, ${joinDanish(remainingMonths)}` : "";
  return `Q${quarter} Kvartal ${scheduledDate.getDate()}. ${startMonth} til ${lastDayOfStartMonth}. ${startMonth}${monthsSuffix} ${year}`;
}

/** "Q3 Kvartal 2026" - the short form shown as the visible label; the precise
 * date range from invoicePeriodLabel belongs in a hover tooltip instead. The
 * year is included so a customer's invoices across several years of billing
 * can still be told apart at a glance. */
export function invoiceQuarterShortLabel(scheduledDate: Date): string {
  return `Q${getQuarter(scheduledDate)} Kvartal ${getYear(scheduledDate)}`;
}

export const stageOrder = [
  "LEAD",
  "CONTACTED",
  "MEETING_BOOKED",
  "FOLLOW_UP",
  "CONTRACT_SENT",
  "CONTRACT_SIGNED",
  "FILMING_BOOKED",
  "FILMED",
  "REVIEW",
  "LIVE",
  "LOST",
] as const;

export const stageLabels: Record<string, string> = {
  LEAD: "Lead",
  CONTACTED: "Kontaktet",
  MEETING_BOOKED: "Møde booket",
  FOLLOW_UP: "Opfølgning",
  CONTRACT_SENT: "Kontrakt sendt",
  CONTRACT_SIGNED: "Kontrakt underskrevet",
  FILMING_BOOKED: "Booket filmning dag",
  FILMED: "Filmet",
  REVIEW: "Gennemgang inden live",
  LIVE: "Live",
  LOST: "Tabt",
};

export const importTypeLabels: Record<string, string> = {
  MANUAL: "Manuel",
  CSV: "CSV-import",
  GOOGLE_DOCS: "Google Docs",
};

export const noteKindLabels: Record<string, string> = {
  MANUAL: "Note",
  AI_MEETING: "AI-mødenote",
  AI_EMAIL: "AI-mailreferat",
};

export const timeEntryCategoryLabels: Record<string, string> = {
  FILMING: "Filming",
  TOUR_EDITING: "Redigering af tour",
  REFILMING: "Genfilming",
  CORRECTIONS: "Rettelser",
  WEBSITE: "Hjemmeside",
};

export const commissionFrequencyLabels: Record<string, string> = {
  MONTHLY: "Månedligt",
  QUARTERLY: "Kvartalsvist",
  ONE_TIME: "Engangsudbetaling",
  SEMI_MONTHLY: "Halvmånedligt (1.-15. / 16.-ultimo)",
};

export const commissionStatusLabels: Record<string, string> = {
  PENDING: "Afventer",
  DUE: "Forfalden",
  PAID: "Udbetalt",
};

export const contractStatusLabels: Record<string, string> = {
  NONE: "Ingen kontrakt sendt",
  SENT: "Sendt til underskrift",
  VIEWED: "Åbnet af modtager",
  SIGNED: "Underskrevet",
  DECLINED: "Afvist",
  VOIDED: "Annulleret",
};

export const contractEventLabels: Record<string, string> = {
  SENT: "Sendt",
  VIEWED: "Kunden åbnede",
  SIGNED: "Kunden underskrev",
  DECLINED: "Afvist",
  EXPIRED: "Udløbet",
  ARCHIVED: "Annulleret",
  SIGNED_CONTRACT_ARCHIVED: "Underskrevet kontrakt arkiveret",
  SENT_CONTRACT_ARCHIVED: "Sendt kontrakt slettet",
};

export const invoiceStatusLabels: Record<string, string> = {
  PENDING: "Behandles",
  DRAFT_CREATED: "Kladde oprettet",
  FAILED: "Fejlede",
  IMPORTED: "Importeret (historisk)",
  SENT_MANUALLY: "Sendt manuelt",
};

/**
 * Per-invoice status label. DRAFT_CREATED now means "oprettet, bogført og
 * sendt til kunden" in the normal case (createQuarterlyInvoiceDraft books
 * and emails it automatically) - "Kladde oprettet" is misleading there, so
 * it's shown as "Sendt" instead. The one case where it really is still just
 * an unsent draft is when the automatic send failed (failureReason set,
 * shown separately as a warning) - that keeps the original wording.
 */
export function invoiceStatusLabel(inv: { status: string; failureReason?: string | null }): string {
  if (inv.status === "DRAFT_CREATED" && !inv.failureReason) return "Sendt";
  return invoiceStatusLabels[inv.status] ?? inv.status;
}

export function dealName(deal: { companyName: string; displayName?: string | null }): string {
  return deal.displayName || deal.companyName;
}

/** Products where we deliver a link the customer/team should be able to open directly. */
export function needsDeliveryLink(productType: string): boolean {
  const p = productType.trim().toLowerCase();
  return p.includes("matterport") || p.includes("hjemmeside") || p.includes("tour");
}

/** Products where we upload a photo of the physical delivered item, previewable on hover. */
export function needsImage(productType: string): boolean {
  return productType.trim().toLowerCase().includes("visitkort");
}

/** saleAmount is the monthly recurring fee; the contract's total value over its binding period is that times bindingMonths. */
export function totalContractValue(deal: { saleAmount: number | null; bindingMonths: number | null }): number {
  return (deal.saleAmount ?? 0) * (deal.bindingMonths ?? 1);
}

/**
 * How many months of a deal's monthly value it's actually contracted for in
 * total - the "sold" duration, not a snapshot of time elapsed:
 *
 * - Not live yet (signed/filmed, billing hasn't started): the plain binding
 *   period - it's fully sold already, just not delivered/billing yet.
 * - Churned: the exact months from billing start to the churn date -
 *   whatever they actually paid for, uncapped by the binding period (billing
 *   rolls on past binding until terminated).
 * - Notice given but not yet churned: the months up to the already-computed
 *   contractEndDate (see computeContractEndDate in actions/deals.ts), which
 *   already accounts for a renewal if notice came too late to exit at the
 *   current term's end.
 * - Still active, no notice ever given: the contract tacitly renews for
 *   another full binding period every time a term boundary passes without
 *   notice, so this counts every full term reached so far (at least one -
 *   the current one) rather than just the original binding period.
 */
export function contractedMonths(
  deal: {
    bindingMonths: number | null;
    /** Each automatic renewal's length (null: as long as the binding). */
    renewalMonths?: number | null;
    billingStartDate: Date | null;
    liveAt: Date | null;
    churnedAt: Date | null;
    contractEndDate: Date | null;
  },
  now: Date
): number {
  const start = deal.billingStartDate ?? deal.liveAt;
  if (!start) return deal.bindingMonths ?? 0;
  if (deal.churnedAt) {
    return Math.max(0, differenceInCalendarMonths(deal.churnedAt, start));
  }
  if (deal.contractEndDate) {
    return Math.max(0, differenceInCalendarMonths(deal.contractEndDate, start));
  }
  const bindingMonths = deal.bindingMonths ?? 0;
  if (bindingMonths <= 0) return 0;
  const elapsed = Math.max(0, differenceInCalendarMonths(now, start));
  // The binding period, then each renewal started so far (renewalMonths, or as long as the binding).
  const renewal = deal.renewalMonths && deal.renewalMonths > 0 ? deal.renewalMonths : bindingMonths;
  if (elapsed < bindingMonths) return bindingMonths;
  return bindingMonths + (Math.floor((elapsed - bindingMonths) / renewal) + 1) * renewal;
}

/** Total contracted value: contractedMonths (see above) at the monthly price - the binding's price for the binding
 * period, and the renewal price (renewalAmount) for the months after it, when the contract has one of its own. */
export function contractedContractValue(
  deal: {
    saleAmount: number | null;
    renewalAmount?: number | null;
    bindingMonths: number | null;
    renewalMonths?: number | null;
    billingStartDate: Date | null;
    liveAt: Date | null;
    churnedAt: Date | null;
    contractEndDate: Date | null;
  },
  now: Date
): number {
  const months = contractedMonths(deal, now);
  if (deal.renewalAmount == null) return (deal.saleAmount ?? 0) * months;
  const binding = Math.min(months, deal.bindingMonths ?? months);
  return (deal.saleAmount ?? 0) * binding + deal.renewalAmount * (months - binding);
}

export function formatDKK(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "–";
  return new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK", maximumFractionDigits: 0 }).format(
    amount
  );
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "–";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("da-DK", { dateStyle: "medium" }).format(d);
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "–";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** Minutes always being a multiple of 15 (see TimeEntry) means this is never
 * a messier fraction than quarter-hours - "1 t 45 min" rather than "105 min". */
export function formatMinutesAsHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} t`;
  return `${hours} t ${rest} min`;
}

/**
 * A tel: link for a phone number - clicking it on a computer hands the call
 * to the person's own phone (iPhone via "Opkald på andre enheder" on a Mac,
 * Phone Link on Windows), so it goes out from their own number. A plain
 * 8-digit Danish number gets +45 so it also dials correctly from abroad.
 */
export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  const normalized = /^\d{8}$/.test(digits) ? `+45${digits}` : digits.replace(/^00/, "+");
  return `tel:${normalized}`;
}

/** A team member's name - "Lasse Larsen (deaktiveret)" once their access is closed, so old deals show who it was. */
export function personName(u: { name: string; lastName?: string | null; disabledAt?: Date | string | null } | null | undefined): string {
  if (!u) return "";
  const full = u.disabledAt && u.lastName ? `${u.name} ${u.lastName}` : u.name;
  return u.disabledAt ? `${full} (deaktiveret)` : full;
}
