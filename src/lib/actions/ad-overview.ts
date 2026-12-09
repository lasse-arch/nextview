"use server";

import { guardSiteAdmin } from "@/lib/sites/access";
import { loadOverview, syncSiteAds } from "@/lib/sites/ad-sync";
import type { OverviewData } from "@/lib/sites/ad-overview";
import { landingFunnels, type LandingFunnel } from "@/lib/sites/landing-funnel";

/** Annoncer → Overblik: the stored numbers (team only). */
export async function adOverview(siteId: string): Promise<{ ok: true; data: OverviewData } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string") return { ok: false, error: "Forkerte oplysninger." };
  const data = await loadOverview(siteId);
  return data ? { ok: true, data } : { ok: false, error: "Siden findes ikke." };
}

const fetched = new Map<string, number>();

/** "Hent tallene nu": the same fetch as each night, for one site - once a minute at most. */
export async function adRefresh(siteId: string): Promise<{ ok: true; data: OverviewData } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string") return { ok: false, error: "Forkerte oplysninger." };
  if (Date.now() - (fetched.get(siteId) ?? 0) < 60_000) return { ok: false, error: "Tallene er lige hentet. Prøv igen om et minut." };
  fetched.set(siteId, Date.now());
  const r = await syncSiteAds(siteId);
  if (!r.ok) return r;
  const data = await loadOverview(siteId);
  return data ? { ok: true, data } : { ok: false, error: "Siden findes ikke." };
}

/** Annoncer → Overblik: the landing pages' funnel from the site's own cookieless counts (team only). */
export async function adFunnel(siteId: string, days: number): Promise<{ ok: true; pages: LandingFunnel[] } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string" || ![7, 30, 90].includes(days)) return { ok: false, error: "Forkerte oplysninger." };
  return { ok: true, pages: await landingFunnels(siteId, days) };
}
