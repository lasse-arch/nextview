import "server-only";
import { prisma } from "@/lib/db";
import type { SiteContent } from "./content";
import { gscTotals } from "./search-console";
import type { GscReport, SeoCheckResult, SeoFix, SeoBrief } from "./seo-watch";
import {
  diffContent,
  GIVE_UP_DAYS,
  GSC_LAG_DAYS,
  gscVerdict,
  median,
  restDays,
  samePath,
  pathOf,
  VERDICTS,
  webVerdict,
  windowsOf,
  type ChangeEffect,
  type ChangeKind,
  type GscWindow,
  type LearningRow,
  type PageRest,
  type SiteChangeView,
  type Verdict,
  type WebNums,
} from "./seo-changes";

/*
 * The server side of the change log (lib/sites/seo-changes.ts): writing the
 * changes when a version is published, judging them in the SEO watch once
 * their page has rested, the pages' rest for the agent and the editor, and
 * what every customer's measured changes say together.
 */

const DAY = 86_400_000;

/** A page's impressions in Google over the last 28 days, from the newest watch (null = no Search Console). */
async function impressionsBySlug(siteId: string): Promise<Map<string, number> | null> {
  const row = await prisma.siteSeoCheck.findFirst({ where: { siteId, status: "DONE" }, orderBy: { createdAt: "desc" }, select: { result: true } });
  const gsc = (row?.result as SeoCheckResult | null)?.gsc;
  if (gsc?.state !== "ok") return null;
  const m = new Map<string, number>();
  for (const p of gsc.pages) {
    try {
      const path = new URL(p.url).pathname.replace(/\/+$/, "") || "/";
      m.set(path, (m.get(path) ?? 0) + p.impressions);
    } catch {
      /* not an address */
    }
  }
  return m;
}

const impressionsOf = (m: Map<string, number> | null, slug: string) => (m ? (m.get(pathOf(slug)) ?? 0) : null);

/**
 * After a version went out: what changed on each page against the version that was out before, as SiteChange rows
 * (none at the first publication - that is the launch). Cards put in the draft for a changed page are done now.
 * Never throws - publishing has already happened.
 */
export async function logPublishedChanges(o: { siteId: string; before: SiteContent | null; after: SiteContent; version: number; byName: string | null }): Promise<number> {
  try {
    if (!o.before) return 0;
    const diffs = diffContent(o.before, o.after);
    if (!diffs.length) return 0;
    const now = new Date();
    const impr = await impressionsBySlug(o.siteId);
    const put = await prisma.siteSeoCard.findMany({ where: { siteId: o.siteId, status: "lagt-ind" }, select: { id: true, slug: true, fix: true, brief: true } });
    const pageOfCard = (k: (typeof put)[number]) => [k.slug, (k.fix as SeoFix | null)?.slug, (k.brief as SeoBrief | null)?.slug].filter((x): x is string => x != null);
    const done = new Set<string>();
    for (const d of diffs) {
      const cards = put.filter((k) => pageOfCard(k).includes(d.slug)).map((k) => k.id);
      cards.forEach((id) => done.add(id));
      const rest = restDays(impressionsOf(impr, d.slug));
      await prisma.siteChange.create({
        data: { siteId: o.siteId, slug: d.slug, kinds: d.kinds, what: d.what, version: o.version, cardIds: cards, publishedAt: now, judgeAt: new Date(now.getTime() + (rest + GSC_LAG_DAYS) * DAY), createdByName: o.byName },
      });
    }
    if (done.size) await prisma.siteSeoCard.updateMany({ where: { siteId: o.siteId, id: { in: [...done] }, status: "lagt-ind" }, data: { status: "udfoert", doneAt: now, doneByName: o.byName } });
    return diffs.length;
  } catch (err) {
    console.error("[site-changes]", err instanceof Error ? err.message : err);
    return 0;
  }
}

/** The watch's numbers for one page: the search words found on it in either watch, the AI answers that used it, the findings on it. */
function webPair(before: SeoCheckResult | null, beforeAt: Date | null, after: Pick<SeoCheckResult, "ranks" | "ai" | "issues">, slug: string): { before: WebNums | null; after: WebNums } {
  const onPage = (r: Pick<SeoCheckResult, "ranks">) => r.ranks.filter((x) => x.page && samePath(x.page, slug)).map((x) => x.query.toLowerCase());
  const queries = [...new Set([...onPage(after), ...(before ? onPage(before) : [])])];
  const nums = (r: Pick<SeoCheckResult, "ranks" | "ai" | "issues">, at: string): WebNums => ({
    at,
    ranks: queries.map((q) => ({ query: r.ranks.find((x) => x.query.toLowerCase() === q)?.query ?? q, position: r.ranks.find((x) => x.query.toLowerCase() === q)?.position ?? null })),
    aiCited: r.ai.filter((a) => (a.pages ?? []).some((p) => samePath(p, slug))).length,
    aiAsked: r.ai.length,
    issues: r.issues.filter((i) => (i.paths ?? []).some((p) => samePath(p, slug))).length,
  });
  return { before: before && beforeAt ? nums(before, beforeAt.toISOString()) : null, after: nums(after, new Date().toISOString()) };
}

/**
 * In the SEO watch: every change whose page has rested long enough gets its numbers before and after - Google's when
 * Search Console is open to Arpo, the watch's own (web search, AI answers) as well - and a verdict when there is
 * enough to say. Too little after 120 days is "for lidt data". At most 12 changes a watch (each is 4 calls to Google).
 */
export async function judgeChanges(o: { siteId: string; host: string; gsc: GscReport; now: Pick<SeoCheckResult, "ranks" | "ai" | "issues"> }): Promise<{ judged: number; waiting: number }> {
  const due = await prisma.siteChange.findMany({ where: { siteId: o.siteId, verdict: null, judgeAt: { lte: new Date() } }, orderBy: { publishedAt: "asc" }, take: 12 });
  if (!due.length) return { judged: 0, waiting: 0 };
  const checks = await prisma.siteSeoCheck.findMany({ where: { siteId: o.siteId, status: "DONE" }, orderBy: { createdAt: "desc" }, take: 40, select: { createdAt: true, result: true } });
  const siteCache = new Map<string, Promise<{ clicks: number; impressions: number }>>();
  const siteTotals = (property: string, from: Date, to: Date) => {
    const key = `${from.toISOString()}|${to.toISOString()}`;
    if (!siteCache.has(key)) siteCache.set(key, gscTotals(property, from, to).then((t) => ({ clicks: t.clicks, impressions: t.impressions })));
    return siteCache.get(key)!;
  };
  let judged = 0;
  let waiting = 0;
  for (const ch of due) {
    const isNew = ch.kinds.includes("ny-side");
    let gsc: ChangeEffect["gsc"] = null;
    let gv: { verdict: Verdict | null; note: string } | null = null;
    const win = windowsOf(ch.publishedAt);
    if (o.gsc.state === "ok" && win) {
      try {
        const page = { host: o.host, slug: ch.slug };
        const [pb, pa, sb, sa] = await Promise.all([
          gscTotals(o.gsc.property, win.before.from, win.before.to, page),
          gscTotals(o.gsc.property, win.after.from, win.after.to, page),
          siteTotals(o.gsc.property, win.before.from, win.before.to),
          siteTotals(o.gsc.property, win.after.from, win.after.to),
        ]);
        const d = (x: Date) => x.toISOString().slice(0, 10);
        const before: GscWindow = { from: d(win.before.from), to: d(win.before.to), page: pb, site: sb };
        const after: GscWindow = { from: d(win.after.from), to: d(win.after.to), page: pa, site: sa };
        const v = gscVerdict(before, after, isNew);
        gsc = { before, after, clicksPct: v.clicksPct };
        gv = v;
      } catch {
        /* Google didn't answer this time - the watch's numbers are still used */
      }
    }
    const prev = checks.find((c) => c.createdAt <= ch.publishedAt) ?? null;
    const web = webPair((prev?.result ?? null) as SeoCheckResult | null, prev?.createdAt ?? null, o.now, ch.slug);
    const wv = isNew ? { verdict: web.after.ranks.some((r) => r.position != null) || web.after.aiCited > 0 ? ("bedre" as Verdict) : null, note: `Den nye side ses i websøgning for ${web.after.ranks.filter((r) => r.position != null).length} af de målte ord og bruges i ${web.after.aiCited} AI-svar.` } : webVerdict(web.before, web.after);
    const effect: ChangeEffect = { gsc, web };
    let verdict: Verdict | null = gv?.verdict ?? wv.verdict;
    let by: "gsc" | "web" | null = gv?.verdict ? "gsc" : wv.verdict ? "web" : null;
    let note = [gv?.note, wv.note].filter(Boolean).join(" ");
    if (!verdict && Date.now() - ch.publishedAt.getTime() > GIVE_UP_DAYS * DAY) {
      verdict = "for-lidt-data";
      by = gsc ? "gsc" : "web";
      note = `Efter ${GIVE_UP_DAYS} dage er der stadig for lidt at måle på. ${note}`;
    }
    await prisma.siteChange.update({ where: { id: ch.id }, data: { effect: JSON.parse(JSON.stringify(effect)), note: note.slice(0, 600), ...(verdict ? { verdict, verdictBy: by, verdictAt: new Date() } : {}) } });
    if (verdict && ch.cardIds.length) await prisma.siteSeoCard.updateMany({ where: { siteId: o.siteId, id: { in: ch.cardIds } }, data: { outcome: `${VERDICTS[verdict]}: ${note}`.slice(0, 600) } });
    if (verdict) judged++;
    else waiting++;
  }
  return { judged, waiting };
}

/** Each page's rest: from its last change (or the launch), as long as its traffic says. */
export async function restOf(siteId: string, pages: { slug: string }[]): Promise<PageRest[]> {
  const [last, first, impr] = await Promise.all([
    prisma.siteChange.findMany({ where: { siteId }, orderBy: { publishedAt: "desc" }, take: 300, select: { slug: true, publishedAt: true, judgeAt: true } }),
    prisma.siteVersion.findFirst({ where: { siteId, publishedAt: { not: null } }, orderBy: { publishedAt: "asc" }, select: { publishedAt: true } }),
    impressionsBySlug(siteId),
  ]);
  return pages.map((p) => {
    const ch = last.find((x) => x.slug === p.slug);
    const impressions = impressionsOf(impr, p.slug);
    const since = ch?.publishedAt ?? first?.publishedAt ?? null;
    const days = ch ? Math.round((ch.judgeAt.getTime() - ch.publishedAt.getTime()) / DAY) - GSC_LAG_DAYS : restDays(impressions);
    const end = since ? new Date(since.getTime() + days * DAY) : null;
    return { slug: p.slug, since: since?.toISOString() ?? null, days, impressions, until: end && end.getTime() > Date.now() ? end.toISOString() : null };
  });
}

export async function changesOf(siteId: string): Promise<SiteChangeView[]> {
  const rows = await prisma.siteChange.findMany({ where: { siteId }, orderBy: { publishedAt: "desc" }, take: 80 });
  const ids = [...new Set(rows.flatMap((r) => r.cardIds))];
  const cards = ids.length ? await prisma.siteSeoCard.findMany({ where: { siteId, id: { in: ids } }, select: { id: true, title: true } }) : [];
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    kinds: r.kinds as ChangeKind[],
    what: r.what,
    version: r.version,
    cards: cards.filter((k) => r.cardIds.includes(k.id)),
    by: r.createdByName,
    publishedAt: r.publishedAt.toISOString(),
    judgeAt: r.judgeAt.toISOString(),
    verdict: (r.verdict as Verdict | null) ?? null,
    verdictBy: (r.verdictBy as "gsc" | "web" | null) ?? null,
    verdictAt: r.verdictAt?.toISOString() ?? null,
    effect: (r.effect ?? null) as ChangeEffect | null,
    note: r.note,
  }));
}

/** What every customer's measured changes say, per kind of change: how many got better, stayed, got worse - and the median extra clicks. Only counts, no names. */
export async function learningOf(): Promise<LearningRow[]> {
  const rows = await prisma.siteChange.findMany({ where: { verdict: { in: ["bedre", "uaendret", "vaerre"] } }, orderBy: { verdictAt: "desc" }, take: 5000, select: { siteId: true, kinds: true, verdict: true, effect: true } });
  const by = new Map<string, { better: number; same: number; worse: number; sites: Set<string>; pcts: number[] }>();
  for (const r of rows)
    for (const k of r.kinds) {
      const g = by.get(k) ?? { better: 0, same: 0, worse: 0, sites: new Set<string>(), pcts: [] };
      if (r.verdict === "bedre") g.better++;
      else if (r.verdict === "vaerre") g.worse++;
      else g.same++;
      g.sites.add(r.siteId);
      const p = (r.effect as ChangeEffect | null)?.gsc?.clicksPct;
      if (typeof p === "number") g.pcts.push(p);
      by.set(k, g);
    }
  return [...by]
    .map(([kind, g]) => ({ kind: kind as ChangeKind, better: g.better, same: g.same, worse: g.worse, sites: g.sites.size, medianClicksPct: median(g.pcts) }))
    .sort((a, b) => b.better + b.same + b.worse - (a.better + a.same + a.worse));
}
