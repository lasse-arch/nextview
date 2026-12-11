import { uptimeOf } from "@/lib/sites/uptime";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { pagesReady } from "@/lib/cloudflare-pages";
import type { SiteContent } from "@/lib/sites/content";
import { strategyOf } from "@/lib/sites/strategy";
import { siteFiles } from "@/lib/sites/files";
import { siteResults } from "@/lib/sites/results";
import { OWN_SITE_SLUG, ownFileNote, ownSiteFile } from "@/lib/sites/own-site";
import { OWN_PATCHES, ownPatchNote } from "@/lib/sites/own-patch";
import { siteProfiles } from "@/lib/sites/profiles-db";
import { designOf } from "@/lib/sites/design-db";
import { reviewOf } from "@/lib/sites/review-db";
import { listInspirations } from "@/lib/sites/inspiration-db";
import { watchOf } from "@/lib/sites/seo-watch-db";
import { editsOf } from "@/lib/sites/site-edit-db";
import { textOf, type LaunchNumbers, type ReportNumbers } from "@/lib/sites/report-shared";
import { launchWatchOf } from "@/lib/sites/launch-watch";
import { dataForSeoReady } from "@/lib/dataforseo";
import type { MobileCheckResult } from "@/lib/sites/mobile-check";
import { leadsOfSites } from "@/lib/sites/leads-db";
import { policyUrlForSite, senderForSite } from "@/lib/sites/family-mail";
import { settingsOf, textsOf } from "@/lib/sites/family-mail-text";
import { SiteStudio } from "./studio";

export const metadata = { title: "Website-builder" };
// nextviewAI writing a monthly report (lib/actions/site-report.ts) can take a couple of minutes.
export const maxDuration = 300;

/*
 * One website in the Website-builder (studio.tsx): the flow from strategy to
 * publishing, with the work in progress (the draft) or the newest version.
 * Admins only.
 */

/** The 30-day 404 watch: addresses asked for that the site doesn't have (app/api/sites/[id]/tael), most asked first. */
async function missingOf(siteId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await prisma.siteDailyEvent.groupBy({ by: ["key"], where: { siteId, path: "404", kind: "mangler", day: { gte: since } }, _sum: { count: true }, orderBy: { _sum: { count: "desc" } }, take: 100 });
  return rows.map((r) => ({ path: r.key, count: r._sum.count ?? 0 }));
}


export default async function SitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fane?: string }> }) {
  if (!(await guardSiteAdmin())) redirect("/arpo");
  const { id } = await params;
  const { fane } = await searchParams;
  const site = await prisma.site.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      liveVersion: true,
      liveAt: true,
      liveUrl: true,
      liveIndexable: true,
      strategy: true,
      draft: true,
      draftAt: true,
      draftByName: true,
      dealId: true,
      designToken: true,
      reviewToken: true,
      features: true,
      familyMails: true,
      leadMails: true,
      leadKeepMonths: true,
      leadKeepBy: true,
      leadKeepAt: true,
      reportMails: true,
      mailFrom: true,
      mailDomainStatus: true,
      mailTexts: true,
      visitSettings: true,
      versions: { orderBy: { number: "desc" }, take: 100, select: { number: true, note: true, createdByName: true, createdAt: true, publishedAt: true } },
    },
  });
  if (!site || !site.versions.length) notFound();
  const newest = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: site.versions[0].number } }, select: { content: true } });
  const live = site.liveVersion ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: site.liveVersion } }, select: { content: true } }) : null;
  const [leads, files, results, profiles, missing, design, inspirations, watch, reports, review, edits] = await Promise.all([
    leadsOfSites([id]),
    siteFiles(id),
    live ? siteResults(id, live.content as unknown as SiteContent) : null,
    siteProfiles(),
    missingOf(id),
    designOf(id),
    listInspirations(id),
    watchOf(id),
    prisma.siteReport.findMany({ where: { siteId: id }, orderBy: { month: "desc" }, take: 25, select: { id: true, kind: true, month: true, status: true, text: true, numbers: true, writtenByName: true, editedByName: true, approvedByName: true, approvedAt: true, updatedAt: true } }),
    reviewOf(id),
    editsOf(id),
  ]);
  const launchWatch = await launchWatchOf(id);
  const sender = site.features.includes("besoeg") ? await senderForSite(id) : null;
  const policyUrl = site.features.includes("besoeg") ? await policyUrlForSite(id) : null;
  const check = await prisma.siteMobileCheck.findFirst({ where: { siteId: id }, orderBy: { createdAt: "desc" }, select: { id: true, version: true, status: true, result: true, byName: true, overriddenBy: true, createdAt: true } });
  const row = (r: (typeof reports)[number]) => ({ ...r, text: textOf(r.text), numbers: r.numbers as unknown as ReportNumbers | LaunchNumbers, approvedAt: r.approvedAt?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString() });
  const launchRow = launchWatch.launchDay ? reports.find((r) => r.kind === "lancering" && r.month === launchWatch.launchDay) : undefined;
  const content = (site.draft ?? newest!.content) as unknown as SiteContent;
  // Site #0: a newer content file from development, not brought in yet (lib/sites/own-site.ts).
  const file = site.slug === OWN_SITE_SLUG ? await ownSiteFile() : null;
  // A change from development laid on top of the content as it is (lib/sites/own-patch.ts) - offered before the whole file.
  const patches = site.slug === OWN_SITE_SLUG ? OWN_PATCHES : [];
  const patchDone = patches.length ? await prisma.siteVersion.findMany({ where: { siteId: id, OR: patches.map((p) => ({ note: { startsWith: ownPatchNote(p.tag) } })) }, select: { note: true } }) : [];
  const pending = patches.find((p) => !patchDone.some((v) => v.note?.startsWith(ownPatchNote(p.tag))));
  const ownPatch = pending ? { tag: pending.tag, title: pending.title, changes: pending.changes } : null;
  const newFile = !ownPatch && file && !(await prisma.siteVersion.findFirst({ where: { siteId: id, note: { contains: ownFileNote(file.tag) } }, select: { number: true } })) ? { pages: file.pages } : null;

  return (
    <SiteStudio
      key={`${site.versions[0].number}-${site.draftAt ? "d" : "v"}`}
      site={{ id: site.id, name: site.name, liveVersion: site.liveVersion, liveAt: site.liveAt?.toISOString() ?? null, liveUrl: site.liveUrl, liveIndexable: site.liveIndexable, own: site.slug === OWN_SITE_SLUG, features: site.features, hasDeal: Boolean(site.dealId), leadMails: site.leadMails, leadKeep: { months: site.leadKeepMonths, by: site.leadKeepBy, at: site.leadKeepAt?.toISOString() ?? null }, reportMails: site.reportMails, mail: { on: site.familyMails, from: site.mailFrom, status: site.mailDomainStatus, texts: textsOf(site.mailTexts), settings: settingsOf(site.visitSettings), sender: sender ? { name: sender.fromName, address: sender.fromAddress, own: sender.own } : null, policyUrl } }}
      profiles={profiles}
      missing={missing}
      design={{ ...design, token: site.designToken, hasDeal: Boolean(site.dealId) }}
      review={{ ...review, token: site.reviewToken, hasDeal: Boolean(site.dealId) }}
      inspirations={inspirations}
      versions={site.versions.map((v) => ({ number: v.number, note: v.note, by: v.createdByName, at: v.createdAt.toISOString(), publishedAt: v.publishedAt?.toISOString() ?? null }))}
      content={content}
      strategy={strategyOf(site.strategy)}
      draft={site.draft && site.draftAt ? { at: site.draftAt.toISOString(), by: site.draftByName } : null}
      canPublish={pagesReady()}
      leads={leads}
      results={results}
      openResults={fane === "resultater" && Boolean(results)}
      openTab={fane === "design" || fane === "udgiv" || fane === "gennemsyn" || fane === "henvendelser" || fane === "tilvalg" ? fane : undefined}
      watch={watch}
      openWatch={fane === "overvaagning"}
      reports={reports.filter((r) => r.kind === "maaned").map(row)}
      launchWatch={launchWatch}
      launchReport={launchRow ? row(launchRow) : null}
      rankReady={dataForSeoReady()}
      uptime={site.liveVersion ? await uptimeOf(id) : null}
      mobileCheck={check ? { ...check, result: check.result as unknown as MobileCheckResult, createdAt: check.createdAt.toISOString() } : null}
      openReports={fane === "rapport"}
      edits={edits}
      newFile={newFile}
      ownPatch={ownPatch}
      files={files}
    />
  );
}
