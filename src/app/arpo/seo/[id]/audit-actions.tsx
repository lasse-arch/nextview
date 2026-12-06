"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteSeoAudit, linkSeoAuditDeal, sendSeoAudit, shareSeoAudit } from "@/lib/actions/seo-audit";
import { findDeals, type DealHit } from "@/lib/actions/deal-search";
import { NewAudit } from "../new-audit";

/** Refreshes the page every few seconds while the analysis runs. */
export function Poll() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

const btn = "rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40";

/** The buttons on a finished analysis: PDF, send, show in /kunde, the customer, run again, delete. */
export function AuditActions(p: { id: string; url: string; dealId: string | null; dealLabel: string | null; shared: boolean; sentAt: string | null; sentTo: string | null; defaultTo: string; mailApproved: boolean; question: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"send" | "deal" | "again" | null>(null);
  const [to, setTo] = useState(p.defaultTo);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<DealHit[]>([]);

  const run = (fn: () => Promise<void>, after?: () => void) =>
    start(async () => {
      setError(null);
      try {
        await fn();
        after?.();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Det gik ikke.");
      }
    });

  useEffect(() => {
    if (panel !== "deal" || q.trim().length < 2) return;
    const t = setTimeout(() => findDeals(q).then(setHits).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, panel]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <a href={`/api/seo-audit/${p.id}/pdf`} className="rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white">Download PDF</a>
        <button type="button" className={btn} onClick={() => setPanel(panel === "send" ? null : "send")} disabled={pending}>Send til kunden</button>
        {p.dealId && (
          <button type="button" className={btn} disabled={pending} onClick={() => run(() => shareSeoAudit(p.id, !p.shared))}>
            {p.shared ? "Skjul i kundeportalen" : "Vis i kundeportalen"}
          </button>
        )}
        <button type="button" className={btn} onClick={() => setPanel(panel === "deal" ? null : "deal")} disabled={pending}>{p.dealId ? "Skift kunde" : "Kobl til kunde"}</button>
        <button type="button" className={btn} onClick={() => setPanel(panel === "again" ? null : "again")} disabled={pending}>Kør igen</button>
        <button type="button" className={`${btn} text-rose-700`} disabled={pending} onClick={() => confirm("Slet analysen? Den forsvinder også fra kundeportalen.") && run(() => deleteSeoAudit(p.id), () => router.push("/arpo/seo"))}>Slet</button>
      </div>
      {(p.sentAt || p.shared) && (
        <p className="text-sm text-slate-500">
          {p.sentAt ? `Sendt til ${p.sentTo} ${new Date(p.sentAt).toLocaleDateString("da-DK", { day: "numeric", month: "short" })}. ` : ""}
          {p.shared ? "Kunden kan se og hente den under Statistik på deres side." : ""}
        </p>
      )}

      {panel === "send" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          {p.mailApproved ? (
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(() => sendSeoAudit(p.id, to), () => setPanel(null)); }}>
              <input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="kunde@firma.dk" className="block w-full min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-[15px]" />
              <button type="submit" disabled={pending || !to} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{pending ? "Sender…" : "Send med PDF"}</button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">Mailen til kunden venter på, at teksten bliver godkendt. Indtil da: download PDF&apos;en og send den selv{p.dealId ? ", eller vis den i kundeportalen" : ""}.</p>
          )}
          {p.mailApproved && !p.dealId && <p className="mt-2 text-xs text-slate-500">Analysen er ikke koblet til en kunde, så den kommer ikke i kundeportalen.</p>}
        </div>
      )}

      {panel === "deal" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg kunde" autoFocus className="block w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-[15px]" />
          <ul className="mt-2 divide-y divide-slate-100">
            {(q.trim().length < 2 ? [] : hits).map((h) => (
              <li key={h.id}>
                <button type="button" className="w-full py-2 text-left text-sm hover:bg-slate-50" onClick={() => run(() => linkSeoAuditDeal(p.id, h.id), () => setPanel(null))}>
                  <span className="font-medium text-slate-900">{h.name}</span> <span className="text-slate-500">{h.sub}</span>
                </button>
              </li>
            ))}
          </ul>
          {p.dealId && <button type="button" className="mt-2 text-sm text-rose-700" onClick={() => run(() => linkSeoAuditDeal(p.id, null), () => setPanel(null))}>Fjern fra {p.dealLabel}</button>}
        </div>
      )}

      {panel === "again" && <NewAudit dealId={p.dealId ?? undefined} initialUrl={p.url} initialQuestion={p.question ?? ""} compact label="Kør igen" />}
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}
