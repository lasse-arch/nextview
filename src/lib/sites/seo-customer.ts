import "server-only";
import { prisma } from "@/lib/db";
import type { SiteContent } from "./content";
import { aiShare, type SeoCheckResult } from "./seo-watch";
import type { ChangeKind, Verdict } from "./seo-changes";

/*
 * The SEO watch as the customer sees it in /kunde: their own numbers only -
 * Google's clicks and searches, their place for the search words, how many
 * AI answers name them, and what we have changed on the site and what it
 * gave. Never the agent's summary or cards, competitors' names, or notes
 * meant for the team. The caller has already checked that the site is on one
 * of the customer's own deals.
 */

export type CustomerSeo = {
  at: string;
  google: { clicks: number; impressions: number; prevClicks: number; prevImpressions: number; queries: { query: string; clicks: number; position: number }[] } | null;
  words: { query: string; position: number | null; before: number | null }[];
  ai: { share: number; named: number; asked: number; prevShare: number | null } | null;
  done: { at: string; page: string; kinds: ChangeKind[]; verdict: Verdict | null }[];
};

export async function customerSeoOf(siteId: string, content: SiteContent | null): Promise<CustomerSeo | null> {
  const [checks, changes] = await Promise.all([
    prisma.siteSeoCheck.findMany({ where: { siteId, status: "DONE" }, orderBy: { createdAt: "desc" }, take: 2, select: { createdAt: true, result: true } }),
    prisma.siteChange.findMany({ where: { siteId }, orderBy: { publishedAt: "desc" }, take: 8, select: { publishedAt: true, slug: true, kinds: true, verdict: true } }),
  ]);
  const now = checks[0]?.result as SeoCheckResult | undefined;
  if (!now) return null;
  const prev = checks[1]?.result as SeoCheckResult | undefined;
  const g = now.gsc?.state === "ok" ? now.gsc : null;
  const label = (slug: string) => {
    const p = content?.pages.find((x) => x.slug === slug);
    return p?.nav?.label || p?.title.split(/\s[|–-]\s/)[0] || (slug ? `/${slug}` : "");
  };
  const share = aiShare(now.ai ?? []);
  return {
    at: checks[0].createdAt.toISOString(),
    google: g ? { clicks: g.totals.clicks, impressions: g.totals.impressions, prevClicks: g.totals.prevClicks, prevImpressions: g.totals.prevImpressions, queries: g.queries.slice(0, 5).map((q) => ({ query: q.query, clicks: q.clicks, position: q.position })) } : null,
    words: (now.ranks ?? []).map((r) => ({ query: r.query, position: r.position, before: prev?.ranks?.find((x) => x.query.toLowerCase() === r.query.toLowerCase())?.position ?? null })),
    ai: share != null ? { share, named: (now.ai ?? []).filter((a) => a.mentioned || a.cited).length, asked: now.ai.length, prevShare: prev ? aiShare(prev.ai ?? []) : null } : null,
    done: changes.map((c) => ({ at: c.publishedAt.toISOString(), page: c.slug ? label(c.slug) : "", kinds: c.kinds as ChangeKind[], verdict: (c.verdict as Verdict | null) ?? null })),
  };
}
