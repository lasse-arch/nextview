"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";

/*
 * "Samtykkelog" under Udgivelse: how the published site's visitors answered the cookie banner, and one answer looked
 * up by the id the visitor finds in their browser (the proof when someone asks, or a supervisory authority does).
 */

const NAMES: Record<string, string> = { ga4: "Google Analytics", googleAds: "Google Ads", metaPixel: "Meta", linkedin: "LinkedIn" };
export type ConsentRow = { consentId: string; choice: string; services: string[]; siteVersion: number; at: string };
export type ConsentView = { yes30: number; no30: number; total: number; latest: ConsentRow[] };

const row = (r: { consentId: string; choice: string; services: string[]; siteVersion: number; at: Date }): ConsentRow => ({
  consentId: r.consentId,
  choice: r.choice,
  services: r.services.map((s) => NAMES[s] ?? s),
  siteVersion: r.siteVersion,
  at: r.at.toISOString(),
});

export async function consentView(siteId: string): Promise<ConsentView | null> {
  if (!(await guardSiteAdmin())) return null;
  const id = String(siteId);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [yes30, no30, total, latest] = await Promise.all([
    prisma.siteConsent.count({ where: { siteId: id, choice: { in: ["ja", "statistik", "marketing"] }, at: { gte: since } } }),
    prisma.siteConsent.count({ where: { siteId: id, choice: "nej", at: { gte: since } } }),
    prisma.siteConsent.count({ where: { siteId: id } }),
    prisma.siteConsent.findMany({ where: { siteId: id }, orderBy: { at: "desc" }, take: 10 }),
  ]);
  return { yes30, no30, total, latest: latest.map(row) };
}

/** Every answer given under one id on this site, newest first. */
export async function findConsent(siteId: string, consentId: string): Promise<ConsentRow[]> {
  if (!(await guardSiteAdmin())) return [];
  const id = String(consentId ?? "").trim().toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(id)) return [];
  const rows = await prisma.siteConsent.findMany({ where: { siteId: String(siteId), consentId: id }, orderBy: { at: "desc" }, take: 50 });
  return rows.map(row);
}
