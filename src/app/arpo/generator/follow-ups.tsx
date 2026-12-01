"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { askFollowUp, listFollowUps } from "@/lib/actions/brief-follow-up";
import type { FollowUp } from "@/lib/brief-follow-up";
import { Answer, SourceList, SourcesUsed } from "./ask-section";

/*
 * "Spørg videre" under a meeting brief or a call card: ask nextviewAI more about the customer - it answers from the
 * brief first and searches the web when it needs to, with its sources marked. The questions stay with the brief, so
 * the team sees them too (lib/brief-follow-up.ts).
 */

const IDEAS: Record<"meeting" | "call", string[]> = {
  meeting: ["Hvem er de i konkurrence med?", "Hvad er elevtallet, og hvor mange har de plads til?", "Hvem bestemmer, og hvem skal ellers med?", "Hvad har de brugt penge på markedsføring på?", "Skriv en opfølgningsmail efter mødet"],
  call: ["Hvem er de i konkurrence med?", "Hvor store er de (ansatte, gæster, elever)?", "Hvem skal jeg spørge efter, og hvad hedder de?", "Hvad poster de om på sociale medier?", "Skriv en kort mail, jeg kan sende efter opkaldet"],
};

export function FollowUps({ kind, briefId }: { kind: "meeting" | "call"; briefId: string }) {
  const [items, setItems] = useState<FollowUp[] | null>(null);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    listFollowUps(kind, briefId).then((r) => live && setItems(r), () => live && setItems([]));
    return () => {
      live = false;
    };
  }, [kind, briefId]);

  function ask(q: string) {
    const text = q.trim();
    if (text.length < 3 || busy) return;
    setError(null);
    setAsking(text);
    setQuestion("");
    start(async () => {
      const r = await askFollowUp(kind, briefId, text).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : "Noget gik galt." }));
      setAsking(null);
      if (r.ok) setItems((xs) => [...(xs ?? []), r.followUp]);
      else {
        setError(r.error);
        setQuestion(text);
      }
    });
  }

  return (
    <section className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
        <span aria-hidden>💬</span> Spørg videre
      </h3>
      {(items ?? []).map((f) => (
        <div key={f.id} className="space-y-2">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 px-3.5 py-2 text-[14px] text-white">{f.question}</p>
          <div className="rounded-2xl rounded-bl-md bg-white p-3.5 ring-1 ring-slate-200">
            <Answer text={f.answer} sources={f.sources} />
            <SourcesUsed text={f.answer} sources={f.sources} />
            <p className="mt-2 text-[11px] text-slate-400">
              Spurgt af {f.createdByName ?? "en kollega"} {new Date(f.createdAt).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" })}
            </p>
            {f.sources.length > 0 && (
              <div className="mt-2">
                <SourceList sources={f.sources} />
              </div>
            )}
          </div>
        </div>
      ))}
      {asking && (
        <div className="space-y-2">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 px-3.5 py-2 text-[14px] text-white">{asking}</p>
          <p className="flex items-center gap-2 rounded-2xl rounded-bl-md bg-white p-3.5 text-[14px] text-slate-600 ring-1 ring-slate-200">
            <span className="h-4 w-4 flex-none animate-spin rounded-full border-2 border-blue-300 border-t-blue-700" aria-hidden />
            Kigger i forberedelsen og søger på nettet … (op til et par minutter)
          </p>
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}
      {!asking && (
        <div className="flex flex-wrap gap-1.5">
          {IDEAS[kind]
            .filter((q) => !(items ?? []).some((f) => f.question === q))
            .map((q) => (
              <button key={q} type="button" disabled={busy} onClick={() => ask(q)} className="rounded-full bg-white px-3 py-1 text-[12.5px] text-slate-700 ring-1 ring-slate-200 hover:ring-blue-400 disabled:opacity-50">
                {q}
              </button>
            ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <input
          ref={input}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={600}
          placeholder="Spørg om noget mere om kunden …"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <button type="submit" disabled={busy || question.trim().length < 3} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
          Spørg
        </button>
      </form>
    </section>
  );
}
