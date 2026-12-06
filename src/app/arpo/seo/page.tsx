import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dealName } from "@/lib/labels";
import { auditState } from "@/lib/seo-audit/run";
import type { Scores } from "@/lib/seo-audit/checks";
import { NewAudit } from "./new-audit";
import { ScorePill } from "./score";

export const metadata = { title: "SEO og AI-synlighed" };

/*
 * SEO/GEO analyses (lib/seo-audit): start one for any website - a customer's,
 * a lead's or our own - and see the latest. An analysis on a customer is kept
 * on the customer and can be sent to them or shown in their /kunde.
 */
export default async function SeoPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/arpo");
  const audits = await prisma.seoAudit.findMany({
    orderBy: { createdAt: "desc" },
    take: 60,
    select: { id: true, host: true, status: true, createdAt: true, scores: true, sharedAt: true, sentAt: true, deal: { select: { id: true, companyName: true, displayName: true } }, createdBy: { select: { name: true } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-slate-900">SEO og AI-synlighed</h1>
        <p className="mt-1 text-sm text-slate-500">Hvordan en hjemmeside klarer sig på Google, og om den bliver fundet, når kunder spørger AI.</p>
      </div>

      <NewAudit />

      {audits.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {audits.map((a) => {
              const state = auditState(a);
              const s = a.scores as unknown as Scores | null;
              return (
                <li key={a.id}>
                  <Link href={`/arpo/seo/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="w-12 shrink-0 text-center">{state === "DONE" ? <ScorePill n={s?.total} /> : state === "RUNNING" ? <span className="text-xs text-slate-500">Kører</span> : <span className="text-xs text-rose-600">Fejlede</span>}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{a.host}</div>
                      <div className="truncate text-xs text-slate-500">
                        {[a.deal ? dealName(a.deal) : null, a.createdBy?.name, a.createdAt.toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(", ")}
                      </div>
                    </div>
                    {a.sentAt ? <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 sm:inline">Sendt</span> : a.sharedAt ? <span className="hidden rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 sm:inline">Hos kunden</span> : null}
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
