import type { DashRow } from "./customer-stats";

/*
 * The monthly report's shape and helpers, shared by the writer
 * (monthly-report.ts), Arpo's report tab and the customer's page.
 */

export type ReportText = { happened: string; did: string; gave: string; next: string };
export const REPORT_PARTS: [keyof ReportText, string][] = [
  ["happened", "Hvad skete der"],
  ["did", "Hvad gjorde vi"],
  ["gave", "Hvad gav det"],
  ["next", "Næste måned"],
];
export const MAX_PART = 1500;

export type ReportNumbers = {
  month: string;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  site: {
    /** False while the site's script doesn't count visits yet (published before it did) - show page views instead. */
    visitsCounted: boolean;
    visits: number;
    prevVisits: number;
    /** The first day visits were counted, when it is inside or after the month before (the comparison is then not whole). */
    visitsSince: string | null;
    views: number;
    prevViews: number;
    actions: number;
    prevActions: number;
    calls: number;
    prevCalls: number;
    leads: number;
    prevLeads: number;
    channels: DashRow[];
    devices: DashRow[];
    pages: DashRow[];
  };
  google: { clicks: number; prevClicks: number; impressions: number; prevImpressions: number; top10: number; prevTop10: number; through: string | null; queries: { query: string; clicks: number; position: number }[] } | null;
  /** Each tracked word's place on google.dk on the month's last measured day and the month before's. */
  ranks: { query: string; position: number | null; prev: number | null; volume: number | null }[];
  /** Pages changed and published in the month, with the measured verdict when there is one. */
  changes: { day: string; what: string; verdict: string | null }[];
  /** The SEO agent's suggestions carried out in the month. */
  done: { title: string; outcome: string | null }[];
  /** The open suggestions, most important first - what next month's work is. */
  open: { title: string; priority: number }[];
};

const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** The calendar month's first and last day. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  return { from: `${month}-01`, to: ymd(new Date(Date.UTC(y, m, 0))) };
}

/** The month before `month` ("2027-01" -> "2026-12"). */
export function monthBefore(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** The last month that is over (in Danish time). */
export function lastWholeMonth(now = new Date()): string {
  const dk = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(now).slice(0, 7);
  return monthBefore(dk);
}

export const monthName = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("da-DK", { month: "long", year: "numeric", timeZone: "UTC" });
};

/** The text as stored, with every part present. */
export function textOf(v: unknown): ReportText {
  const o = (v ?? {}) as Partial<Record<keyof ReportText, unknown>>;
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  return { happened: s(o.happened), did: s(o.did), gave: s(o.gave), next: s(o.next) };
}


/** The first number card: visits, or page views while the site doesn't count visits yet. */
export const firstFigure = (n: ReportNumbers): { visits: boolean; v: number; prev: number } =>
  n.site.visitsCounted === false ? { visits: false, v: n.site.views, prev: n.site.prevViews } : { visits: true, v: n.site.visits, prev: n.site.prevVisits };
