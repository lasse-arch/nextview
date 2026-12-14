"use client";

import { useState } from "react";
import { scanLeadSites } from "@/lib/actions/tour-scan";
import type { TourCheck } from "@/lib/tour-scan/scan";
import { STATUS_LABELS, type TourStatus } from "@/lib/tour-scan/detect";

/** Colours per status: our own and others' tours stand out (they know what a tour is worth). */
const TONE: Record<TourStatus, string> = {
  nextview360: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  tour: "bg-violet-50 text-violet-800 ring-violet-200",
  video: "bg-sky-50 text-sky-800 ring-sky-200",
  live: "bg-amber-50 text-amber-800 ring-amber-200",
  mentioned: "bg-orange-50 text-orange-800 ring-orange-200",
  none: "bg-slate-50 text-slate-600 ring-slate-200",
  unchecked: "bg-slate-50 text-slate-500 ring-slate-200",
};

/** One lead's tour status: the label, who made it (linked), and the note - or why it couldn't be read. */
export function TourBadge({ check }: { check: TourCheck }) {
  const href = check.tourUrl && /^https?:\/\//i.test(check.tourUrl) ? check.tourUrl : null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className={`rounded-md px-2 py-0.5 font-medium ring-1 ${TONE[check.status]}`}>{STATUS_LABELS[check.status]}</span>
      {check.platform &&
        (href ? (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-slate-700 underline decoration-dotted hover:text-slate-900">
            {check.platform}
          </a>
        ) : (
          <span className="font-medium text-slate-700">{check.platform}</span>
        ))}
      {!check.platform && href && (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-slate-600 underline decoration-dotted hover:text-slate-900">
          Se siden
        </a>
      )}
      {(check.note || check.error) && <span className="text-slate-500">{check.note ?? check.error}</span>}
    </div>
  );
}

const BATCH = 6;

/** Scans many leads' websites a batch at a time, so the page shows progress and every finished batch at once. */
export function useTourScan() {
  const [checks, setChecks] = useState<Record<string, TourCheck>>({});
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(ids: string[], again = false) {
    if (progress || !ids.length) return;
    setError(null);
    setProgress([0, ids.length]);
    for (let i = 0; i < ids.length; i += BATCH) {
      const r = await scanLeadSites(ids.slice(i, i + BATCH), again).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
      if (!r.ok) {
        setError(r.error);
        break;
      }
      setChecks((prev) => ({ ...prev, ...r.checks }));
      setProgress([Math.min(ids.length, i + BATCH), ids.length]);
    }
    setProgress(null);
  }
  return { checks, progress, error, run };
}

/** "3 med tour, 2 med video ..." for a list. */
export function tourSummary(list: (TourCheck | null | undefined)[]): string | null {
  const done = list.filter((c): c is TourCheck => Boolean(c));
  if (!done.length) return null;
  const n = (s: TourStatus[]) => done.filter((c) => s.includes(c.status)).length;
  const parts = [
    [n(["nextview360"]), "med vores tour"],
    [n(["tour"]), "med en anden tour"],
    [n(["video"]), "med video"],
    [n(["live", "mentioned"]), "nævner rundvisning"],
    [n(["none"]), "uden"],
    [n(["unchecked"]), "kunne ikke læses"],
  ] as const;
  return `Tjekket ${done.length}: ` + parts.filter(([k]) => k > 0).map(([k, t]) => `${k} ${t}`).join(", ");
}
