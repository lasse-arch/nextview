"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { sendBatchForReview } from "@/lib/actions/tour-feedback";
import type { TourRow } from "./tours-list";

/*
 * "Send samlet til gennemgang": several tours for the same customer (e.g. a
 * chain's centers) in one mail, each with its own button - instead of one
 * mail per tour. Only tours that go to the same person can go together.
 */
export function BatchReview({ rows, textApproved }: { rows: TourRow[]; textApproved: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Tours a customer can be sent: tied to a customer, not live, not approved.
  const candidates = useMemo(() => rows.filter((r) => r.dealId && !r.newTour && r.stage !== "live" && !r.approved), [rows]);
  // The tour's own name only where one customer has several tours - otherwise the customer's name says it.
  const several = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of candidates) n.set(r.dealId!, (n.get(r.dealId!) ?? 0) + 1);
    return new Set([...n].filter(([, c]) => c > 1).map(([d]) => d));
  }, [candidates]);
  const to = useMemo(() => candidates.find((r) => picked.has(r.slug))?.reviewTo ?? null, [candidates, picked]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return candidates
      .filter((r) => words.every((w) => `${r.name} ${r.customer ?? ""} ${r.reviewTo ?? ""}`.toLowerCase().includes(w)))
      .sort((a, b) => (a.reviewTo ?? "~").localeCompare(b.reviewTo ?? "~") || (a.customer ?? "").localeCompare(b.customer ?? "", "da"));
  }, [candidates, q]);

  if (!candidates.length) return null;
  const toggle = (slug: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(slug)) n.delete(slug);
      else n.add(slug);
      return n;
    });
  const close = () => {
    setOpen(false);
    setError(null);
    setDone(null);
    setPicked(new Set());
  };
  const send = () =>
    start(async () => {
      setError(null);
      const r = await sendBatchForReview([...picked]);
      if (!r.ok) return setError(r.error);
      setDone(`Sendt: ${r.count} tours i én mail til ${r.to}.`);
      setPicked(new Set());
      router.refresh();
    });

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-white px-4 py-2 text-[14px] font-medium text-[#1d1d1f] ring-1 ring-black/[.08] hover:bg-[#f5f5f7]">
        Send samlet til gennemgang
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center" onClick={close}>
          <div className="flex max-h-[88vh] w-full max-w-lg flex-col gap-3 rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div>
              <h2 className="text-[17px] font-semibold tracking-tight">Send samlet til gennemgang</h2>
              <p className="text-[13px] leading-snug text-[#6e6e73]">
                Vælg tourene til samme kunde. De får én mail med en knap til hver tour, og påmindelser og &quot;rettelser lavet&quot; kommer også samlet. Hver tour godkendes for sig.
              </p>
            </div>
            {!textApproved && <p className="rounded-xl bg-[#fff4e5] px-3 py-2 text-[13px] text-[#8a4b00]">Teksten til den samlede mail venter på godkendelse - indtil da sendes tourene hver for sig fra deres egen side.</p>}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg kunde, tour eller e-mail" className="w-full rounded-[10px] border-0 bg-[#f2f2f7] px-3 py-2 text-[15px] placeholder:text-[#8e8e93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]" />
            <ul className="min-h-0 flex-1 divide-y divide-black/[.05] overflow-y-auto rounded-xl ring-1 ring-black/[.06]">
              {shown.map((r) => {
                const other = Boolean(to && r.reviewTo !== to);
                const blocked = !r.reviewTo || other;
                return (
                  <li key={r.slug}>
                    <label className={`flex items-center gap-3 px-3 py-2.5 ${blocked ? "opacity-45" : "cursor-pointer hover:bg-[#f9f9fb]"}`}>
                      <input type="checkbox" disabled={blocked} checked={picked.has(r.slug)} onChange={() => toggle(r.slug)} className="h-4 w-4 accent-[#0071e3]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium">{r.customer}{several.has(r.dealId!) && <span className="font-normal text-[#6e6e73]"> - {r.name}</span>}</span>
                        <span className="block truncate text-[12px] text-[#8e8e93]">
                          {r.reviewTo ?? "Ingen kontakt-e-mail på dealen"}
                          {r.stage === "gennemgang" && " - sendt før"}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
              {!shown.length && <li className="px-3 py-6 text-center text-[13px] text-[#8e8e93]">Ingen tours matcher.</li>}
            </ul>
            {error && <p className="text-[13px] text-[#ff3b30]">{error}</p>}
            {done && <p className="text-[13px] text-[#248a3d]">{done}</p>}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button type="button" onClick={close} className="rounded-xl px-4 py-2 text-[15px] text-[#0071e3] hover:bg-[#0071e3]/5">
                {done ? "Luk" : "Annullér"}
              </button>
              <button type="button" disabled={pending || picked.size < 2 || !textApproved} onClick={send} className="rounded-xl bg-[#0071e3] px-5 py-2 text-[15px] font-medium text-white disabled:opacity-40">
                {pending ? "Sender…" : picked.size < 2 ? "Vælg mindst to" : `Send ${picked.size} tours til ${to}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
