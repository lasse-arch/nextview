import "server-only";
import { prisma } from "@/lib/db";
import { searchConsoleAccount } from "./search-console";
import { checkState, type CardArea, type CardStatus, type SeoBrief, type SeoCard, type SeoCheckResult, type SeoFix, type WatchData } from "./seo-watch";

/** A site's SEO watch for the editor: the last watches, the newest in full, the trend and the agent's cards. */
export async function watchOf(siteId: string): Promise<WatchData> {
  const [rows, cards] = await Promise.all([
    prisma.siteSeoCheck.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 16, select: { id: true, status: true, trigger: true, error: true, summary: true, result: true, createdAt: true, createdByName: true } }),
    prisma.siteSeoCard.findMany({ where: { siteId }, orderBy: [{ createdAt: "desc" }], take: 80 }),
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
        createdAt: k.createdAt.toISOString(),
      }),
    ),
    account: searchConsoleAccount(),
  };
}
