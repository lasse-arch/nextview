import { scoreTone } from "@/lib/seo-audit/labels";

const TONE = { good: "text-emerald-700 bg-emerald-50", ok: "text-amber-700 bg-amber-50", bad: "text-rose-700 bg-rose-50" } as const;

/** A score 0-100 as a coloured pill (green 80+, amber 55+, red below). */
export function ScorePill({ n, size = "md" }: { n: number | null | undefined; size?: "md" | "lg" }) {
  if (n == null) return <span className="text-slate-400">-</span>;
  return <span className={`inline-flex items-center justify-center rounded-full font-semibold tabular-nums ${TONE[scoreTone(n)]} ${size === "lg" ? "h-12 min-w-12 px-3 text-xl" : "h-7 min-w-9 px-2 text-sm"}`}>{n}</span>;
}
