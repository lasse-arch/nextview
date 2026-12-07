import { textsOf, type SiteContent, type SitePage } from "./content";

/*
 * The change log of a live site (SiteChange): every publication is compared
 * with the version that was out before it, page by page, and each changed
 * page gets a row - from the SEO agent's cards or by hand. A page then rests:
 * the agent proposes nothing new for it (unless something is broken) until
 * it has had time to show what the change gave. How long follows the page's
 * own traffic in Google - a busy page can be judged after three weeks, a
 * quiet one needs eight. After the rest, the watch puts the page's numbers
 * before the change against the same number of days after it: Google's own
 * (Search Console), with the whole site as the yardstick so a season or an
 * update at Google doesn't count as the change's effect - or, where Search
 * Console isn't open to Arpo, the places in web search and the AI answers
 * from the SEO watch. The verdicts of every customer's changes together say
 * which kinds of change work. Pure code (editor and server).
 */

export type ChangeKind = "titel" | "overskrift" | "ny-side" | "faq" | "tekst" | "blokke" | "skjult";
export const CHANGE_KINDS: Record<ChangeKind, string> = {
  titel: "Titel og beskrivelse i Google",
  overskrift: "Overskrift",
  "ny-side": "Ny side",
  faq: "Spørgsmål og svar",
  tekst: "Tekst",
  blokke: "Blokke tilføjet, fjernet eller flyttet",
  skjult: "Vist eller skjult for Google",
};

export type PageChange = { slug: string; kinds: ChangeKind[]; what: string };

export type GscNums = { clicks: number; impressions: number; position: number };
export type GscWindow = { from: string; to: string; page: GscNums; site: { clicks: number; impressions: number } };
/** The SEO watch's own numbers for one page: the search words it is found on, AI answers that use it, the analysis's findings on it. */
export type WebNums = { at: string; ranks: { query: string; position: number | null }[]; aiCited: number; aiAsked: number; issues: number };
export type ChangeEffect = {
  gsc: { before: GscWindow; after: GscWindow; clicksPct: number | null } | null;
  web: { before: WebNums | null; after: WebNums } | null;
};
export type Verdict = "bedre" | "vaerre" | "uaendret" | "for-lidt-data";
export const VERDICTS: Record<Verdict, string> = { bedre: "Bedre", vaerre: "Værre", uaendret: "Uændret", "for-lidt-data": "For lidt data" };

export type SiteChangeView = {
  id: string;
  slug: string;
  kinds: ChangeKind[];
  what: string;
  version: number;
  cards: { id: string; title: string }[];
  by: string | null;
  publishedAt: string;
  judgeAt: string;
  verdict: Verdict | null;
  verdictBy: "gsc" | "web" | null;
  verdictAt: string | null;
  effect: ChangeEffect | null;
  note: string | null;
};
/** A page's rest: until when the agent leaves it alone, and why that long. */
export type PageRest = { slug: string; until: string | null; days: number; impressions: number | null; since: string | null };
/** One kind of change across every customer's measured changes. */
export type LearningRow = { kind: ChangeKind; better: number; same: number; worse: number; sites: number; medianClicksPct: number | null };

const DAY = 86_400_000;
/** Google's numbers are about three days behind. */
export const GSC_LAG_DAYS = 3;
/** The longest window before and after a change. */
export const MAX_WINDOW_DAYS = 90;
/** A change that still has too little to judge after this many days gets "for lidt data". */
export const GIVE_UP_DAYS = 120;
/** Fewer impressions than this in a window, and the numbers are chance. */
export const MIN_IMPRESSIONS = 50;

/** How long a page rests after a change, from its impressions in Google over 28 days (null = no Search Console). */
export function restDays(impressions28: number | null): number {
  if (impressions28 == null) return 42;
  if (impressions28 >= 1000) return 21;
  if (impressions28 >= 200) return 28;
  if (impressions28 >= 50) return 42;
  return 56;
}

export const restReason = (r: { days: number; impressions: number | null }) =>
  r.impressions == null ? `${r.days} dage, fordi Googles tal mangler` : `${r.days} dage ud fra ${r.impressions} visninger i Google på 28 dage`;

/** A page's address path ("/" for the front page) - how pages are matched in Google's and the watch's numbers. */
export const pathOf = (slug: string) => `/${slug.replace(/^\/+|\/+$/g, "")}`;
export const samePath = (url: string, slug: string) => {
  try {
    const p = new URL(url, "https://x").pathname.replace(/\/+$/, "") || "/";
    return p === pathOf(slug);
  } catch {
    return false;
  }
};

const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const firstTitle = (p: SitePage) => {
  const b = p.blocks.find((x) => typeof x.title === "string" && x.title.trim());
  return (b?.title as string | undefined) ?? "";
};
const faqOf = (p: SitePage) => JSON.stringify(p.blocks.filter((b) => b.type === "faq"));
const textOf = (p: SitePage) => p.blocks.filter((b) => b.type !== "faq").flatMap((b) => textsOf(b)).join("\n");
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** What changed on each page from the version that was out to the one going out. Pages taken off aren't measured (they have nothing after). */
export function diffContent(before: SiteContent, after: SiteContent): PageChange[] {
  const old = new Map(before.pages.map((p) => [p.slug, p]));
  const out: PageChange[] = [];
  for (const p of after.pages) {
    const o = old.get(p.slug);
    if (!o) {
      out.push({ slug: p.slug, kinds: ["ny-side"], what: `Ny side "${short(p.title)}" med ${p.blocks.length} blokke.` });
      continue;
    }
    const kinds: ChangeKind[] = [];
    const what: string[] = [];
    if (o.title !== p.title || o.description !== p.description) {
      kinds.push("titel");
      what.push(o.title !== p.title ? `Titel "${short(o.title, 50)}" blev til "${short(p.title, 50)}".` : "Ny beskrivelse i Google.");
    }
    if (Boolean(o.noindex) !== Boolean(p.noindex)) {
      kinds.push("skjult");
      what.push(p.noindex ? "Skjult for Google." : "Vist for Google igen.");
    }
    if (firstTitle(o) !== firstTitle(p)) {
      kinds.push("overskrift");
      what.push(`Overskrift: "${short(firstTitle(p), 60)}".`);
    }
    if (faqOf(o) !== faqOf(p)) {
      const n = (x: SitePage) => x.blocks.filter((b) => b.type === "faq").reduce((a, b) => a + (Array.isArray(b.items) ? b.items.length : 0), 0);
      kinds.push("faq");
      what.push(`Spørgsmål og svar: ${n(o)} blev til ${n(p)}.`);
    }
    const ot = o.blocks.map((b) => b.type).join(",");
    const pt = p.blocks.map((b) => b.type).join(",");
    if (ot !== pt) {
      kinds.push("blokke");
      const added = p.blocks.length - o.blocks.length;
      what.push(added > 0 ? `${added} blok${added > 1 ? "ke" : ""} tilføjet.` : added < 0 ? `${-added} blok${added < -1 ? "ke" : ""} fjernet.` : "Blokkene flyttet.");
    }
    const a = textOf(o);
    const b = textOf(p);
    if (a !== b) {
      kinds.push("tekst");
      const d = words(b) - words(a);
      what.push(d ? `Teksten ${d > 0 ? `${d} ord længere` : `${-d} ord kortere`}.` : "Teksten rettet.");
    }
    if (kinds.length) out.push({ slug: p.slug, kinds, what: what.join(" ").slice(0, 400) });
  }
  return out;
}

const pct = (a: number, b: number) => Math.round(((a + 1) / (b + 1) - 1) * 100);

/**
 * The verdict from Google's own numbers: the page's clicks after against before, measured against the whole site's
 * (so a season or a Google update isn't the change's effect), and the average place. Null = too few impressions yet.
 */
export function gscVerdict(before: GscWindow, after: GscWindow, isNew: boolean): { verdict: Verdict | null; clicksPct: number | null; note: string } {
  const a = after.page;
  const b = before.page;
  if (isNew) {
    if (a.impressions < MIN_IMPRESSIONS && a.clicks < 3) return { verdict: null, clicksPct: null, note: `Den nye side har ${a.impressions} visninger og ${a.clicks} klik indtil videre.` };
    return { verdict: a.clicks > 0 || a.impressions >= MIN_IMPRESSIONS * 2 ? "bedre" : "uaendret", clicksPct: null, note: `Den nye side fik ${a.clicks} klik og ${a.impressions} visninger i Google på ${days(after)} dage (placering ${a.position}).` };
  }
  if (a.impressions < MIN_IMPRESSIONS || b.impressions < MIN_IMPRESSIONS) return { verdict: null, clicksPct: null, note: `For få visninger endnu (${b.impressions} før og ${a.impressions} efter).` };
  const site = (after.site.clicks + 1) / (before.site.clicks + 1);
  const clicks = (a.clicks + 1) / (b.clicks + 1) / site;
  const clicksPct = Math.round((clicks - 1) * 100);
  const placeGain = Math.round((b.position - a.position) * 10) / 10;
  const verdict: Verdict = clicks >= 1.2 || (placeGain >= 1 && clicks >= 0.9) ? "bedre" : clicks <= 0.8 || (placeGain <= -1 && clicks <= 1.1) ? "vaerre" : "uaendret";
  const sitePct = pct(after.site.clicks, before.site.clicks);
  return {
    verdict,
    clicksPct,
    note: `Klik ${b.clicks} blev til ${a.clicks}, visninger ${b.impressions} til ${a.impressions}, placering ${b.position} til ${a.position} (${days(after)} dage før og efter). Hele siden ${sitePct >= 0 ? "+" : ""}${sitePct}% klik i samme tid, så ændringen gav ${clicksPct >= 0 ? "+" : ""}${clicksPct}% ud over det.`,
  };
}

function days(w: { from: string; to: string }) {
  return Math.round((Date.parse(w.to) - Date.parse(w.from)) / DAY) + 1;
}

/** The verdict from the watch's own numbers (web search and AI answers), when Google's aren't there. Null = nothing to compare. */
export function webVerdict(before: WebNums | null, after: WebNums): { verdict: Verdict | null; note: string } {
  if (!before) return { verdict: null, note: "Ingen måling fra før ændringen." };
  const place = (p: number | null) => p ?? 11;
  const both = after.ranks.map((r) => ({ q: r.query, a: r.position, b: before.ranks.find((x) => x.query.toLowerCase() === r.query.toLowerCase())?.position ?? null })).filter((x) => x.a != null || x.b != null);
  const gain = both.length ? both.reduce((s, x) => s + (place(x.b) - place(x.a)), 0) / both.length : 0;
  const ai = after.aiCited - before.aiCited;
  if (!both.length && !before.aiCited && !after.aiCited) return { verdict: null, note: "Siden ses endnu ikke i websøgning eller AI-svar for de målte ord og spørgsmål." };
  const verdict: Verdict = gain >= 1 || ai > 0 ? (gain <= -1 ? "uaendret" : "bedre") : gain <= -1 || ai < 0 ? "vaerre" : "uaendret";
  const ranks = both.slice(0, 4).map((x) => `"${x.q}" ${x.b ?? "-"} til ${x.a ?? "-"}`);
  return {
    verdict,
    note: [ranks.length ? `Websøgning: ${ranks.join(", ")}.` : "", `AI-svar med siden som kilde: ${before.aiCited} af ${before.aiAsked} før, ${after.aiCited} af ${after.aiAsked} nu.`, before.issues !== after.issues ? `Fund fra analysen på siden: ${before.issues} før, ${after.issues} nu.` : ""].filter(Boolean).join(" "),
  };
}

/** The window before and after a change for Google's numbers: as long as there is data after it, 14 to 90 days. */
export function windowsOf(publishedAt: Date, now = new Date()): { before: { from: Date; to: Date }; after: { from: Date; to: Date }; days: number } | null {
  const last = now.getTime() - GSC_LAG_DAYS * DAY;
  const n = Math.min(MAX_WINDOW_DAYS, Math.floor((last - publishedAt.getTime()) / DAY));
  if (n < 14) return null;
  const p = publishedAt.getTime();
  return { before: { from: new Date(p - n * DAY), to: new Date(p - DAY) }, after: { from: new Date(p + DAY), to: new Date(p + n * DAY) }, days: n };
}

export const customers = (n: number) => `${n} kunde${n === 1 ? "" : "r"}`;

/** The median of a list (null when empty). */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}
