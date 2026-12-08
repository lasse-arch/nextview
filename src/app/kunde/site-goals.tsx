import { goalNow, goalProgress, goalTitle, type GoalView } from "@/lib/sites/goals-shared";
import { TEXT, type Lang } from "./text";

/*
 * "Det arbejder vi på nu" in /kunde under Statistik: the site's active goals and those reached in the last 90 days,
 * each with how far it has come and the team's line about what we are doing. Read-only; only the customer's own
 * deals' sites reach this (customerSites in page.tsx, lib/sites/goals.ts).
 */

export function SiteGoals({ goals, lang }: { goals: GoalView[]; lang: Lang }) {
  if (!goals.length) return null;
  const t = TEXT[lang].goals;
  const day = (iso: string) => new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "short" });
  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6">
      <h2 className="text-[18px] font-bold tracking-tight">{t.title}</h2>
      <p className="mb-4 mt-0.5 text-[14px] text-[#6e6e73]">{t.lead}</p>
      <ul className="space-y-4">
        {goals.map((g) => {
          const done = g.status === "naaet";
          const pct = goalProgress(g);
          return (
            <li key={g.id} className="space-y-1.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">{goalTitle(g, lang)}</p>
                  <p className="text-[13px] text-[#6e6e73]">{goalNow(g, lang)}</p>
                </div>
                {done ? (
                  <span className="shrink-0 rounded-full bg-[#e9f7ee] px-2 py-0.5 text-[12px] font-semibold text-[#1e7a36]">{g.reachedAt ? t.reachedOn(day(g.reachedAt)) : t.reached}</span>
                ) : (
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#0071e3]">{pct}%</span>
                )}
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#f2f2f7]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={goalTitle(g, lang)}>
                <div className={`h-full rounded-full ${done ? "bg-[#34c759]" : "bg-[#0071e3]"}`} style={{ width: `${Math.max(pct, 3)}%` }} />
              </div>
              {g.note && <p className="text-[14px] leading-snug text-[#1d1d1f]">{g.note}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
