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
  ["next", "Næste måned (det gør vi nu)"],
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

/* ---------------- The launch watch (lib/sites/launch-watch.ts) ---------------- */

/** How long the watch runs after the domain is moved. */
export const WATCH_DAYS = 30;
/** When the before-and-after report is written: the 28 days after the move plus Google's few days behind. */
export const LAUNCH_REPORT_DAY = 32;
/** A place below Google's first three pages (we look 30 deep) counts as this. */
export const NOT_FOUND = 31;

export type LaunchNumbers = {
  kind: "lancering";
  /** The day the domain was moved to the new site. */
  launchDay: string;
  before: { from: string; to: string };
  after: { from: string; to: string };
  google: { clicks: number; prevClicks: number; impressions: number; prevImpressions: number; top10: number; prevTop10: number; through: string | null } | null;
  /** The new site's own numbers after the move (the old site wasn't counted by us). */
  site: { visitsCounted: boolean; visits: number; views: number; actions: number; calls: number; leads: number };
  /** Each word's usual place the week before the move, and the newest. null = not in the first 30. */
  ranks: { query: string; before: number | null; after: number | null; volume: number | null }[];
  redirects: number;
  /** Addresses visitors asked for that the new site doesn't have, since the move. */
  missing: { hits: number; addresses: number; open: number; top: { path: string; count: number }[] };
};

export const isLaunch = (n: unknown): n is LaunchNumbers => Boolean(n && typeof n === "object" && (n as { kind?: string }).kind === "lancering");

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Has a word fallen more than it normally moves? The reference is its places the two weeks before the move (or, without
 * those, its places from 16 to 3 days ago), and "normal" is how much those places varied (at least 3 places). A fall
 * counts only when the two newest measurements are both below the reference by more than that - one bad day is noise.
 */
export function rankDrop(hist: { day: string; position: number | null }[], launchDay: string | null, today: string): { base: number; now: number; limit: number } | null {
  const p = (x: { position: number | null }) => x.position ?? NOT_FOUND;
  const sorted = [...hist].sort((a, b) => a.day.localeCompare(b.day));
  const before = launchDay ? sorted.filter((h) => h.day < launchDay && h.day >= addDay(launchDay, -14)) : [];
  const ref = before.length >= 2 ? before : sorted.filter((h) => h.day >= addDay(today, -16) && h.day <= addDay(today, -3));
  if (ref.length < 2) return null;
  const base = median(ref.map(p));
  if (base >= NOT_FOUND) return null;
  const spread = ref.reduce((sum, h) => sum + Math.abs(p(h) - base), 0) / ref.length;
  const limit = Math.max(3, Math.round(spread * 3));
  const last = sorted.filter((h) => h.day > (launchDay && before.length >= 2 ? launchDay : addDay(today, -3))).slice(-2);
  if (last.length < 2 || last.some((h) => p(h) <= base + limit)) return null;
  return { base: Math.round(base), now: p(last[1]), limit };
}
