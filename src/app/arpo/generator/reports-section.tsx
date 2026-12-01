"use client";

import { useRef, useState, useTransition } from "react";
import { addReport, deleteReport, type ReportRow } from "@/lib/actions/knowledge-reports";
import { Answer } from "./ask-section";

/*
 * Generator → Spørg → Rapporter: give nextviewAI a report or a survey (a link, or the PDF) - it reads it once and keeps
 * the key numbers, which Spørg, the meeting and call briefs and "Spørg videre" then use (lib/knowledge-reports.ts).
 */

export function ReportsSection({ rows: initial, admin }: { rows: ReportRow[]; admin: boolean }) {
  const [rows, setRows] = useState(initial);
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  function add() {
    if (busy || (!url.trim() && !file)) return;
    setNote(null);
    const f = new FormData();
    if (url.trim()) f.set("url", url.trim());
    if (file) f.set("pdf", file);
    start(async () => {
      const r = await addReport(f).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : "Noget gik galt." }));
      if (!r.ok) return setNote({ text: r.error, error: true });
      setUrl("");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setNote({ text: r.partial ? `✓ "${r.title}" er tilføjet - men kun sidens resumé kunne læses. Har I hele rapporten som PDF, så upload den, så får nextviewAI alle tallene.` : `✓ "${r.title}" er læst og tilføjet. nextviewAI bruger den nu.` });
      const { listReports } = await import("@/lib/actions/knowledge-reports");
      setRows((await listReports()).rows);
    });
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">📊 Rapporter</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">Giv nextviewAI rapporter og undersøgelser - fx om hvordan unge vælger efterskole. Den læser dem én gang og bruger tallene i svarene, mødeforberedelserne og opkaldskortene, og nævner rapporten, når den bruger et tal.</p>
      </div>
      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link til rapporten - siden, PDF'en eller et delt Google Drive-link" className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span>eller</span>
          <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:border-slate-400">
            {file ? `📄 ${file.name}` : "Vælg PDF …"}
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <span className="text-[12px] text-slate-400">(kræver rapporten login, så download PDF&apos;en og upload den her)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy || (!url.trim() && !file)} onClick={add} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
            {busy ? "Læser rapporten …" : "Tilføj rapport"}
          </button>
          {busy && <span className="flex items-center gap-2 text-[13px] text-blue-800"><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-300 border-t-blue-700" aria-hidden />nextviewAI læser og skriver noter - op til et par minutter.</span>}
        </div>
        {note && <p className={`text-[13px] ${note.error ? "text-red-700" : "font-medium text-emerald-700"}`}>{note.text}</p>}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">Ingen rapporter endnu.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
          {rows.map((r) => (
            <li key={r.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="min-w-0 flex-1 text-left">
                  <b className="text-[14px] text-slate-900">{r.title}</b>
                  <span className="ml-2 text-[12px] text-slate-500">
                    {[r.publisher, r.year].filter(Boolean).join(", ")}
                    {r.topics ? ` - ${r.topics}` : ""}
                  </span>
                </button>
                {r.url && (
                  <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[12px] text-blue-700 hover:underline">
                    Åbn
                  </a>
                )}
                {(r.mine || admin) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm(`Fjern "${r.title}"? nextviewAI bruger den så ikke længere.`)) return;
                      start(async () => {
                        const x = await deleteReport(r.id);
                        if (x.ok) setRows((rs) => rs.filter((y) => y.id !== r.id));
                        else setNote({ text: x.error ?? "Kunne ikke fjerne den.", error: true });
                      });
                    }}
                    className="text-[12px] text-slate-400 hover:text-red-600"
                  >
                    Fjern
                  </button>
                )}
                <span className="text-slate-400">{open === r.id ? "▾" : "▸"}</span>
              </div>
              {open === r.id && (
                <div className="mt-2 rounded-lg bg-slate-50 p-3">
                  <Answer text={r.notes} />
                  <p className="mt-2 text-[11.5px] text-slate-400">
                    Tilføjet af {r.createdByName ?? "en kollega"} {new Date(r.createdAt).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" })}
                    {r.fileName ? ` - fra ${r.fileName}` : ""}. Noterne er nextviewAI&apos;s - tjek tallene i rapporten, før I citerer dem over for en kunde.
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
