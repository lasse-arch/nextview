"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Start an analysis: a website (prefilled from the customer), then on to the report while it runs. */
export function NewAudit({ dealId, initialUrl = "", initialQuestion = "", compact = false, label = "Analysér" }: { dealId?: string; initialUrl?: string; initialQuestion?: string; compact?: boolean; label?: string }) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [question, setQuestion] = useState(initialQuestion);
  const [asking, setAsking] = useState(Boolean(initialQuestion));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/seo-audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, dealId, question: asking ? question : "" }) });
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
      {!compact && <p className="mt-2 text-xs text-slate-500">Læser op til 20 sider, tager skærmbilleder på mobil og computer, tjekker Google, AI-tjenesterne og en eventuel webshop og søger som en kunde. Spørgsmålet og svaret på det ses kun af teamet. Tager 2-4 minutter.</p>}
    </form>
  );
}
