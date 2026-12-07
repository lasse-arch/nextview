import "server-only";
import { prisma } from "@/lib/db";
import { googleApi } from "@/lib/google-workspace";
import { linksOf, pageLabel, type SiteContent } from "./content";
import type { SeoCheckResult } from "./seo-watch";

/*
 * The numbers behind the customer's dashboard in /kunde, for the period they
 * picked against the period of the same length just before it:
 *
 *  - Hjemmeside: our own cookie-free counts (SiteDailyStat, SiteDailyEvent)
 *    and the forms' messages (SiteLead) - page views, actions, calls and
 *    e-mails, per day and per page, and which buttons are used; and from the
 *    first page view of each visit, where it came from, the kind of device
 *    and the country (lib/sites/arrivals.ts). Totals only, nothing about a
 *    person.
 *  - Google-søgning: Search Console, read live for the period with Arpo's own
 *    read-only service account on the property the SEO watch already found
 *    for this site (lib/sites/search-console.ts). null when the site has no
 *    property we may read, or Google doesn't answer in time.
 *
 * The caller has already checked that the site is on one of the customer's
 * own deals and that their role may see statistics.
 */

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const at = (s: string) => new Date(`${s}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((at(to).getTime() - at(from).getTime()) / DAY) + 1;
const shift = (s: string, n: number) => ymd(new Date(at(s).getTime() + n * DAY));

export type Range = { from: string; to: string };
/** The period of the same length just before. */
export function previousOf(r: Range): Range {
  const n = daysBetween(r.from, r.to);
  return { from: shift(r.from, -n), to: shift(r.from, -1) };
}

export type DashRow = { name: string; value: number; prev: number };
export type SiteDash = {
  range: Range;
  prevRange: Range;
  views: number;
  prevViews: number;
  actions: number;
  prevActions: number;
  calls: number;
  prevCalls: number;
  leads: number;
  prevLeads: number;
  /** Visits (the first page view of each), counted since `visitsSince`. */
  visits: number;
  prevVisits: number;
  /** The first day visits were counted on this site, or null when none yet. */
  visitsSince: string | null;
  /** Per day of the period, with the same day of the period before (by position). */
  daily: { day: string; views: number; prev: number; visits: number; prevVisits: number }[];
  /** Visits by channel, device and country (keys: lib/sites/arrivals.ts, country codes), and the other sites by name. */
  channels: DashRow[];
  devices: DashRow[];
  countries: DashRow[];
  referrers: DashRow[];
  pages: DashRow[];
  /** The buttons, phone numbers and e-mail addresses visitors used. */
  used: DashRow[];
  /** Actions per page. */
  actionPages: DashRow[];
};

/** "tel"/"mail" clicks and the site's main buttons are the actions (the same rule as the editor's results). */
function mainButtons(content: SiteContent | null): Set<string> {
  return new Set<string>(
    [...(content?.header?.cta ? [content.header.cta.label] : []), ...(content?.pages ?? []).flatMap((p) => p.blocks.filter((b) => b.type === "hero" || b.type === "cta").flatMap((b) => linksOf(b).map((l) => l.label)))].map((l) => l.trim())
  );
}

export async function siteDashboard(siteId: string, content: SiteContent | null, range: Range, labels: { front: string; phone: string; mail: string; form: string }, prev?: Range): Promise<SiteDash> {
  // The period before: the same length just before, unless given (the monthly report compares calendar months).
  const prevRange = prev ?? previousOf(range);
  const span = { gte: at(prevRange.from), lte: at(range.to) };
  const [stats, events, leads, prevLeads, arrivals, first] = await Promise.all([
    prisma.siteDailyStat.findMany({ where: { siteId, day: span }, select: { day: true, path: true, views: true } }),
    prisma.siteDailyEvent.findMany({ where: { siteId, day: span, kind: { in: ["klik", "form"] } }, select: { day: true, path: true, kind: true, key: true, count: true } }),
    prisma.siteLead.count({ where: { siteId, createdAt: { gte: at(range.from), lt: new Date(at(range.to).getTime() + DAY) } } }),
    prisma.siteLead.count({ where: { siteId, createdAt: { gte: at(prevRange.from), lt: at(range.from) } } }),
    prisma.siteDailyEvent.findMany({ where: { siteId, day: span, kind: { in: ["kilde", "enhed", "land", "fra"] } }, select: { day: true, kind: true, key: true, count: true } }),
    prisma.siteDailyEvent.findFirst({ where: { siteId, kind: "kilde" }, orderBy: { day: "asc" }, select: { day: true } }),
  ]);
  const main = mainButtons(content);
  const isAction = (kind: string, key: string) => kind === "form" || (kind === "klik" && (key.endsWith(":tel") || key.endsWith(":mail") || main.has(key.slice(key.indexOf(":") + 1))));
  const inNow = (d: Date) => ymd(d) >= range.from;
  const label = (path: string) => {
    const p = content?.pages.find((x) => (x.slug ? `/${x.slug}` : "/") === path);
    // The menu's short name, else the title up to its "| Firma" part.
    return path === "/" ? labels.front : p ? p.nav?.label || pageLabel(p).split(/\s[|–-]\s/)[0] : path;
  };

  const n = daysBetween(range.from, range.to);
  const daily = Array.from({ length: n }, (_, i) => ({ day: shift(range.from, i), views: 0, prev: 0, visits: 0, prevVisits: 0 }));
  const pages = new Map<string, DashRow>();
  const row = (m: Map<string, DashRow>, name: string) => m.get(name) ?? m.set(name, { name, value: 0, prev: 0 }).get(name)!;
  let views = 0;
  let prevViews = 0;
  for (const s of stats) {
    const now = inNow(s.day);
    const i = Math.round((s.day.getTime() - at(now ? range.from : prevRange.from).getTime()) / DAY);
    if (daily[i]) daily[i][now ? "views" : "prev"] += s.views;
    const r = row(pages, label(s.path));
    if (now) {
      views += s.views;
      r.value += s.views;
    } else {
      prevViews += s.views;
      r.prev += s.views;
    }
  }

  const used = new Map<string, DashRow>();
  const actionPages = new Map<string, DashRow>();
  let actions = 0;
  let prevActions = 0;
  let calls = 0;
  let prevCalls = 0;
  for (const e of events) {
    const now = inNow(e.day);
    const what = e.kind === "form" ? labels.form : e.key.endsWith(":tel") ? labels.phone : e.key.endsWith(":mail") ? labels.mail : e.key.slice(e.key.indexOf(":") + 1).trim();
    if (what) row(used, what)[now ? "value" : "prev"] += e.count;
    if (e.kind === "klik" && (e.key.endsWith(":tel") || e.key.endsWith(":mail"))) {
      if (now) calls += e.count;
      else prevCalls += e.count;
    }
    if (!isAction(e.kind, e.key)) continue;
    if (now) actions += e.count;
    else prevActions += e.count;
    row(actionPages, label(e.path))[now ? "value" : "prev"] += e.count;
  }
  const groups = { kilde: new Map<string, DashRow>(), enhed: new Map<string, DashRow>(), land: new Map<string, DashRow>(), fra: new Map<string, DashRow>() };
  let visits = 0;
  let prevVisits = 0;
  for (const e of arrivals) {
    const now = inNow(e.day);
    row(groups[e.kind as keyof typeof groups], e.key)[now ? "value" : "prev"] += e.count;
    if (e.kind !== "kilde") continue;
    const i = Math.round((e.day.getTime() - at(now ? range.from : prevRange.from).getTime()) / DAY);
    if (daily[i]) daily[i][now ? "visits" : "prevVisits"] += e.count;
    if (now) visits += e.count;
    else prevVisits += e.count;
  }
  const top = (m: Map<string, DashRow>, k = 8) => [...m.values()].filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, k);
  return {
    range,
    prevRange,
    views,
    prevViews,
    actions,
    prevActions,
    calls,
    prevCalls,
    leads,
    prevLeads,
    visits,
    prevVisits,
    visitsSince: first ? ymd(first.day) : null,
    daily,
    pages: top(pages),
    used: top(used),
    actionPages: top(actionPages, 6),
    channels: top(groups.kilde),
    devices: top(groups.enhed, 3),
    countries: top(groups.land, 6),
    referrers: top(groups.fra, 6),
  };
}

/* ---------------- Google-søgning ---------------- */

export type GoogleDash = {
  range: Range;
  /** The last day Google had numbers for (Google is a few days behind). */
  through: string | null;
  clicks: number;
  prevClicks: number;
  impressions: number;
  prevImpressions: number;
  top3: number;
  prevTop3: number;
  top10: number;
  prevTop10: number;
  daily: { day: string; clicks: number; impressions: number; prevClicks: number; prevImpressions: number }[];
  queries: { query: string; clicks: number; impressions: number; prevClicks: number; position: number }[];
  /** How many search words the site was shown for, by place. */
  places: { top3: number; top10: number; top20: number; rest: number; total: number };
};

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
type Row = { keys: string[]; clicks: number; impressions: number; position: number };

async function gscRows(property: string, dimension: "date" | "query", r: Range): Promise<Row[]> {
  const res = await googleApi<{ rows?: Row[] }>(SCOPE, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
    startDate: r.from,
    endDate: r.to,
    dimensions: [dimension],
    rowLimit: dimension === "query" ? 1000 : 500,
    dataState: "final",
  });
  if (!res.ok) throw new Error(`Search Console svarede ${res.status}`);
  return res.data?.rows ?? [];
}

/** Search Console for the period; null when the site has no readable property or Google is slow. */
export async function googleDashboard(siteId: string, range: Range, timeoutMs = 6000, prev?: Range): Promise<GoogleDash | null> {
  const last = await prisma.siteSeoCheck.findFirst({ where: { siteId, status: "DONE" }, orderBy: { createdAt: "desc" }, select: { result: true } });
  const gsc = (last?.result as SeoCheckResult | null)?.gsc;
  if (!gsc || gsc.state !== "ok") return null;
  const property = gsc.property;
  const prevRange = prev ?? previousOf(range);
  const work = Promise.all([gscRows(property, "date", { from: prevRange.from, to: range.to }), gscRows(property, "query", range), gscRows(property, "query", prevRange)]);
  const got = await Promise.race([work, new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))]).catch(() => null);
  if (!got) return null;
  const [days, now, before] = got;

  const n = daysBetween(range.from, range.to);
  const daily = Array.from({ length: n }, (_, i) => ({ day: shift(range.from, i), clicks: 0, impressions: 0, prevClicks: 0, prevImpressions: 0 }));
  let clicks = 0;
  let impressions = 0;
  let prevClicks = 0;
  let prevImpressions = 0;
  let through: string | null = null;
  for (const d of days) {
    const day = d.keys[0];
    if (day >= range.from) {
      clicks += d.clicks;
      impressions += d.impressions;
      if (!through || day > through) through = day;
      const x = daily[daysBetween(range.from, day) - 1];
      if (x) Object.assign(x, { clicks: d.clicks, impressions: d.impressions });
    } else {
      prevClicks += d.clicks;
      prevImpressions += d.impressions;
      const x = daily[daysBetween(prevRange.from, day) - 1];
      if (x) Object.assign(x, { prevClicks: d.clicks, prevImpressions: d.impressions });
    }
  }
  // Days Google has no numbers for yet are left out of the curve, not drawn as zero.
  const shown = through ? daily.filter((d) => d.day <= through!) : [];
  const prevBy = new Map(before.map((r) => [r.keys[0], r]));
  const places = { top3: 0, top10: 0, top20: 0, rest: 0, total: now.length };
  for (const r of now) {
    if (r.position <= 3.5) places.top3++;
    else if (r.position <= 10.5) places.top10++;
    else if (r.position <= 20.5) places.top20++;
    else places.rest++;
  }
  const count = (rows: Row[], max: number) => rows.filter((r) => r.position <= max + 0.5).length;
  return {
    range,
    through,
    clicks,
    prevClicks,
    impressions,
    prevImpressions,
    top3: count(now, 3),
    prevTop3: count(before, 3),
    top10: count(now, 10),
    prevTop10: count(before, 10),
    daily: shown,
    queries: now
      .filter((r) => r.clicks > 0 || r.impressions >= 5)
      .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
      .slice(0, 8)
      .map((r) => ({ query: r.keys[0], clicks: r.clicks, impressions: r.impressions, prevClicks: prevBy.get(r.keys[0])?.clicks ?? 0, position: Math.round(r.position * 10) / 10 })),
    places,
  };
}

