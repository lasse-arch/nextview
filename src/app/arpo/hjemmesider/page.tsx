import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { dealName } from "@/lib/labels";
import { NewSite } from "./new-site";
import type { SiteContent } from "@/lib/sites/content";
import { flowOf, STAGES } from "@/lib/sites/flow";
import { strategyOf } from "@/lib/sites/strategy";
import { approvedDesigns } from "@/lib/sites/design-db";
import { approvedReviews } from "@/lib/sites/review-db";

export const metadata = { title: "Hjemmesider" };

/*
 * Website-builder: the websites on the engine (site-engine/), ours first.
 * Each has versions, a preview that is exactly what goes live, and is
 * published to its own Cloudflare project. Admins only while it is built.
 */
export default async function SitesPage() {
  const user = await guardSiteAdmin();
  if (!user) redirect("/arpo");
  const sites = await prisma.site.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      liveVersion: true,
      liveAt: true,
      strategy: true,
      draft: true,
      draftAt: true,
      deal: { select: { companyName: true, displayName: true } },
      versions: { orderBy: { number: "desc" }, take: 1, select: { number: true, createdAt: true, content: true } },
      updatedAt: true,
    },
  });
  const hasOwn = sites.some((s) => s.slug === "nextview360");
  const [numbers, approved, reviewed] = await Promise.all([lastMonth(sites.filter((s) => s.liveVersion).map((s) => s.id)), approvedDesigns(sites.map((s) => s.id)), approvedReviews(sites.map((s) => s.id))]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-slate-900">Hjemmesider</h1>
        <p className="mt-1 text-sm text-slate-500">Hjemmesider på vores egen motor, bygget i trin fra opstart til udgivelse: hurtige, bygget til Google og AI, og tjekket for AI-look. Se <Link href="/arpo/hjemmesider/drejebog" className="underline">Drejebogen</Link> og <Link href="/arpo/hjemmesider/brancher" className="underline">Brancheprofilerne</Link>.</p>
      </div>

      <NewSite hasOwn={hasOwn} />

      {sites.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {sites.map((s) => {
              const last = s.versions[0];
              const content = (s.draft ?? last?.content) as unknown as SiteContent | null;
              const domain = content?.domain;
              const pages = (content?.pages ?? []).length;
              const n = numbers.get(s.id);
              const flow = content ? flowOf(content, strategyOf(s.strategy), { liveVersion: s.liveVersion, latest: last?.number ?? 0, hasDraft: Boolean(s.draft), own: s.slug === "nextview360", designApproved: approved.has(s.id), siteApproved: reviewed.has(s.id) }) : null;
              return (
                <li key={s.id}>
                  <Link href={`/arpo/hjemmesider/${s.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_260px_auto]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{s.name}</div>
                      <div className="truncate text-xs text-slate-500">
                        {[domain, s.deal ? dealName(s.deal) : "Vores egen", `${pages} ${pages === 1 ? "side" : "sider"}`, last && `version ${last.number}`, s.draftAt && "kladde i gang"].filter(Boolean).join(", ")}
                      </div>
                      {n && (
                        <div className="mt-0.5 text-xs tabular-nums text-slate-700">
                          {n.views.toLocaleString("da-DK")} besøg og {n.leads} {n.leads === 1 ? "henvendelse" : "henvendelser"} de sidste 30 dage
                        </div>
                      )}
                    </div>
                    {flow && <FlowBar current={flow.current} red={flow.red} />}
                    {s.liveVersion ? (
                      <span className="justify-self-end rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Udgivet v{s.liveVersion}</span>
                    ) : (
                      <span className="justify-self-end rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Ikke udgivet</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The last 30 days for the published sites (visits and messages), so the list shows which ones work. */
async function lastMonth(ids: string[]) {
  if (!ids.length) return new Map<string, { views: number; leads: number }>();
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [views, leads] = await Promise.all([
    prisma.siteDailyStat.groupBy({ by: ["siteId"], where: { siteId: { in: ids }, day: { gte: since } }, _sum: { views: true } }),
    prisma.siteLead.groupBy({ by: ["siteId"], where: { siteId: { in: ids }, createdAt: { gte: since } }, _count: { _all: true } }),
  ]);
  return new Map(ids.map((id) => [id, { views: views.find((v) => v.siteId === id)?._sum.views ?? 0, leads: leads.find((l) => l.siteId === id)?._count._all ?? 0 }]));
}

/** Where a site is in the flow: one segment per stage, filled up to the one it's at. */
function FlowBar({ current, red }: { current: string; red: number }) {
  const at = current === "live" ? STAGES.length : STAGES.findIndex(([s]) => s === current);
  const colour = current === "live" ? "#34c759" : "#0071e3";
  const label = current === "live" ? "Live" : `${at + 1}. ${STAGES[at][1]}`;
  return (
    <span className="col-span-2 block sm:col-span-1">
      <span className="flex gap-[3px]">
        {STAGES.map(([s], i) => (
          <i key={s} className="h-[5px] flex-1 rounded-full" style={{ background: i < at || current === "live" ? colour : i === at ? `${colour}66` : "#e5e5ea" }} />
        ))}
      </span>
      <span className="mt-1 block text-[12px] font-medium" style={{ color: colour }}>
        {label}
        {red > 0 && <span className="font-normal text-rose-600">, {red} rødt i særpræg-tjekket</span>}
      </span>
    </span>
  );
}
