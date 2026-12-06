import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { pagesReady } from "@/lib/cloudflare-pages";
import type { SiteContent } from "@/lib/sites/content";
import { strategyOf } from "@/lib/sites/strategy";
import { siteFiles } from "@/lib/sites/files";
import { SiteStudio } from "./studio";

export const metadata = { title: "Website-builder" };

/*
 * One website in the Website-builder (studio.tsx): the flow from strategy to
 * publishing, with the work in progress (the draft) or the newest version.
 * Admins only.
 */

/** Messages from the site's forms, and page views per page the last 30 days. */
async function numbers(siteId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  return Promise.all([
    prisma.siteLead.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, name: true, email: true, phone: true, company: true, interest: true, message: true, page: true, createdAt: true } }),
    prisma.siteDailyStat.groupBy({ by: ["path"], where: { siteId, day: { gte: since } }, _sum: { views: true }, orderBy: { _sum: { views: "desc" } }, take: 20 }),
  ]);
}

export default async function SitePage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) redirect("/arpo");
  const { id } = await params;
  const site = await prisma.site.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      liveVersion: true,
      liveAt: true,
      liveUrl: true,
      strategy: true,
      draft: true,
      draftAt: true,
      draftByName: true,
      versions: { orderBy: { number: "desc" }, take: 100, select: { number: true, note: true, createdByName: true, createdAt: true, publishedAt: true } },
    },
  });
  if (!site || !site.versions.length) notFound();
  const newest = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: site.versions[0].number } }, select: { content: true } });
  const [[leads, stats], files] = await Promise.all([numbers(id), siteFiles(id)]);
  const content = (site.draft ?? newest!.content) as unknown as SiteContent;

  return (
    <SiteStudio
      key={`${site.versions[0].number}-${site.draftAt ? "d" : "v"}`}
      site={{ id: site.id, name: site.name, liveVersion: site.liveVersion, liveAt: site.liveAt?.toISOString() ?? null, liveUrl: site.liveUrl }}
      versions={site.versions.map((v) => ({ number: v.number, note: v.note, by: v.createdByName, at: v.createdAt.toISOString(), publishedAt: v.publishedAt?.toISOString() ?? null }))}
      content={content}
      strategy={strategyOf(site.strategy)}
      draft={site.draft && site.draftAt ? { at: site.draftAt.toISOString(), by: site.draftByName } : null}
      canPublish={pagesReady()}
      leads={leads.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() }))}
      visits={stats.map((x) => ({ path: x.path, views: x._sum.views ?? 0 }))}
      files={files}
    />
  );
}
