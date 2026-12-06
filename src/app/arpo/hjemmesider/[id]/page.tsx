import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { pagesReady } from "@/lib/cloudflare-pages";
import { SiteEditor } from "./site-editor";

export const metadata = { title: "Hjemmeside" };

/*
 * One website in the Website-builder: the preview (rendered by the engine,
 * exactly what goes live), its versions, the content and publishing.
 */
/** Messages from the site's forms, and page views per page the last 30 days. */
async function numbers(siteId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  return Promise.all([
    prisma.siteLead.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, name: true, email: true, phone: true, company: true, interest: true, message: true, page: true, createdAt: true } }),
    prisma.siteDailyStat.groupBy({ by: ["path"], where: { siteId, day: { gte: since } }, _sum: { views: true }, orderBy: { _sum: { views: "desc" } }, take: 20 }),
  ]);
}

export default async function SitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  if (!(await guardSiteAdmin())) redirect("/arpo");
  const { id } = await params;
  const site = await prisma.site.findUnique({
    where: { id },
    select: { id: true, slug: true, name: true, liveVersion: true, liveAt: true, liveUrl: true, versions: { orderBy: { number: "desc" }, take: 100, select: { number: true, note: true, createdByName: true, createdAt: true, publishedAt: true } } },
  });
  if (!site || !site.versions.length) notFound();
  const wanted = Number((await searchParams).v);
  const shown = site.versions.find((v) => v.number === wanted) ?? site.versions[0];
  const version = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: shown.number } }, select: { content: true } });
  const [leads, stats] = await numbers(id);
  const content = version!.content as { domain: string; pages: { slug: string; title: string; nav?: { label: string } }[] };

  return (
    <div className="space-y-4">
      <Link href="/arpo/hjemmesider" className="text-sm text-slate-500 hover:text-slate-900">
        ← Hjemmesider
      </Link>
      <SiteEditor
        key={shown.number}
        site={{ id: site.id, slug: site.slug, name: site.name, domain: content.domain, liveVersion: site.liveVersion, liveAt: site.liveAt?.toISOString() ?? null, liveUrl: site.liveUrl }}
        versions={site.versions.map((v) => ({ number: v.number, note: v.note, by: v.createdByName, at: v.createdAt.toISOString(), publishedAt: v.publishedAt?.toISOString() ?? null }))}
        shown={shown.number}
        pages={content.pages.map((p) => ({ slug: p.slug, label: p.nav?.label ?? p.title }))}
        json={JSON.stringify(content, null, 2)}
        canPublish={pagesReady()}
        leads={leads.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() }))}
        visits={stats.map((x) => ({ path: x.path, views: x._sum.views ?? 0 }))}
      />
    </div>
  );
}
