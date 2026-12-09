import "server-only";
import { prisma } from "@/lib/db";
import { strategyOf } from "./strategy";
import { blockName } from "./distinct";
import type { SiteContent } from "./content";

/*
 * The landing pages' funnel (Annoncer → Overblik): per landing page (page.bare) of the live version, from the
 * cookieless counts - visits, saw the tours, opened a tour, pressed Ring or Bliv ringet op, sent a henvendelse - and
 * which tours were opened, about how long they were looked at, and where visitors were when they left. All are
 * totals per day and page (no person, no visit can be followed), so a step counts times, not people.
 */

export type FunnelStep = { key: "visits" | "sawTours" | "opened" | "contact" | "leads"; label: string; count: number };
export type LandingFunnel = {
  path: string;
  title: string;
  /** The strategy's campaigns whose ads send to this page. */
  campaigns: string[];
  hasTours: boolean;
  steps: FunnelStep[];
  tours: { name: string; count: number }[];
  /** How long a tour was open, in rough steps. */
  time: { label: string; count: number }[];
  /** Where visits were when they left: the block (by name), most first. */
  left: { label: string; count: number }[];
};

const TIME = [
  ["0-10", "Under 10 sek."],
  ["10-30", "10-30 sek."],
  ["30-60", "30-60 sek."],
  ["60-180", "1-3 min."],
  ["180+", "Over 3 min."],
] as const;

export async function landingFunnels(siteId: string, days: number): Promise<LandingFunnel[]> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { liveVersion: true, strategy: true } });
  if (!site?.liveVersion) return [];
  const live = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: site.liveVersion } }, select: { content: true } });
  const content = live?.content as SiteContent | null;
  const pages = (content?.pages ?? []).filter((p) => p.bare);
  if (!pages.length) return [];
  const paths = pages.map((p) => (p.slug ? `/${p.slug}` : "/"));
  const now = new Date(new Date().toISOString().slice(0, 10));
  const since = new Date(now.getTime() - (days - 1) * 86_400_000);
  const [views, events] = await Promise.all([
    prisma.siteDailyStat.groupBy({ by: ["path"], where: { siteId, day: { gte: since }, path: { in: paths } }, _sum: { views: true } }),
    prisma.siteDailyEvent.groupBy({ by: ["path", "kind", "key"], where: { siteId, day: { gte: since }, path: { in: paths }, kind: { in: ["set", "tour", "tourtid", "aabn", "klik", "form", "ud"] } }, _sum: { count: true } }),
  ]);
  const campaigns = strategyOf(site.strategy).campaigns;
  return pages.map((p, n) => {
    const path = paths[n];
    const types = p.blocks.map((b) => b.type);
    const toursAt = types.indexOf("tours");
    const tourBlock = toursAt >= 0 ? (p.blocks[toursAt] as unknown as { items?: { name: string }[] }) : null;
    const mine = events.filter((e) => e.path === path);
    const sum = (f: (e: (typeof mine)[number]) => boolean) => mine.filter(f).reduce((a, e) => a + (e._sum.count ?? 0), 0);
    const opened = new Map<string, number>();
    for (const e of mine.filter((e) => e.kind === "tour")) {
      const name = tourBlock?.items?.[Number(e.key.split(":")[1])]?.name ?? "Tour";
      opened.set(name, (opened.get(name) ?? 0) + (e._sum.count ?? 0));
    }
    const left = new Map<string, number>();
    for (const e of mine.filter((e) => e.kind === "ud")) {
      const t = types[Number(e.key)];
      const label = t ? (t === "hero" ? "Åbningen" : t === "contact" ? "Formularen til sidst" : blockName(t)) : "Andet";
      left.set(label, (left.get(label) ?? 0) + (e._sum.count ?? 0));
    }
    // "Ring" and "Bliv ringet op": the phone pressed anywhere, the card's and the tour layer's "Bliv ringet op"/"Ring
    // selv op" opened, and the phone bar's and the tours' buttons to the form.
    const contact = sum(
      (e) =>
        e.kind === "aabn" ||
        (e.kind === "klik" && (e.key.endsWith(":tel") || (e.key.endsWith(":andet") && (e.key.startsWith("fast:") || (toursAt >= 0 && e.key.startsWith(`${toursAt}:`)))))),
    );
    const steps: FunnelStep[] = [
      { key: "visits", label: "Besøg", count: views.find((v) => v.path === path)?._sum.views ?? 0 },
      ...(toursAt >= 0
        ? ([
            { key: "sawTours", label: "Så tours", count: sum((e) => e.kind === "set" && e.key === String(toursAt)) },
            { key: "opened", label: "Åbnede en tour", count: sum((e) => e.kind === "tour") },
          ] as FunnelStep[])
        : []),
      { key: "contact", label: "Trykkede Ring eller Bliv ringet op", count: contact },
      { key: "leads", label: "Henvendelser", count: sum((e) => e.kind === "form") },
    ];
    return {
      path,
      title: p.title,
      campaigns: campaigns.filter((c) => (c.page.split(/[?#]/)[0].replace(/\/+$/, "") || "/") === path).map((c) => c.id),
      hasTours: toursAt >= 0,
      steps,
      tours: [...opened].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      time: TIME.map(([k, label]) => ({ label, count: sum((e) => e.kind === "tourtid" && e.key === k) })),
      left: [...left].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    };
  });
}
