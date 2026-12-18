"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { strategyOf } from "@/lib/sites/strategy";
import type { SiteContent } from "@/lib/sites/content";
import { BRANCH_DAYS, branchOf, fetchResearch, GENERAL_DAYS, isStale, latestResearch, type Research, type ResearchTopic } from "@/lib/sites/ai-research";

/*
 * "Ny viden" in Annoncer and SEO-overvågning: the research nextviewAI has for the site's branch and for all branches
 * (lib/sites/ai-research.ts), and "Hent ny viden" to fetch it now. Admins only. The branch is worked out here from
 * the site itself, never taken from the browser. A brief fetched within the last hour is not fetched again, and
 * the team can fetch at most 10 an hour, since every fetch searches the web and costs money.
 */

const PER_HOUR = 10;

export type ResearchView = { branch: string; general: Research | null; own: Research | null; generalDays: number; branchDays: number };

const topicOf = (v: unknown): ResearchTopic => (v === "seo" ? "seo" : "annoncer");

async function siteBranch(siteId: string): Promise<string | null> {
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { id: true, strategy: true, draft: true } });
  if (!site) return null;
  const content = (site.draft ?? (await prisma.siteVersion.findFirst({ where: { siteId: site.id }, orderBy: { number: "desc" }, select: { content: true } }))?.content ?? null) as SiteContent | null;
  return branchOf(content, strategyOf(site.strategy));
}

export async function researchView(siteId: string, topic: ResearchTopic): Promise<ResearchView | null> {
  if (!(await guardSiteAdmin())) return null;
  const branch = await siteBranch(siteId);
  if (branch == null) return null;
  const t = topicOf(topic);
  const [general, own] = await Promise.all([latestResearch(t, ""), branch ? latestResearch(t, branch) : null]);
  return { branch, general, own, generalDays: GENERAL_DAYS, branchDays: BRANCH_DAYS };
}

export async function refreshResearch(siteId: string, topic: ResearchTopic, which: "general" | "branch"): Promise<{ ok: true; view: ResearchView } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const t = topicOf(topic);
  const branchKey = await siteBranch(siteId);
  if (branchKey == null) return { ok: false, error: "Siden findes ikke." };
  const branch = which === "branch" ? branchKey : "";
  if (which === "branch" && !branch) return { ok: false, error: "Siden har ingen branche endnu. Vælg en brancheprofil under Opstart eller virksomhedens type under Google og måling." };
  const last = await latestResearch(t, branch);
  if (last && !isStale(last, 1 / 24)) return { ok: false, error: "Den viden blev hentet for under en time siden." };
  const used = await prisma.tourAiUsage.count({ where: { kind: "viden", createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (used >= PER_HOUR) return { ok: false, error: "nextviewAI har hentet meget viden den sidste time. Prøv igen lidt senere." };
  const r = await fetchResearch(t, branch, user);
  if (!r.ok) return r;
  const view = await researchView(siteId, t);
  return view ? { ok: true, view } : { ok: false, error: "Siden findes ikke." };
}
