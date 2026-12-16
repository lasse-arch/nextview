import "server-only";
import { prisma } from "@/lib/db";
import { BrowserReader } from "@/lib/seo-audit/browser-read";
import { marketFromSearches, marketOf, type Market } from "@/lib/seo-audit/market";
import { crawlSite, pageSpeed, type PageSpeed } from "@/lib/seo-audit/crawl";
import { findIssues, scoreOf, type Issue, type PageFacts, type Scores, type ShopFacts, type SiteFacts } from "@/lib/seo-audit/checks";
import { aiPart, type AiPart, type Internal } from "@/lib/seo-audit/ai";
import { shotPages, takeShots, type Shot } from "@/lib/seo-audit/shots";
import { startDeepAfterAudit } from "@/lib/seo-audit/deep-start";

/*
 * One analysis from start to end: crawl (crawl.ts), findings and scores
 * (checks.ts), pictures of the site (shots.ts), PageSpeed and nextviewAI's
 * searches, look at the pictures and advice (ai.ts) - saved on the SeoAudit
 * row. nextviewAI's part only for us (can we make a difference, the pitch)
 * goes in its own column, `internal`, which the PDF, the mail and /kunde
 * never read. Started by /api/seo-audit (after the response), so it runs
 * within that function's 300 seconds; a row still RUNNING after 10 minutes
 * shows as failed (STALE_MS).
 */

/** Everything in `result` may reach the customer (the PDF) - never put the internal part here. */
export type AuditResult = {
  name: string;
  start: string;
  site: SiteFacts;
  pages: PageFacts[];
  issues: Issue[];
  ai: Omit<AiPart, "internal"> | null;
  aiError?: string;
  pagespeed: PageSpeed | null;
  shop?: ShopFacts;
  /** Which pages were photographed for nextviewAI (the pictures themselves aren't kept). */
  shots?: { label: string; device: Shot["device"]; url: string }[];
  /** Google's own data (DataForSEO): the site's words, who is above it, the competitors' visits. Absent without DataForSEO. */
  market?: Market | null;
};

export const STALE_MS = 10 * 60_000;

/** Webshop or not: the team's choice ("shop" | "noshop") over what the analysis found. */
export function shopAsSet(shop: ShopFacts, kind: string | null | undefined): ShopFacts {
  return kind === "shop" ? { ...shop, isShop: true } : kind === "noshop" ? { ...shop, isShop: false } : shop;
}

/** What nextviewAI is told by the team: before launch, what the business is, webshop or not, and their question. */
export function teamNote(p: { prelaunch: boolean; about: string | null; kind: string | null; question: string | null }): string | null {
  const parts = [
    p.prelaunch ? PRE_LAUNCH : "",
    p.about ? `Hvad virksomheden er, skrevet af teamet (stol på det frem for dit eget gæt): ${p.about}` : "",
    p.kind === "noshop" ? "Teamet har markeret, at siden IKKE er en webshop (fx bestilling af takeaway eller booking). Bedøm den ikke som webshop." : p.kind === "shop" ? "Teamet har markeret, at siden er en webshop." : "",
    p.question ?? "",
  ].filter(Boolean);
  return parts.length ? parts.join("\n\n") : null;
}

/** Findings the Arpo engine causes on purpose until a site is launched on the customer's domain (noindex, robots.txt). */
export const CLOSED_BEFORE_LAUNCH = new Set(["robots-block", "noindex", "ai-blocked"]);
export const PRE_LAUNCH =
  "Tjek før lancering: siden er en ny hjemmeside, vi har bygget, og den ligger på en midlertidig adresse, indtil kundens domæne peger på den. Den er med vilje lukket for Google og AI-crawlere (noindex og robots.txt) til lanceringen - det er ikke en fejl, så nævn det ikke som et problem. Den kan heller ikke findes i søgninger endnu. Vurder, om den er klar til lanceringen: indhold, titler og beskrivelser, overskrifter, hastighed, mobil, tilgængelighed, strukturerede data og hvor godt AI-svar kan citere den.";
const BUDGET_MS = 285_000;

/** Running, done or failed - a run that never finished (the function was stopped) counts as failed. */
export function auditState(a: { status: string; createdAt: Date }): "RUNNING" | "DONE" | "FAILED" {
  if (a.status === "RUNNING" && Date.now() - a.createdAt.getTime() > STALE_MS) return "FAILED";
  return a.status === "DONE" ? "DONE" : a.status === "FAILED" ? "FAILED" : "RUNNING";
}

export async function runSeoAudit(auditId: string, userName: string): Promise<void> {
  const started = Date.now();
  const audit = await prisma.seoAudit.findUnique({ where: { id: auditId }, include: { deal: { select: { companyName: true, displayName: true, address: true } } } });
  if (!audit || audit.status !== "RUNNING") return;
  try {
    const speedP = pageSpeed(audit.url);
    // Pages that only show a wait page to plain requests are opened in a real browser (browser-read.ts).
    const reader = new BrowserReader();
    const crawl = await crawlSite(audit.url, undefined, reader).finally(() => reader.close());
    // The team's word beats the guess: a takeaway on WooCommerce isn't a webshop.
    crawl.shop = shopAsSet(crawl.shop, audit.kind);
    const shots = await takeShots(shotPages(crawl.pages, crawl.shop.isShop), 75_000).catch((err) => {
      console.error("[seo-audit] skærmbilleder", err instanceof Error ? err.message : err);
      return [] as Shot[];
    });
    const speed = await Promise.race([speedP, new Promise<null>((r) => setTimeout(() => r(null), 5_000))]);
    // "Tjek før lancering": the site is shut to Google and the AI crawlers on purpose until launch - not a finding.
    const prelaunch = Boolean(audit.siteId);
    const issues = findIssues(crawl.site, crawl.pages, crawl.shop).filter((i) => !prelaunch || !CLOSED_BEFORE_LAUNCH.has(i.id));
    const home = crawl.pages[0];
    const name = audit.deal?.displayName || audit.deal?.companyName || home?.org?.name || home?.title.split(/[|\-–:]/)[0].trim() || crawl.site.host;
    const city = audit.deal?.address?.match(/\d{4}\s+([^,]+)/)?.[1]?.trim() ?? null;
    // Google's data on the site and its competitors, while nextviewAI works.
    // Before launch: Google's data on the customer's own domain (stored as the audit's host), not the temporary address.
    const marketHost = prelaunch && audit.host ? audit.host : crawl.site.host;
    const marketP = marketOf(marketHost).catch(() => null);
    let ai: AiPart | null = null;
    let aiError: string | undefined;
    try {
      ai = await aiPart({ name, city, site: crawl.site, pages: crawl.pages, issues, homeText: crawl.homeText, userName, shop: crawl.shop, question: teamNote({ prelaunch, about: audit.about, kind: audit.kind, question: audit.question }), shots, timeoutMs: BUDGET_MS - (Date.now() - started) });
    } catch (err) {
      aiError = err instanceof Error ? err.message.slice(0, 200) : "nextviewAI svarede ikke";
    }
    let market = await marketP;
    if (market && BUDGET_MS - (Date.now() - started) > 40_000) market = await marketFromSearches(marketHost, market, (ai?.searches ?? []).map((x) => x.query)).catch(() => market);
    // nextviewAI's searches that were also looked up in Google: Google's real place counts (its own search engine can differ).
    if (ai && market) {
      const real = new Map(market.words.filter((w) => w.checked === "google").map((w) => [w.keyword.toLowerCase(), w.position]));
      ai.searches = ai.searches.map((x) => (real.has(x.query.trim().toLowerCase()) ? { ...x, position: real.get(x.query.trim().toLowerCase()) ?? null, google: true } : x));
    }
    const speedIssues: Issue[] = speed && speed.score < 50 ? [{ id: "pagespeed", area: "tech", severity: speed.score < 30 ? "high" : "medium", title: `Forsiden er langsom på mobil (${speed.score}/100 hos Google)`, detail: "Google måler, hvor hurtigt siden er klar på en telefon. Store billeder og meget JavaScript er de typiske syndere.", pages: [crawl.start] }] : [];
    // Google Lighthouse's other scores on mobile: accessibility (people with poor sight, screen readers) and its own SEO check.
    const lh = speed?.mobile;
    if (lh?.accessibility != null && lh.accessibility < 70) speedIssues.push({ id: "lighthouse-a11y", area: "tech", severity: "medium", title: `Siden er svær at bruge for nogle (tilgængelighed ${lh.accessibility}/100 hos Google Lighthouse)`, detail: "Fx for lille kontrast, billeder uden tekst eller knapper uden navn. Det rammer svagtseende og skærmlæsere, og Google ser på det.", pages: [crawl.start] });
    if (!prelaunch && lh?.seo != null && lh.seo < 80) speedIssues.push({ id: "lighthouse-seo", area: "seo", severity: "medium", title: `Google Lighthouse giver SEO ${lh.seo}/100`, detail: "Googles eget tjek af det grundlæggende: titel, beskrivelse, links med tekst, sider der må vises i Google.", pages: [crawl.start] });
    const all = [...issues, ...speedIssues];
    // Before launch the temporary address can't be found in the searches yet: that isn't scored.
    const scores: Scores = scoreOf(all, !prelaunch && ai && ai.searches.length ? { found: ai.searches.filter((s) => s.position != null).length, of: ai.searches.length } : null, crawl.shop.isShop, ai?.conversion?.score ?? null);
    const { internal, ...forCustomer } = ai ?? { internal: null as Internal | null };
    const result: AuditResult = {
      name,
      start: crawl.start,
      site: crawl.site,
      pages: crawl.pages,
      issues: all,
      ai: ai ? (forCustomer as Omit<AiPart, "internal">) : null,
      aiError,
      pagespeed: speed,
      shop: crawl.shop,
      shots: shots.map((s) => ({ label: s.label, device: s.device, url: s.url })),
      market,
    };
    await prisma.seoAudit.update({
      where: { id: auditId },
      data: { status: "DONE", host: prelaunch && audit.host ? audit.host : crawl.site.host, scores, result: JSON.parse(JSON.stringify(result)), internal: internal ? JSON.parse(JSON.stringify(internal)) : undefined, summary: ai?.summary || null, finishedAt: new Date(), error: null },
    });
    // The second half ("i dybden") is part of every analysis: started now, in its own function call.
    await startDeepAfterAudit(auditId).catch(() => {});
  } catch (err) {
    await prisma.seoAudit.update({ where: { id: auditId }, data: { status: "FAILED", error: (err instanceof Error ? err.message : String(err)).slice(0, 300), finishedAt: new Date() } }).catch(() => {});
  }
}
