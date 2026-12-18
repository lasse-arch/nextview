"use client";

import { useEffect, useRef, useState, useTransition } from "react";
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
export function AuditActions(p: { id: string; url: string; dealId: string | null; dealLabel: string | null; shared: boolean; sentAt: string | null; sentTo: string | null; defaultTo: string; mailApproved: boolean; question: string | null; kind: string | null; about: string | null }) {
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

      {panel === "again" && <NewAudit dealId={p.dealId ?? undefined} initialUrl={p.url} initialQuestion={p.question ?? ""} initialKind={p.kind} initialAbout={p.about ?? ""} compact label="Kør igen" />}
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}

/**
 * The analysis's second half ("i dybden") at the top of the report: running, failed (try again) or done (a link down
 * to it). The server starts it by itself (deep-start.ts); `auto` starts it from here if that didn't happen.
 */
export function DeepCard(p: { id: string; state: "NONE" | "RUNNING" | "DONE" | "FAILED"; error: string | null; finishedAt: string | null; auto?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const begin = () =>
    start(async () => {
      setError(null);
      const res = await fetch(`/api/seo-audit/${p.id}/deep`, { method: "POST" }).catch(() => null);
      const j = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
      if (!res?.ok && res?.status !== 409) setError(j?.error || "Det gik ikke. Prøv igen.");
      router.refresh();
    });
  // Once per page view: the server's claim stops a second start from another tab or the server's own start.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!p.auto || p.state !== "NONE" || autoStarted.current) return;
    autoStarted.current = true;
    begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.auto, p.state]);

  if (p.state === "DONE")
    return (
      <a href="#dybden" className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm hover:border-slate-400">
        <span className="text-slate-700"><span className="font-semibold text-slate-900">Hele analysen er klar.</span> Under rapporten står hvert punkt i dybden med færdige tekster og kode.</span>
        <span className="shrink-0 font-medium text-slate-900">Gå til I dybden ↓</span>
      </a>
    );
  const running = p.state === "RUNNING" || (p.state === "NONE" && p.auto && !error);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {p.state === "RUNNING" && <Poll />}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {running && <span className="mt-0.5 h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900" />}
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">{running ? "Analysen går nu i dybden" : p.state === "FAILED" ? "Dybdedelen blev ikke færdig" : "Dybdedelen mangler"}</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {running
                ? "Flere sider læses, konkurrenterne tjekkes, og nextviewAI går hvert punkt igennem. Det tager 3-5 minutter. Det første står allerede herunder, og siden opdaterer sig selv."
                : p.state === "FAILED"
                  ? `${p.error ?? "Den stoppede undervejs."} Rapporten herunder er klar.`
                  : "Analysen er fra før, hvor dybden kom med automatisk. Hvert punkt trin for trin, side for side, konkurrenterne og flere søgninger."}
            </p>
            {error && <p className="mt-1 text-sm text-rose-600">{error}</p>}
          </div>
        </div>
        {!running && (
          <button type="button" onClick={begin} disabled={pending} className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {p.state === "FAILED" || error ? "Prøv igen" : "Lav den"}
          </button>
        )}
      </div>
    </section>
  );
}

/** Copies a ready text or code block from the extended analysis. */
export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
      onClick={() => navigator.clipboard?.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 1500))).catch(() => {})}
    >
      {done ? "Kopieret" : "Kopiér"}
    </button>
  );
}

/** "Udvidet analyse": started by the team, costs about `price` kr. Shows its state while it runs. */
export function ExtendedCard(p: { id: string; state: "NONE" | "RUNNING" | "DONE" | "FAILED"; error: string | null; price: number; deepReady: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const begin = () =>
    start(async () => {
      setError(null);
      const res = await fetch(`/api/seo-audit/${p.id}/extended`, { method: "POST" }).catch(() => null);
      const j = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
      if (!res?.ok && res?.status !== 409) setError(j?.error || "Det gik ikke. Prøv igen.");
      router.refresh();
    });
  if (p.state === "DONE")
    return (
      <a href="#udvidet" className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm hover:border-slate-400">
        <span className="text-slate-700"><span className="font-semibold text-slate-900">Den udvidede analyse er klar.</span> AI-assistenterne, Trustpilot, hele siden og tillid.</span>
        <span className="shrink-0 font-medium text-slate-900">Gå til Udvidet ↓</span>
      </a>
    );
  const running = p.state === "RUNNING";
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {running && <Poll />}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {running && <span className="mt-0.5 h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900" />}
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">{running ? "Den udvidede analyse kører" : p.state === "FAILED" ? "Den udvidede analyse blev ikke færdig" : "Udvidet analyse"}</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {running
                ? "Spørgsmålene stilles til ChatGPT, Gemini, Claude og Perplexity, Trustpilot hentes, og hele hjemmesiden gennemgås. Det tager 5-15 minutter, og siden opdaterer sig selv."
                : p.state === "FAILED"
                  ? `${p.error ?? "Den stoppede undervejs."}`
                  : "Hvad ChatGPT, Gemini, Claude og Perplexity svarer, når kunderne spørger. Trustpilot, hele hjemmesiden gennemgået (døde links, ens sider, sider Google ikke viser), søgninger hvor to af deres sider konkurrerer, og om siden viser, hvem der står bag."}
            </p>
            {error && <p className="mt-1 text-sm text-rose-600">{error}</p>}
          </div>
        </div>
        {!running && (
          <button type="button" onClick={begin} disabled={pending || !p.deepReady} title={p.deepReady ? undefined : "Vent til analysen er helt færdig"} className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {p.state === "FAILED" || error ? "Prøv igen" : "Lav udvidet analyse"} <span className="font-normal text-white/70">(ca. {p.price} kr.)</span>
          </button>
        )}
      </div>
    </section>
  );
}
