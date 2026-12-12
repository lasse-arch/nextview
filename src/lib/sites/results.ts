import "server-only";
import { prisma } from "@/lib/db";
import { linksOf, pageLabel, type SiteContent } from "./content";
import { blockName } from "./distinct";

/*
 * What a published site's numbers say: per page the views, what was used
 * (buttons, phone, e-mail, forms), how far down visitors get and which blocks
 * they see - all from the cookieless counts (SiteDailyStat, SiteDailyEvent)
 * and the forms' messages (SiteLead), held up against the live version. Out
 * of it come concrete suggestions ("the main action is seen by 31% - move it
 * up"), each pointing at the place in the editor to change. Rules, not
 * guesses: a suggestion needs enough visits to mean something.
 */

export type Insight = { level: "good" | "warn" | "info"; title: string; detail: string; page?: string; block?: number };
export type PageResult = {
  path: string;
  slug: string;
  label: string;
  views: number;
  actions: number;
  forms: number;
  tel: number;
  mail: number;
  /** Seen per block (by its number on the live page), as counts. */
  seen: number[];
  blocks: string[];
  depth: Record<"25" | "50" | "75" | "100", number>;
  clicks: { where: string; label: string; count: number }[];
  /** Visits that began on this page (the first page view of a visit). */
  entries: number;
  /** How long the page was on the screen before the visitor went on, per rough step. */
  time: Record<string, number>;
  /** "Vores arbejde": which kinds were picked, and which places' tours were opened and for about how long. */
  filters: { label: string; count: number }[];
  tours: { name: string; opened: number; time: Record<string, number>; talk: number }[];
};
export type SiteResults = {
  days: number;
  views: number;
  prevViews: number;
  actions: number;
  prevActions: number;
  leads: number;
  prevLeads: number;
  pages: PageResult[];
  insights: Insight[];
  /** Visits (first page views) and pages per visit. */
  visits: number;
  pagesPerVisit: number;
  /** How long films were watched with sound, per rough step (all pages). */
  films: Record<string, number>;
  /** Per day the last `days` days: views and actions (for the curve). */
  daily: { day: string; views: number; actions: number }[];
};

const MIN_VIEWS = 50;
/** The rough steps times are kept in (api/sites/[id]/tael), in order. */
import { TIME_STEPS } from "./time-steps";
export { TIME_STEPS };
const steps = () => Object.fromEntries(TIME_STEPS.map((k) => [k, 0])) as Record<string, number>;
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export async function siteResults(siteId: string, content: SiteContent | null, days = 30): Promise<SiteResults> {
  const now = new Date(new Date().toISOString().slice(0, 10));
  const since = new Date(now.getTime() - (days - 1) * 86_400_000);
  const before = new Date(since.getTime() - days * 86_400_000);
  const [stats, events, prevStats, prevEvents, leads, prevLeads] = await Promise.all([
    prisma.siteDailyStat.findMany({ where: { siteId, day: { gte: since } }, select: { day: true, path: true, views: true } }),
    prisma.siteDailyEvent.findMany({ where: { siteId, day: { gte: since } }, select: { day: true, path: true, kind: true, key: true, count: true } }),
    prisma.siteDailyStat.aggregate({ where: { siteId, day: { gte: before, lt: since } }, _sum: { views: true } }),
    prisma.siteDailyEvent.findMany({ where: { siteId, day: { gte: before, lt: since }, kind: { in: ["klik", "form"] } }, select: { kind: true, key: true, count: true } }),
    prisma.siteLead.count({ where: { siteId, createdAt: { gte: since } } }),
    prisma.siteLead.count({ where: { siteId, createdAt: { gte: before, lt: since } } }),
  ]);

  // The buttons that are the site's main actions: the top bar's, and those in openings and calls to action.
  const main = new Set<string>([...(content?.header?.cta ? [content.header.cta.label] : []), ...(content?.pages ?? []).flatMap((p) => p.blocks.filter((b) => b.type === "hero" || b.type === "cta").flatMap((b) => linksOf(b).map((l) => l.label)))].map((l) => l.trim()));
  const isAction = (kind: string, key: string) => kind === "form" || (kind === "klik" && (key.endsWith(":tel") || key.endsWith(":mail") || main.has(key.slice(key.indexOf(":") + 1))));

  const pages = new Map<string, PageResult>();
  for (const p of content?.pages ?? []) {
    const path = p.slug ? `/${p.slug}` : "/";
    pages.set(path, { path, slug: p.slug, label: pageLabel(p), views: 0, actions: 0, forms: 0, tel: 0, mail: 0, seen: p.blocks.map(() => 0), blocks: p.blocks.map((b) => b.type), depth: { "25": 0, "50": 0, "75": 0, "100": 0 }, clicks: [], entries: 0, time: steps(), filters: [], tours: [] });
  }
  // "Vores arbejde"'s blocks: the names behind the numbers a count carries (the kinds, the places).
  const work = new Map<string, { kinds: string[]; names: string[] }>();
  for (const p of content?.pages ?? [])
    p.blocks.forEach((b, i) => {
      const x = b as { type: string; template?: string; list?: string[]; items?: { title?: string }[] };
      if (x.type === "section" && x.template === "workAll") work.set(`${p.slug ? `/${p.slug}` : "/"}#${i}`, { kinds: x.list ?? [], names: (x.items ?? []).map((t) => t.title ?? "") });
    });
  const films = steps();
  let visits = 0;
  const daily = new Map<string, { views: number; actions: number }>();
  for (let i = 0; i < days; i++) daily.set(new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10), { views: 0, actions: 0 });
  for (const s of stats) {
    const pg = pages.get(s.path);
    if (pg) pg.views += s.views;
    const d = daily.get(s.day.toISOString().slice(0, 10));
    if (d) d.views += s.views;
  }
  for (const e of events) {
    const pg = pages.get(e.path);
    if (!pg) continue;
    if (isAction(e.kind, e.key)) {
      pg.actions += e.count;
      const d = daily.get(e.day.toISOString().slice(0, 10));
      if (d) d.actions += e.count;
    }
    if (e.kind === "kilde") {
      pg.entries += e.count;
      visits += e.count;
    } else if (e.kind === "tid" && e.key in pg.time) pg.time[e.key] += e.count;
    else if (e.kind === "film") {
      const k = e.key.slice(e.key.indexOf(":") + 1);
      if (k in films) films[k] += e.count;
    } else if (e.kind === "filter") {
      const [b, k] = e.key.split(":");
      const w = work.get(`${e.path}#${b}`);
      const label = k === "-1" ? "Alle" : w?.kinds[Number(k)];
      if (label) {
        const row = pg.filters.find((f) => f.label === label);
        if (row) row.count += e.count;
        else pg.filters.push({ label, count: e.count });
      }
    } else if ((e.kind === "tour" || e.kind === "tourtid" || e.kind === "tourkontakt") && work.has(`${e.path}#${e.key.split(":")[0]}`)) {
      const [b, i, step] = e.key.split(":");
      const name = work.get(`${e.path}#${b}`)!.names[Number(i)];
      if (name) {
        let row = pg.tours.find((t) => t.name === name);
        if (!row) pg.tours.push((row = { name, opened: 0, time: steps(), talk: 0 }));
        if (e.kind === "tour") row.opened += e.count;
        else if (e.kind === "tourkontakt") row.talk += e.count;
        else if (step in row.time) row.time[step] += e.count;
      }
    }
    if (e.kind === "form") pg.forms += e.count;
    else if (e.kind === "set" && pg.seen[Number(e.key)] !== undefined) pg.seen[Number(e.key)] += e.count;
    else if (e.kind === "dybde" && e.key in pg.depth) pg.depth[e.key as keyof PageResult["depth"]] += e.count;
    else if (e.kind === "klik") {
      const [where, label] = [e.key.slice(0, e.key.indexOf(":")), e.key.slice(e.key.indexOf(":") + 1)];
      if (label === "tel") pg.tel += e.count;
      if (label === "mail") pg.mail += e.count;
      const row = pg.clicks.find((c) => c.where === where && c.label === label);
      if (row) row.count += e.count;
      else pg.clicks.push({ where, label, count: e.count });
    }
  }
  const list = [...pages.values()].sort((a, b) => b.views - a.views);
  list.forEach((p) => {
    p.clicks.sort((a, b) => b.count - a.count);
    p.filters.sort((a, b) => b.count - a.count);
    p.tours.sort((a, b) => b.opened - a.opened);
  });
  const views = list.reduce((n, p) => n + p.views, 0);
  const actions = list.reduce((n, p) => n + p.actions, 0);

  return {
    days,
    views,
    prevViews: prevStats._sum.views ?? 0,
    actions,
    prevActions: prevEvents.filter((e) => isAction(e.kind, e.key)).reduce((n, e) => n + e.count, 0),
    leads,
    prevLeads,
    pages: list,
    insights: insightsOf(list, content, main, views),
    visits,
    pagesPerVisit: visits ? Math.round((views / visits) * 10) / 10 : 0,
    films,
    daily: [...daily.entries()].map(([day, v]) => ({ day, ...v })),
  };
}

/** The suggestions: where visitors stop, what isn't used, what works. */
function insightsOf(pages: PageResult[], content: SiteContent | null, main: Set<string>, total: number): Insight[] {
  if (total < MIN_VIEWS) return [{ level: "info", title: "For få besøg til at sige noget endnu", detail: `${total} besøg indtil videre. Forslagene kommer, når der er mindst ${MIN_VIEWS}.` }];
  const out: Insight[] = [];
  for (const p of pages) {
    if (p.views < MIN_VIEWS) continue;
    const page = content?.pages.find((x) => x.slug === p.slug);
    if (!page) continue;
    const seenPct = p.seen.map((n) => pct(n, p.views));
    const where = p.slug ? `/${p.slug}` : "forsiden";

    // Where the main action is, and how many get that far.
    const at = page.blocks.findIndex((b) => b.type === "contact" || b.type === "signup" || b.type === "visit" || linksOf(b).some((l) => main.has(l.label.trim())));
    if (at > 0 && seenPct[at] < 50) out.push({ level: "warn", title: `Hovedhandlingen på ${where} ses kun af ${seenPct[at]}%`, detail: `Den ligger i blok ${at + 1} (${blockName(page.blocks[at].type)}). Flyt den højere op, eller gentag den tidligere på siden.`, page: p.slug, block: at });

    // The biggest drop between two blocks.
    let drop = { i: -1, by: 0 };
    for (let i = 1; i < seenPct.length; i++) if (seenPct[i - 1] - seenPct[i] > drop.by) drop = { i, by: seenPct[i - 1] - seenPct[i] };
    if (drop.by >= 30) out.push({ level: "warn", title: `Mange stopper før blok ${drop.i + 1} på ${where}`, detail: `${seenPct[drop.i - 1]}% ser blok ${drop.i} (${blockName(page.blocks[drop.i - 1].type)}), men kun ${seenPct[drop.i]}% når blok ${drop.i + 1}. Gør blok ${drop.i} kortere eller mere interessant.`, page: p.slug, block: drop.i - 1 });

    if (p.views >= 100 && p.actions === 0) out.push({ level: "warn", title: `${where} har ${p.views} besøg, men ingen handlinger`, detail: "Ingen har ringet, skrevet eller brugt hovedknappen fra siden. Giv den en tydelig næste handling.", page: p.slug });

    // Buttons nobody uses.
    if (p.views >= 100)
      page.blocks.forEach((b, i) => {
        for (const l of linksOf(b)) {
          if (!l.label.trim() || /^(tel|mailto):/.test(l.href)) continue;
          const used = p.clicks.filter((c) => c.where === String(i) && c.label === l.label.trim()).reduce((n, c) => n + c.count, 0);
          if (used === 0 && seenPct[i] >= 30) out.push({ level: "warn", title: `Knappen "${l.label}" bliver ikke brugt`, detail: `${seenPct[i]}% ser den på ${where}, men ingen har trykket. Sig tydeligere, hvad der sker, eller fjern den.`, page: p.slug, block: i });
        }
      });

    // Forms that are seen but not sent.
    page.blocks.forEach((b, i) => {
      if (b.type !== "contact" && b.type !== "signup" && b.type !== "visit") return;
      if (p.seen[i] >= 30 && p.forms / p.seen[i] < 0.02) out.push({ level: "warn", title: `Formularen på ${where} ses af ${p.seen[i]}, men ${p.forms === 0 ? "ingen" : `kun ${p.forms}`} sender`, detail: "Gør den kortere (færre felter), og sig, hvad der sker bagefter, og hvor hurtigt de får svar.", page: p.slug, block: i });
    });

    if (p.views >= 100 && pct(p.depth["50"] + p.depth["75"] + p.depth["100"], p.views) < 40) out.push({ level: "info", title: `De fleste ser kun toppen af ${where}`, detail: "Under 40% kommer halvvejs ned. Det vigtigste skal stå øverst.", page: p.slug, block: 0 });
  }
  const best = pages.filter((p) => p.views >= MIN_VIEWS && p.actions > 0).sort((a, b) => b.actions / b.views - a.actions / a.views)[0];
  if (best) out.push({ level: "good", title: `${best.slug ? `/${best.slug}` : "Forsiden"} virker bedst`, detail: `${pct(best.actions, best.views)}% af besøgene ender i en handling. Brug det, der virker her, på de andre sider.`, page: best.slug });
  return out.slice(0, 12);
}
