"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { discoverTourSites } from "@/lib/actions/tour-scan";
import { useToast } from "@/components/toast";
import { tourSummary, useTourScan } from "./tour-check-ui";

/** Branches to start from - where virtual tours are common. "Overrask mig" finds new ones. */
const IDEAS = ["Efterskoler", "Højskoler", "Friskoler", "Hoteller", "Campingpladser", "Kursuscentre", "Selskabslokaler", "Fitnesscentre", "Museer", "Plejehjem", "Kontorfællesskaber", "Bilforhandlere", "Tandlæger", "Sportshaller"];

/**
 * "Find steder med virtuel rundvisning": nextviewAI searches the web for Danish places that already show a virtual
 * tour (a branche and an area, or new branches by itself), makes them a list under Fundne leads, and the scanner then
 * reads each site to confirm what it has.
 */
export function TourDiscoverSection() {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ listName: string; added: number; known: number; newBranches: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scan = useTourScan();
  const router = useRouter();
  const showToast = useToast();

  function find(q: string) {
    setError(null);
    setResult(null);
    start(async () => {
      const r = await discoverTourSites(q, area).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
      if (!r.ok) return setError(r.error);
      setResult(r);
      showToast(`${r.added} steder lagt i listen "${r.listName}" - tjekker nu deres hjemmesider.`);
      router.refresh();
      await scan.run(r.candidateIds);
      router.refresh();
    });
  }

  const busy = pending || Boolean(scan.progress);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">Find steder med virtuel rundvisning</h2>
      <p className="mt-1 text-xs text-slate-500">
        nextviewAI søger på nettet efter danske steder, der allerede viser en virtuel rundvisning, 360°-tour eller video-rundvisning på deres hjemmeside. De lægges i en ny liste nedenfor, og
        hver hjemmeside bliver tjekket, så I kan se, hvad de har i dag. Hver række får også knappen &quot;Tjek for virtuel rundvisning&quot;, hvis I vil tjekke en liste, I har i forvejen.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && query.trim() && !busy) find(query);
          }}
          placeholder="Branche, fx efterskoler eller selskabslokaler"
          maxLength={120}
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        />
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Område (valgfrit), fx Nordjylland" maxLength={80} className="min-w-0 rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:w-56" />
        <button
          type="button"
          onClick={() => find(query)}
          disabled={busy || !query.trim()}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {pending ? "Søger… (op til 3 min)" : "Find steder"}
        </button>
        <button
          type="button"
          onClick={() => find("")}
          disabled={busy}
          title="nextviewAI finder selv brancher, hvor mange allerede har en virtuel rundvisning"
          className="rounded-md border border-emerald-300 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
        >
          Find nye brancher
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {IDEAS.map((b) => (
          <button key={b} type="button" disabled={busy} onClick={() => setQuery(b)} className={`rounded-full px-2.5 py-0.5 text-xs ring-1 disabled:opacity-50 ${query === b ? "bg-slate-900 text-white ring-slate-900" : "text-slate-600 ring-slate-200 hover:bg-slate-50"}`}>
            {b}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {result && (
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <p>
            <span className="font-medium text-slate-900">{result.added} steder</span> i listen &quot;{result.listName}&quot;{result.known ? `, heraf ${result.known}, der findes som deal` : ""}.{" "}
            {scan.progress ? `Tjekker hjemmesiderne: ${scan.progress[0]} af ${scan.progress[1]}…` : (tourSummary(Object.values(scan.checks)) ?? "")}
          </p>
          {scan.error && <p className="mt-1 text-red-600">{scan.error}</p>}
          {result.newBranches.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span>Brancher med mange tours:</span>
              {result.newBranches.map((b) => (
                <button key={b} type="button" disabled={busy} onClick={() => setQuery(b)} className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-emerald-200 hover:bg-emerald-50 disabled:opacity-50">
                  {b}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
