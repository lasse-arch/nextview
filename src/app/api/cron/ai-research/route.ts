import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { prisma } from "@/lib/db";
import { strategyOf } from "@/lib/sites/strategy";
import type { SiteContent } from "@/lib/sites/content";
import { BRANCH_DAYS, branchOf, fetchResearch, GENERAL_DAYS, isStale, latestResearch, RESEARCH_TOPICS, type ResearchTopic } from "@/lib/sites/ai-research";

/*
 * nextviewAI keeps its knowledge new by itself (lib/sites/ai-research.ts): every day, what is out of date is fetched
 * again - the briefs for all branches when they are a week old, and each site's branch when it is 30 days old or
 * missing. At most 3 a day, side by side, so it stays within one function's 300 seconds; the rest come the next
 * days. The general briefs go first.
 */

export const maxDuration = 300;
const PER_RUN = 3;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ ok: true, skipped: "no key" });

  const due: { topic: ResearchTopic; branch: string }[] = [];
  for (const topic of RESEARCH_TOPICS) if (isStale(await latestResearch(topic, ""), GENERAL_DAYS - 0.5)) due.push({ topic, branch: "" });

  // Every site's branch, most recently worked on first.
  const sites = await prisma.site.findMany({ orderBy: { draftAt: { sort: "desc", nulls: "last" } }, take: 200, select: { id: true, strategy: true, draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  const branches = [...new Set(sites.map((s) => branchOf((s.draft ?? s.versions[0]?.content ?? null) as SiteContent | null, strategyOf(s.strategy))).filter(Boolean))];
  for (const branch of branches) {
    if (due.length >= PER_RUN) break;
    for (const topic of RESEARCH_TOPICS) if (due.length < PER_RUN && isStale(await latestResearch(topic, branch), BRANCH_DAYS)) due.push({ topic, branch });
  }

  const done = await Promise.all(due.slice(0, PER_RUN).map(async (d) => ({ ...d, ok: (await fetchResearch(d.topic, d.branch, { name: "nextviewAI (automatisk)" }).catch(() => ({ ok: false as const }))).ok })));
  return NextResponse.json({ ok: true, done });
}
