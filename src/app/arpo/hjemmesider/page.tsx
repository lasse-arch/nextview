import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { dealName } from "@/lib/labels";
import { NewSite } from "./new-site";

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
      deal: { select: { companyName: true, displayName: true } },
      versions: { orderBy: { number: "desc" }, take: 1, select: { number: true, createdAt: true, content: true } },
    },
  });
  const hasOwn = sites.some((s) => s.slug === "nextview360");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-slate-900">Hjemmesider</h1>
        <p className="mt-1 text-sm text-slate-500">Hjemmesider på vores egen motor: hurtige, bygget til Google og AI, med versioner og udgivelse med ét tryk.</p>
      </div>

      <NewSite hasOwn={hasOwn} />

      {sites.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {sites.map((s) => {
              const last = s.versions[0];
              const domain = (last?.content as { domain?: string } | null)?.domain;
              const pages = ((last?.content as { pages?: unknown[] } | null)?.pages ?? []).length;
              return (
                <li key={s.id}>
                  <Link href={`/arpo/hjemmesider/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{s.name}</div>
                      <div className="truncate text-xs text-slate-500">
                        {[domain, s.deal ? dealName(s.deal) : "Vores egen", `${pages} ${pages === 1 ? "side" : "sider"}`, last && `version ${last.number}`].filter(Boolean).join(", ")}
                      </div>
                    </div>
                    {s.liveVersion ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Udgivet v{s.liveVersion}</span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Ikke udgivet</span>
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
