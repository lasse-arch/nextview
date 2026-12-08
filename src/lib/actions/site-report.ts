"use server";

import { noticeCustomerOfReport } from "@/lib/sites/report-notice";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { writeMonthlyReport } from "@/lib/sites/monthly-report";
import { writeLaunchReport } from "@/lib/sites/launch-watch";
import { rankSite, rankWords } from "@/lib/sites/site-ranks";
import { dataForSeoReady } from "@/lib/dataforseo";
import { MAX_PART, REPORT_PARTS, textOf, type ReportText } from "@/lib/sites/report-shared";

/*
 * The team's work on a site's monthly report (lib/sites/monthly-report.ts):
 * have nextviewAI write it, correct the text, approve it (only then does the
 * customer see it in /kunde) or take the approval back. Admins only; every
 * report is looked up together with its site.
 */

type Result = { ok: true } | { ok: false; error: string };

export async function writeSiteReport(siteId: string, month: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  return writeMonthlyReport(String(siteId), String(month), user.name);
}

export async function saveSiteReport(siteId: string, id: string, text: ReportText): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const t = textOf(text);
  if (REPORT_PARTS.some(([k]) => t[k].length > MAX_PART)) return { ok: false, error: `Højst ${MAX_PART} tegn i hver del.` };
  const done = await prisma.siteReport.updateMany({ where: { id: String(id), siteId: String(siteId), status: "kladde" }, data: { text: t, editedByName: user.name } });
  return done.count ? { ok: true } : { ok: false, error: "Rapporten findes ikke, eller den er godkendt." };
}

export async function approveSiteReport(siteId: string, id: string, approve: boolean): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const row = await prisma.siteReport.findFirst({ where: { id: String(id), siteId: String(siteId) }, select: { text: true } });
  if (!row) return { ok: false, error: "Rapporten findes ikke." };
  if (approve && REPORT_PARTS.some(([k]) => !textOf(row.text)[k].trim())) return { ok: false, error: "Alle fire dele skal have tekst." };
  await prisma.siteReport.update({ where: { id: String(id) }, data: approve ? { status: "godkendt", approvedByName: user.name, approvedAt: new Date() } : { status: "kladde", approvedByName: null, approvedAt: null } });
  // The customer's people hear that it is ready (when the team has switched it on). Never fails the approval.
  if (approve) await noticeCustomerOfReport(String(id));
  return { ok: true };
}

export async function writeSiteLaunchReport(siteId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  return writeLaunchReport(String(siteId), user.name);
}

/** The starting point: today's places on Google for the site's search words (the old site's, before the move). Paid per word. */
export async function measureSiteRanks(siteId: string): Promise<{ ok: true; searched: number } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (!dataForSeoReady()) return { ok: false, error: "DataForSEO er ikke sat op (DATAFORSEO_LOGIN og DATAFORSEO_PASSWORD i Vercel)." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { strategy: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  if (!rankWords(site.strategy).length) return { ok: false, error: "Skriv søgeordene under Strategi først." };
  const r = await rankSite(String(siteId));
  if (!r.searched && r.failed) return { ok: false, error: "DataForSEO svarede ikke. Prøv igen om lidt." };
  return { ok: true, searched: r.searched };
}

/** "Mail når rapporten er klar" on or off (lib/sites/report-notice.ts). Admins only. */
export async function setReportMails(siteId: string, on: boolean): Promise<Result> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  const done = await prisma.site.update({ where: { id: String(siteId) }, data: { reportMails: Boolean(on) } }).catch(() => null);
  return done ? { ok: true } : { ok: false, error: "Ukendt hjemmeside." };
}
