import "server-only";
import { prisma } from "@/lib/db";
import { dataForSeoReady, storedVolumes } from "@/lib/dataforseo";
import { searchConsoleAccount } from "./search-console";
import { latestPhone, rankHistory } from "./site-ranks";
import { goalsOf } from "./goals";
import { strategyOf } from "./strategy";
import { changesOf, learningOf, restOf } from "./seo-changes-run";
import type { SiteContent } from "./content";
import { checkState, type CardArea, type CardStatus, type SeoBrief, type SeoCard, type SeoCheckResult, type SeoFix, type WatchData } from "./seo-watch";

/** A site's SEO watch for the editor: the last watches, the newest in full, the trend, the agent's cards, the change log with each page's rest, and what works across all customers. */
export async function watchOf(siteId: string): Promise<WatchData> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { liveVersion: true, strategy: true } });
  const live = site?.liveVersion != null ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: site.liveVersion } }, select: { content: true } }) : null;
  const pages = ((live?.content ?? null) as unknown as SiteContent | null)?.pages ?? [];
  const [rows, cards, changes, rest, learning, daily, volumes, phone, goals] = await Promise.all([
    prisma.siteSeoCheck.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 16, select: { id: true, status: true, trigger: true, error: true, summary: true, result: true, createdAt: true, createdByName: true } }),
    prisma.siteSeoCard.findMany({ where: { siteId }, orderBy: [{ createdAt: "desc" }], take: 80 }),
    changesOf(siteId),
    restOf(siteId, pages),
    learningOf(),
    rankHistory(siteId),
    storedVolumes(strategyOf(site?.strategy).keywords),
    latestPhone(siteId),
    goalsOf(siteId, (live?.content ?? null) as unknown as SiteContent | null),
  ]);
  const lite = rows.map((r) => ({ id: r.id, status: checkState(r), trigger: r.trigger, error: r.status === "RUNNING" && checkState(r) === "FAILED" ? "Målingen blev ikke færdig." : r.error, summary: r.summary, at: r.createdAt.toISOString(), by: r.createdByName }));
  const done = rows.filter((r) => r.status === "DONE" && r.result);
  const newest = done[0];
  return {
    checks: lite,
    latest: newest ? { ...lite.find((x) => x.id === newest.id)!, result: newest.result as unknown as SeoCheckResult } : null,
    history: done
      .slice(0, 12)
      .reverse()
      .map((r) => {
        const res = r.result as unknown as SeoCheckResult;
        return { at: r.createdAt.toISOString(), ranks: res.ranks ?? [], ai: res.ai ?? [], gsc: res.gsc?.state === "ok" ? { clicks: res.gsc.totals.clicks, impressions: res.gsc.totals.impressions } : null };
      }),
    cards: cards.map(
      (k): SeoCard => ({
        id: k.id,
        area: k.area as CardArea,
        priority: k.priority,
        title: k.title,
        why: k.why,
        how: k.how,
        effect: k.effect,
        fix: (k.fix ?? null) as SeoFix | null,
        brief: (k.brief ?? null) as SeoBrief | null,
        status: k.status as CardStatus,
        doneByName: k.doneByName,
        doneAt: k.doneAt?.toISOString() ?? null,
        outcome: k.outcome,
        slug: k.slug,
        createdAt: k.createdAt.toISOString(),
      }),
    ),
    account: searchConsoleAccount(),
    changes,
    rest,
    learning,
    google: { ready: dataForSeoReady(), daily, volumes, phone },
    goals,
  };
}
