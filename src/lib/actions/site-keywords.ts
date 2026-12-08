"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { competitorDomains, dataForSeoReady, rankedKeywords } from "@/lib/dataforseo";
import { searchConsoleReport } from "@/lib/sites/search-console";
import { classifyKeywords, isKeywordPlan, type KeywordPlan } from "@/lib/sites/keyword-plan-shared";

/*
 * "Find søgeord" in Strategi: what the customer's current site is found on (DataForSEO, and Search Console when the
 * customer has given our service account access), and what its three nearest competitors are found on, sorted into
 * Beskyt, Løft and Nyt (lib/sites/keyword-plan-shared.ts). Saved on the site, so it is read once and not paid again
 * each time Strategi opens. Costs a few kroner at DataForSEO per run.
 */

const RIVALS = 3;

export async function keywordPlanOf(siteId: string): Promise<KeywordPlan | null> {
  if (!(await guardSiteAdmin())) return null;
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { keywordPlan: true } });
  return isKeywordPlan(site?.keywordPlan) ? site.keywordPlan : null;
}

export async function findKeywordPlan(siteId: string, address: string): Promise<{ ok: true; plan: KeywordPlan } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { id: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const domain = String(address ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");
  if (!/^[a-z0-9æøå.-]+\.[a-z]{2,}$/.test(domain) || domain.length > 100) return { ok: false, error: "Skriv kundens nuværende domæne, fx kunde.dk." };
  if (!dataForSeoReady()) return { ok: false, error: "DataForSEO er ikke sat op, så Google kan ikke spørges." };

  const notes: string[] = [];
  const [own, rivals, gsc] = await Promise.all([
    rankedKeywords(domain, 200).catch((e) => (notes.push(`Kundens søgeord: ${String(e?.message ?? e).slice(0, 120)}`), null)),
    competitorDomains(domain, RIVALS).catch((e) => (notes.push(`Konkurrenter: ${String(e?.message ?? e).slice(0, 120)}`), [])),
    searchConsoleReport(domain),
  ]);
  if (!own) return { ok: false, error: notes[0] ?? "Google kunne ikke spørges." };
  if (gsc.state === "no-access") notes.push("Search Console: vi har ikke adgang til kundens ejendom endnu, så klik fra Google er ikke med.");
  if (gsc.state === "error") notes.push(`Search Console: ${gsc.error}`);
  const rivalWords = await Promise.all(
    rivals.map(async (r) => ({ domain: r.domain, words: await rankedKeywords(r.domain, 100).catch((e) => (notes.push(`${r.domain}: ${String(e?.message ?? e).slice(0, 120)}`), [])) })),
  );
  const sorted = classifyKeywords(own, gsc.state === "ok" ? gsc.queries : null, rivalWords);
  if (!own.length) notes.push("Google kender ingen søgeord, som siden findes på. Så er alt nyt.");
  const plan: KeywordPlan = { at: new Date().toISOString(), domain, console: gsc.state === "ok", rivals: rivals.map((r) => r.domain), ...sorted, notes };
  await prisma.site.update({ where: { id: site.id }, data: { keywordPlan: plan as object } });
  return { ok: true, plan };
}
