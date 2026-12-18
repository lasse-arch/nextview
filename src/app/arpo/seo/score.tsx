import { scoreTone } from "@/lib/seo-audit/labels";

const TONE = { good: "text-emerald-700 bg-emerald-50", ok: "text-amber-700 bg-amber-50", bad: "text-rose-700 bg-rose-50" } as const;

/** A score 0-100 as a coloured pill (green 80+, amber 55+, red below). */
export function ScorePill({ n, size = "md" }: { n: number | null | undefined; size?: "md" | "lg" }) {
  if (n == null) return <span className="text-slate-400">-</span>;
  return <span className={`inline-flex items-center justify-center rounded-full font-semibold tabular-nums ${TONE[scoreTone(n)]} ${size === "lg" ? "h-12 min-w-12 px-3 text-xl" : "h-7 min-w-9 px-2 text-sm"}`}>{n}</span>;
}

/** Ring colour by score, as on nextview360.dk's SEO page: red under 50, amber under 70, blue under 85, green from 85. */
function ringColor(n: number): string {
  return n < 50 ? "#e05a3f" : n < 70 ? "#f5a524" : n < 85 ? "#2c48c8" : "#1a7f3c";
}

/** One score as a ring (0-100), its label under it. */
export function ScoreRing({ n, label }: { n: number | null | undefined; label: string }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const v = n == null ? 0 : Math.max(0, Math.min(100, n));
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 120 120" className="h-24 w-24 sm:h-28 sm:w-28" role="img" aria-label={`${label}: ${n ?? "ikke målt"} af 100`}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="#d9e1f7" strokeWidth="10" />
        {n != null && v > 0 && (
          <circle cx="60" cy="60" r={R} fill="none" stroke={ringColor(v)} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * C} ${C}`} transform="rotate(-90 60 60)" />
        )}
        <text x="60" y="61" textAnchor="middle" dominantBaseline="central" fontSize="34" fontWeight="700" fill="#0f1b3d">{n ?? "-"}</text>
      </svg>
      <div className="mt-2 text-sm font-semibold text-slate-900 sm:text-base">{label}</div>
    </div>
  );
}

/** The analysis's scores at the top of the report: a ring for each area. */
export function ScoreRings({ items, total }: { items: [string, number | null | undefined][]; total?: number | null }) {
  return (
    <section className="rounded-2xl bg-[#eef2fc] px-4 py-6 sm:px-8 sm:py-8">
      <div className={`grid grid-cols-2 gap-6 ${items.length > 4 ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
        {items.map(([label, n]) => <ScoreRing key={label} n={n} label={label} />)}
      </div>
      <p className="mt-6 text-center text-sm text-slate-500">
        {total != null ? `Samlet ${total} af 100. ` : ""}Et tal for hvert område. Så kan alle se, hvor der er mest at hente.
      </p>
    </section>
  );
}
