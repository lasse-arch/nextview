import "server-only";
import { prisma } from "@/lib/db";
import { memoryFor } from "./ai-memory";
import { apiKey } from "@/lib/web-brief";
import { storedVolumes } from "@/lib/dataforseo";
import { ringBell } from "@/lib/team-notifications";
import type { SiteContent } from "./content";
import { googleDashboard, siteDashboard } from "./customer-stats";
import { REPORT_RULES, writeReportText } from "./monthly-report";
import { LAUNCH_REPORT_DAY, NOT_FOUND, rankDrop, WATCH_DAYS, type LaunchNumbers } from "./report-shared";
import { strategyOf } from "./strategy";

/*
 * Vagten de første 30 dage efter, at domænet er flyttet til den nye side
 * (the day "Domænet peger på den nye side" was ticked in the launch
 * checklist):
 *
 *  - Placeringerne: measured every day (site-ranks.ts), also before the move
 *    from the moment the starting point is measured. A word that falls more
 *    than it normally moves, two days running, rings the bell.
 *  - 404: an address visitors ask for that the new site doesn't have and
 *    that isn't on the moving list rings the bell once it has been asked for
 *    a few times.
 *  - Before and after: on day 32 nextviewAI writes the report - the 28 days
 *    before the move against the 28 after - as a draft the team reads and
 *    approves (SiteReport kind "lancering"); only then does the customer see it.
 *
 * Runs from the daily rank cron. Remembered in Site.tipsTold, so nothing is
 * told twice in a week.
 */

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDay = (d: string, n: number) => ymd(new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY));
const daysSince = (d: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / DAY);
/** A 404 address is told when it has been asked for this many times. */
const MISSING_HITS = 3;
const TOLD_DAYS = 7;

/** The day the domain was moved to the new site, or null before. */
export const launchDayOf = (strategy: unknown): string | null => strategyOf(strategy).onboarding.launch.dns || null;

type Redirect = { from: string; to: string };
const norm = (p: string) => p.replace(/\/+$/, "") || "/";

async function liveContent(siteId: string, liveVersion: number | null): Promise<SiteContent | null> {
  if (liveVersion == null) return null;
  const v = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: liveVersion } }, select: { content: true } });
  return (v?.content ?? null) as unknown as SiteContent | null;
}

/** The addresses asked for that the site doesn't have since `from`, most asked first, and whether each is on the moving list. */
async function missingSince(siteId: string, from: string, c: SiteContent | null) {
  const rows = await prisma.siteDailyEvent.groupBy({ by: ["key"], where: { siteId, path: "404", kind: "mangler", day: { gte: new Date(`${from}T00:00:00Z`) } }, _sum: { count: true }, orderBy: { _sum: { count: "desc" } }, take: 200 });
  const moved = new Set(((Array.isArray(c?.redirects) ? c.redirects : []) as Redirect[]).map((r) => norm(r.from)));
  return rows.map((r) => ({ path: r.key, count: r._sum.count ?? 0, moved: moved.has(norm(r.key)) }));
}

/** Each word's places day by day since 14 days before the move. */
async function rankDays(siteId: string, since: string): Promise<Map<string, { day: string; position: number | null }[]>> {
  const rows = await prisma.siteRank.findMany({ where: { siteId, day: { gte: new Date(`${since}T00:00:00Z`) } }, orderBy: { day: "asc" }, select: { query: true, day: true, position: true } });
  const out = new Map<string, { day: string; position: number | null }[]>();
  for (const r of rows) (out.get(r.query) ?? out.set(r.query, []).get(r.query)!).push({ day: ymd(r.day), position: r.position });
  return out;
}

/** The usual place the week before the move (the median), null when not found or not measured. */
function placeBefore(hist: { day: string; position: number | null }[], launchDay: string): number | null {
  const xs = hist.filter((h) => h.day < launchDay && h.day >= addDay(launchDay, -7)).map((h) => h.position ?? NOT_FOUND);
  if (!xs.length) return null;
  const a = xs.sort((x, y) => x - y);
  const m = a[Math.floor(a.length / 2)];
  return m >= NOT_FOUND ? null : m;
}

/* ---------------- What Arpo shows in Flytning og lancering ---------------- */

export type LaunchWatchView = {
  launchDay: string | null;
  /** Days since the move (0 = the day itself). */
  day: number | null;
  /** The first day places were measured, null = no starting point yet. */
  measuredFrom: string | null;
  words: { query: string; before: number | null; now: number | null; fell: boolean }[];
};

export async function launchWatchOf(siteId: string): Promise<LaunchWatchView> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
  const launchDay = launchDayOf(site?.strategy);
  const today = ymd(new Date());
  const first = await prisma.siteRank.findFirst({ where: { siteId }, orderBy: { day: "asc" }, select: { day: true } });
  const hist = await rankDays(siteId, addDay(launchDay ?? today, -14));
  const words = [...hist.entries()].map(([query, h]) => {
    const last = h[h.length - 1];
    const drop = rankDrop(h, launchDay, today);
    return { query, before: launchDay ? placeBefore(h, launchDay) : null, now: last ? last.position : null, fell: Boolean(drop) };
  });
  return { launchDay, day: launchDay ? daysSince(launchDay, today) : null, measuredFrom: first ? ymd(first.day) : null, words };
}

/* ---------------- The before-and-after report ---------------- */

export async function launchNumbers(siteId: string): Promise<LaunchNumbers | null> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true, liveVersion: true } });
  const launchDay = launchDayOf(site?.strategy);
  if (!site || !launchDay) return null;
  const c = await liveContent(siteId, site.liveVersion);
  const before = { from: addDay(launchDay, -28), to: addDay(launchDay, -1) };
  const after = { from: addDay(launchDay, 1), to: addDay(launchDay, 28) };
  const [dash, google, hist, missing] = await Promise.all([
    siteDashboard(siteId, c, after, { front: "Forsiden", phone: "Telefon", mail: "E-mail", form: "Formular" }, before),
    googleDashboard(siteId, after, 20_000, before).catch(() => null),
    rankDays(siteId, addDay(launchDay, -14)),
    missingSince(siteId, launchDay, c),
  ]);
  const volumes = await storedVolumes([...hist.keys()]).catch(() => ({}) as Record<string, number | null>);
  return {
    kind: "lancering",
    launchDay,
    before,
    after,
    google: google ? { clicks: google.clicks, prevClicks: google.prevClicks, impressions: google.impressions, prevImpressions: google.prevImpressions, top10: google.top10, prevTop10: google.prevTop10, through: google.through } : null,
    site: { visitsCounted: Boolean(dash.visitsSince && dash.visitsSince <= after.to), visits: dash.visits, views: dash.views, actions: dash.actions, calls: dash.calls, leads: dash.leads },
    ranks: [...hist.entries()].map(([query, h]) => {
      const last = h.filter((x) => x.day > launchDay).pop();
      return { query, before: placeBefore(h, launchDay), after: last ? last.position : null, volume: volumes[query.toLowerCase()] ?? null };
    }),
    redirects: Array.isArray(c?.redirects) ? c.redirects.length : 0,
    missing: {
      hits: missing.reduce((s, m) => s + m.count, 0),
      addresses: missing.length,
      open: missing.filter((m) => !m.moved && m.path !== "andet").length,
      top: missing.filter((m) => !m.moved && m.path !== "andet").slice(0, 5).map(({ path, count }) => ({ path, count })),
    },
  };
}

const pct = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%` : a > 0 ? "ny" : "0");

export function launchText(n: LaunchNumbers, name: string): string {
  const s = n.site;
  const g = n.google;
  return [
    `Firma: ${name}`,
    `Domænet blev flyttet til den nye hjemmeside ${n.launchDay}. Før: ${n.before.from} til ${n.before.to}. Efter: ${n.after.from} til ${n.after.to}.`,
    "",
    g
      ? [
          "GOOGLE (Search Console, Googles egne tal, samme domæne før og efter):",
          `Klik fra Google: ${g.clicks} efter mod ${g.prevClicks} før (${pct(g.clicks, g.prevClicks)})`,
          `Visninger i Google: ${g.impressions} efter mod ${g.prevImpressions} før (${pct(g.impressions, g.prevImpressions)})`,
          `Søgeord i top 10: ${g.top10} efter mod ${g.prevTop10} før`,
          g.through && g.through < n.after.to ? `Google har kun tal til og med ${g.through}.` : "",
        ].join("\n")
      : "GOOGLE: Search Console er ikke koblet på, så der er ingen klik-tal fra Google før og efter.",
    "",
    "PLACERINGER PÅ GOOGLE.DK (den sædvanlige plads ugen før flytningen og den nyeste; tom = ikke i top 30):",
    ...(n.ranks.length ? n.ranks.map((r) => `"${r.query}": før ${r.before ?? "ikke i top 30/ikke målt"}, nu ${r.after ?? "ikke i top 30"}${r.volume != null ? ` (${r.volume} søgninger om måneden)` : ""}`) : ["Placeringerne blev ikke målt før flytningen."]),
    "",
    "DEN NYE HJEMMESIDE EFTER FLYTNINGEN (vores egen tælling uden cookies, den gamle side blev ikke talt af os):",
    s.visitsCounted ? `Besøg: ${s.visits}` : `Sidevisninger: ${s.views}`,
    `Handlinger (opkald, e-mails, formularer, hovedknapper): ${s.actions}`,
    `Tryk på telefon eller e-mail: ${s.calls}`,
    `Henvendelser via formularen: ${s.leads}`,
    "",
    "FLYTNINGEN:",
    `Gamle adresser sendt videre til de nye sider (301-omdirigeringer): ${n.redirects}`,
    `Adresser besøgende bad om, som ikke fandtes på den nye side: ${n.missing.addresses} (i alt ${n.missing.hits} gange). Heraf sendes ${n.missing.addresses - n.missing.open} nu videre, ${n.missing.open} mangler stadig.`,
    ...(n.missing.top.length ? [`De manglende, der bliver spurgt mest efter: ${n.missing.top.map((m) => `${m.path} (${m.count})`).join(", ")}`] : []),
  ]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n");
}

const LAUNCH_SYSTEM = `Du skriver før-og-efter-rapporten til en af Nextview360's kunder en måned efter, at deres nye hjemmeside overtog domænet fra den gamle. Nextview360 har bygget den nye side og flyttet den. Kunden vil vide: gik flytningen godt, og har vi beholdt (eller fået flere af) dem, der finder os på Google?

Fire dele, hver 2 til 5 sætninger:
- happened: Hvordan flytningen gik: Google før og efter (klik, visninger, placeringer). Sig det lige ud, også hvis noget er faldet. Et lille fald de første uger efter en flytning er normalt, mens Google lærer de nye sider at kende; sig det kun hvis tallene viser et lille fald.
- did: Hvad vi gjorde for at flytte placeringerne med: omdirigeringerne fra de gamle adresser, og de manglende adresser vi har sendt videre.
- gave: Hvad det gav: den nye sides tal efter flytningen (handlinger, opkald, henvendelser) og placeringerne. Den gamle side blev ikke talt af os, så sammenlign kun Google-tallene før og efter.
- next: Hvad vi gør nu: de adresser der stadig mangler, søgeord der er faldet, og at siden fra nu af følges i månedsrapporten.

${REPORT_RULES}`;

/** Writes (or writes again) the before-and-after report as a draft. An approved one is left alone. */
export async function writeLaunchReport(siteId: string, byName: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { slug: true, name: true, liveVersion: true, strategy: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const launchDay = launchDayOf(site.strategy);
  if (!launchDay) return { ok: false, error: "Sæt flueben ved \"Domænet peger på den nye side\" først." };
  if (daysSince(launchDay, ymd(new Date())) < 14) return { ok: false, error: "Vent mindst 14 dage efter flytningen, så der er noget at sammenligne." };
  const old = await prisma.siteReport.findUnique({ where: { siteId_month: { siteId, month: launchDay } }, select: { status: true } });
  if (old?.status === "godkendt") return { ok: false, error: "Rapporten er godkendt. Træk godkendelsen tilbage først." };
  const key = await apiKey();
  if (!key) return { ok: false, error: "nextviewAI er ikke sat op (ANTHROPIC_API_KEY)." };
  const numbers = await launchNumbers(siteId);
  if (!numbers) return { ok: false, error: "Ingen tal endnu." };
  const name = (await liveContent(siteId, site.liveVersion))?.business?.name || site.name;
  const written = await writeReportText({ key, system: LAUNCH_SYSTEM, data: (await memoryFor(siteId).then((m) => (m ? `${m}\n\n` : ""))) + launchText(numbers, name), slug: site.slug, byName, kind: "foer-og-efter" });
  if (!written.ok) return written;
  const data = { kind: "lancering", numbers: numbers as object, text: written.text, status: "kladde", writtenByName: byName, editedByName: null, approvedByName: null, approvedAt: null, costUsd: written.cost };
  const row = await prisma.siteReport.upsert({ where: { siteId_month: { siteId, month: launchDay } }, create: { siteId, month: launchDay, ...data }, update: data, select: { id: true } });
  return { ok: true, id: row.id };
}

/* ---------------- The daily round ---------------- */

/** Every site in its first 30 days after the move (and the report on day 32): falls and missing addresses to the bell. */
export async function launchWatchAll(budgetMs = 120_000): Promise<{ sites: number; told: number; reports: number }> {
  const t0 = Date.now();
  const today = ymd(new Date());
  const sites = await prisma.site.findMany({ where: { liveVersion: { not: null } }, select: { id: true, name: true, liveVersion: true, strategy: true, tipsTold: true, reports: { where: { kind: "lancering" }, select: { id: true } } } });
  let n = 0;
  let toldCount = 0;
  let reports = 0;
  for (const s of sites) {
    const launchDay = launchDayOf(s.strategy);
    if (!launchDay) continue;
    const day = daysSince(launchDay, today);
    if (day < 0 || day > LAUNCH_REPORT_DAY + 7) continue;
    n++;
    const told: Record<string, string> = {};
    for (const [k, at] of Object.entries((s.tipsTold ?? {}) as Record<string, string>)) if (Date.now() - Date.parse(at) < 60 * DAY) told[k] = at;
    const fresh = (k: string) => !told[k] || Date.now() - Date.parse(told[k]) > TOLD_DAYS * DAY;
    const href = `/arpo/hjemmesider/${s.id}`;

    if (day <= WATCH_DAYS) {
      const hist = await rankDays(s.id, addDay(launchDay, -14));
      const fell = [...hist.entries()].map(([q, h]) => ({ q, d: rankDrop(h, launchDay, today) })).filter((x) => x.d && fresh(`fald:${x.q}`));
      if (fell.length) {
        const where = (p: number) => (p >= NOT_FOUND ? "ikke i top 30" : `nr. ${p}`);
        await ringBell({ kind: "fejl", title: `${s.name}: placering faldet efter flytningen`, text: fell.map((x) => `"${x.q}" fra ${where(x.d!.base)} til ${where(x.d!.now)}`).join(", ") + `. Dag ${day} af ${WATCH_DAYS}. Se Flytning og lancering.`, href });
        for (const x of fell) told[`fald:${x.q}`] = new Date().toISOString();
        toldCount++;
      }
      const missing = (await missingSince(s.id, launchDay, await liveContent(s.id, s.liveVersion))).filter((m) => !m.moved && m.path !== "andet" && m.count >= MISSING_HITS && !told[`404:${m.path}`]);
      if (missing.length) {
        await ringBell({ kind: "fejl", title: `${s.name}: besøgende rammer adresser, der ikke findes`, text: `${missing.slice(0, 5).map((m) => `${m.path} (${m.count}×)`).join(", ")}${missing.length > 5 ? ` og ${missing.length - 5} mere` : ""}. Send dem videre under Flytning og lancering.`, href });
        for (const m of missing) told[`404:${m.path}`] = new Date().toISOString();
        toldCount++;
      }
      await prisma.site.update({ where: { id: s.id }, data: { tipsTold: told } });
    }

    if (day >= LAUNCH_REPORT_DAY && !s.reports.length && Date.now() - t0 < budgetMs - 160_000) {
      const r = await writeLaunchReport(s.id, "Før og efter (automatisk)");
      if (r.ok) {
        reports++;
        await ringBell({ kind: "tips", title: `${s.name}: før-og-efter-rapporten er klar`, text: "nextviewAI har skrevet rapporten en måned efter flytningen. Læs den og godkend den under Flytning og lancering.", href });
      }
    }
  }
  return { sites: n, told: toldCount, reports };
}
