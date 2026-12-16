"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Kind = "" | "shop" | "noshop";
const KINDS: { v: Kind; label: string }[] = [
  { v: "", label: "Find selv" },
  { v: "shop", label: "Ja" },
  { v: "noshop", label: "Nej" },
];

/** Start an analysis: a website (prefilled from the customer), what the business is, webshop or not, then on to the report while it runs. */
export function NewAudit({ dealId, initialUrl = "", initialQuestion = "", initialKind = null, initialAbout = "", compact = false, label = "Analysér" }: { dealId?: string; initialUrl?: string; initialQuestion?: string; initialKind?: string | null; initialAbout?: string; compact?: boolean; label?: string }) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [question, setQuestion] = useState(initialQuestion);
  const [asking, setAsking] = useState(Boolean(initialQuestion));
  const [kind, setKind] = useState<Kind>(initialKind === "shop" || initialKind === "noshop" ? initialKind : "");
  const [about, setAbout] = useState(initialAbout);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/seo-audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, dealId, question: asking ? question : "", kind, about }) });
      const body = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !body?.id) throw new Error(body?.error ?? "Kunne ikke starte analysen.");
      router.push(`/arpo/seo/${body.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kunne ikke starte analysen.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={start} className={compact ? "" : "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="firma.dk"
          aria-label="Hjemmeside"
          className="block w-full min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] focus:border-slate-900 focus:outline-none"
        />
        <button type="submit" disabled={busy || url.trim().length < 4} className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "Starter…" : label}
        </button>
      </div>
      <textarea
        value={about}
        onChange={(e) => setAbout(e.target.value)}
        maxLength={600}
        rows={2}
        placeholder="Hvad er det for en virksomhed? Fx: Indisk restaurant og takeaway i Aalborg. Bestilling online, ingen webshop."
        aria-label="Hvad er det for en virksomhed?"
        className="mt-2 block w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] focus:border-slate-900 focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600">Webshop:</span>
        <div role="radiogroup" aria-label="Webshop" className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5">
          {KINDS.map((k) => (
            <button
              key={k.v || "auto"}
              type="button"
              role="radio"
              aria-checked={kind === k.v}
              onClick={() => setKind(k.v)}
              className={`rounded-[10px] px-3 py-1 text-sm font-medium ${kind === k.v ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>
      {asking ? (
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={1500}
          rows={3}
          placeholder="Hvad vil I vide? Fx: Han er utilfreds med navigationen i webshoppen. Kan vi gøre en forskel, og hvad kan skalere salget?"
          aria-label="Hvad vil I vide?"
          className="mt-2 block w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] focus:border-slate-900 focus:outline-none"
        />
      ) : (
        <button type="button" onClick={() => setAsking(true)} className="mt-2 text-sm font-medium text-slate-600 hover:text-slate-900">
          + Hvad vil I vide?
        </button>
      )}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
      {!compact && <p className="mt-2 text-xs text-slate-500">Læser op til 20 sider, tager skærmbilleder på mobil og computer, tjekker Google, AI-tjenesterne og en eventuel webshop og søger som en kunde. Derefter går den i dybden: op til 40 sider, konkurrenterne og hvert punkt trin for trin med færdige tekster. Spørgsmålet og svaret på det ses kun af teamet. Tager 5-9 minutter i alt.</p>}
    </form>
  );
}
