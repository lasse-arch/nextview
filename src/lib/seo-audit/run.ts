import "server-only";
import { prisma } from "@/lib/db";
import { crawlSite, pageSpeed, type PageSpeed } from "@/lib/seo-audit/crawl";
import { findIssues, scoreOf, type Issue, type PageFacts, type Scores, type SiteFacts } from "@/lib/seo-audit/checks";
import { aiPart, type AiPart } from "@/lib/seo-audit/ai";

/*
 * One analysis from start to end: crawl (crawl.ts), findings and scores
 * (checks.ts), PageSpeed and nextviewAI's searches and advice (ai.ts) - saved
 * on the SeoAudit row. Started by /api/seo-audit (after the response), so it
 * runs within that function's time; a row still RUNNING after 10 minutes
 * shows as failed (STALE_MS).
 */

export type AuditResult = {
  name: string;
  start: string;
  site: SiteFacts;
  pages: PageFacts[];
  issues: Issue[];
  ai: AiPart | null;
  aiError?: string;
  pagespeed: PageSpeed | null;
};

export const STALE_MS = 10 * 60_000;

/** Running, done or failed - a run that never finished (the function was stopped) counts as failed. */
export function auditState(a: { status: string; createdAt: Date }): "RUNNING" | "DONE" | "FAILED" {
  if (a.status === "RUNNING" && Date.now() - a.createdAt.getTime() > STALE_MS) return "FAILED";
  return a.status === "DONE" ? "DONE" : a.status === "FAILED" ? "FAILED" : "RUNNING";
}

export async function runSeoAudit(auditId: string, userName: string): Promise<void> {
  const audit = await prisma.seoAudit.findUnique({ where: { id: auditId }, include: { deal: { select: { companyName: true, displayName: true, address: true } } } });
  if (!audit || audit.status !== "RUNNING") return;
  try {
    const [crawl, speed] = await Promise.all([crawlSite(audit.url), pageSpeed(audit.url)]);
    const issues = findIssues(crawl.site, crawl.pages);
    const home = crawl.pages[0];
    const name = audit.deal?.displayName || audit.deal?.companyName || home?.org?.name || home?.title.split(/[|\-–:]/)[0].trim() || crawl.site.host;
    const city = audit.deal?.address?.match(/\d{4}\s+([^,]+)/)?.[1]?.trim() ?? null;
    let ai: AiPart | null = null;
    let aiError: string | undefined;
    try {
      ai = await aiPart({ name, city, site: crawl.site, pages: crawl.pages, issues, homeText: crawl.homeText, userName });
    } catch (err) {
      aiError = err instanceof Error ? err.message.slice(0, 200) : "nextviewAI svarede ikke";
    }
    const speedIssues: Issue[] = speed && speed.score < 50 ? [{ id: "pagespeed", area: "tech", severity: speed.score < 30 ? "high" : "medium", title: `Forsiden er langsom på mobil (${speed.score}/100 hos Google)`, detail: "Google måler, hvor hurtigt siden er klar på en telefon. Store billeder og meget JavaScript er de typiske syndere.", pages: [crawl.start] }] : [];
    const all = [...issues, ...speedIssues];
    const scores: Scores = scoreOf(all, ai && ai.searches.length ? { found: ai.searches.filter((s) => s.position != null).length, of: ai.searches.length } : null);
    const result: AuditResult = { name, start: crawl.start, site: crawl.site, pages: crawl.pages, issues: all, ai, aiError, pagespeed: speed };
    await prisma.seoAudit.update({
      where: { id: auditId },
      data: { status: "DONE", host: crawl.site.host, scores, result: JSON.parse(JSON.stringify(result)), summary: ai?.summary || null, finishedAt: new Date(), error: null },
    });
  } catch (err) {
    await prisma.seoAudit.update({ where: { id: auditId }, data: { status: "FAILED", error: (err instanceof Error ? err.message : String(err)).slice(0, 300), finishedAt: new Date() } }).catch(() => {});
  }
}
