"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { pageSpeed, type PageSpeed } from "@/lib/seo-audit/crawl";

/*
 * "Hastighed" in Tjek og ret: Google Lighthouse (PageSpeed Insights) on the site's own published address - before the
 * launch that is the closed test address (noindex), after it the customer's domain. Admins only, and only the address
 * stored on the site (never one sent from the browser), at most once a minute per site.
 */

const last = new Map<string, number>();

export async function measureSiteSpeed(siteId: string): Promise<{ ok: true; url: string; version: number | null; speed: PageSpeed } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun for teamet." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { id: true, liveUrl: true, liveVersion: true } });
  if (!site) return { ok: false, error: "Hjemmesiden findes ikke." };
  if (!site.liveUrl || !/^https:\/\//.test(site.liveUrl)) return { ok: false, error: "Siden er ikke udgivet endnu, så der er ingen adresse at måle." };
  const before = last.get(site.id) ?? 0;
  if (Date.now() - before < 60_000) return { ok: false, error: "Hastigheden er lige blevet målt. Prøv igen om et minut." };
  last.set(site.id, Date.now());
  const speed = await pageSpeed(site.liveUrl);
  if (!speed) return { ok: false, error: "Google kunne ikke måle siden lige nu. Prøv igen om lidt." };
  return { ok: true, url: site.liveUrl, version: site.liveVersion, speed };
}
