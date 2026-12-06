import Link from "next/link";
import { auditState } from "@/lib/seo-audit/run";
import { NewAudit } from "../../seo/new-audit";
import { ScorePill } from "../../seo/score";

/** SEO og AI-synlighed on the customer: the latest analyses of their website, and a new one. */
export function SeoSection({ dealId, websiteUrl, audits }: { dealId: string; websiteUrl: string | null; audits: { id: string; host: string; status: string; createdAt: Date; scores: unknown; sharedAt: Date | null; sentAt: Date | null }[] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-900">SEO og AI-synlighed</h2>
      <p className="mt-0.5 text-sm text-slate-500">Hvordan deres hjemmeside klarer sig på Google, og om den bliver fundet, når kunder spørger AI.</p>
      {audits.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100">
          {audits.map((a) => {
            const state = auditState(a);
            return (
              <li key={a.id}>
                <Link href={`/arpo/seo/${a.id}`} className="flex items-center gap-3 py-2 hover:bg-slate-50">
                  <span className="w-10 shrink-0 text-center">{state === "DONE" ? <ScorePill n={(a.scores as { total?: number } | null)?.total} /> : <span className={`text-xs ${state === "RUNNING" ? "text-slate-500" : "text-rose-600"}`}>{state === "RUNNING" ? "Kører" : "Fejlede"}</span>}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-900">{a.host}</span>
                  <span className="shrink-0 text-xs text-slate-500">{a.sentAt ? "Sendt, " : a.sharedAt ? "Hos kunden, " : ""}{a.createdAt.toLocaleDateString("da-DK", { day: "numeric", month: "short" })}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3">
        <NewAudit dealId={dealId} initialUrl={websiteUrl ?? ""} compact label={audits.length ? "Ny analyse" : "Analysér"} />
      </div>
    </section>
  );
}
