"use client";

import { useEffect, useState } from "react";
import { kodePullRequests, writeKode } from "@/lib/actions/kode-agent";
import type { PullRequest } from "@/lib/github";
import type { SiteBlock } from "@/lib/sites/content";
import { Area, Group, input, smallBtn } from "./ui";

/*
 * Kundens egen kode in the Design stage: ask the kode-agent for a component
 * (lib/actions/kode-agent.ts) - by hand, or from a function the design import
 * sorted as "kode" or "motor" - see its pull requests, and put the block on
 * the front page (it shows once the pull request is merged).
 */

export type KodeAsk = { name: string; task: string; kind: "kode" | "motor"; design?: string; title?: string };

const STATE = { open: "Venter på godkendelse", merged: "Godkendt og merget", closed: "Lukket" } as const;

export function KodePanel({ siteId, ask, onBlock }: { siteId: string; ask: KodeAsk | null; onBlock: (b: SiteBlock) => void }) {
  // A function from the design import fills the form (the panel is drawn anew for each, see DesignStage).
  const [name, setName] = useState(ask?.name ?? "");
  const [task, setTask] = useState(ask?.task ?? "");
  const [kind, setKind] = useState<"kode" | "motor">(ask?.kind ?? "kode");
  const [design, setDesign] = useState(ask?.design ?? "");
  const [title, setTitle] = useState(ask?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [made, setMade] = useState<{ name: string; summary: string; notes: string[]; block: SiteBlock; pr: PullRequest | null; file: string; used?: boolean } | null>(null);
  const [prs, setPrs] = useState<{ ready: boolean; list: PullRequest[] } | null>(null);

  const loadPrs = () => kodePullRequests(siteId).then((r) => r.ok && setPrs({ ready: r.ready, list: r.list })).catch(() => {});
  useEffect(() => {
    void loadPrs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  const run = async () => {
    setBusy(true);
    setError("");
    setProblems([]);
    setMade(null);
    try {
      const r = await writeKode(siteId, { name, task, kind, design: design || undefined, title: title || undefined });
      if (r.ok) {
        setMade({ name: r.name, summary: r.summary, notes: r.notes, block: r.block as SiteBlock, pr: r.pr, file: r.file });
        void loadPrs();
      } else {
        setError(r.error);
        setProblems(r.problems ?? []);
      }
    } catch {
      setError("Kunne ikke få fat i kode-agenten. Prøv igen.");
    }
    setBusy(false);
  };

  return (
    <Group title="Kundens egen kode" hint="En funktion, motoren ikke har: kode-agenten skriver den i kundens kode-mappe ud fra jeres beskrivelse og evt. et design fra Claude, tjekker den mod reglerne og laver en pull request. Den kommer først på siden, når en af os har godkendt og merget den.">
      <div className="flex flex-wrap gap-2">
        <input className={`${input} min-w-[160px] flex-1 font-mono text-[13px]`} placeholder="Navn, fx LinjeQuiz" value={name} onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 41))} aria-label="Komponentens navn" />
        <input className={`${input} min-w-[160px] flex-1`} placeholder="Overskrift på siden (valgfri)" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} aria-label="Overskrift" />
        <select className={`${input} w-auto`} value={kind} onChange={(e) => setKind(e.target.value === "motor" ? "motor" : "kode")} aria-label="Slags">
          <option value="kode">Kun til denne kunde</option>
          <option value="motor">Forslag til motoren (alle kunder)</option>
        </select>
      </div>
      <Area value={task} onChange={setTask} rows={4} placeholder="Hvad skal den kunne? Fx: En quiz med 5 spørgsmål, der til sidst foreslår en af skolens linjer, med en knap til linjens side." />
      <Area value={design.length > 3000 ? `${design.slice(0, 3000)}\n… (${Math.round(design.length / 1000)} KB i alt)` : design} onChange={(v) => !v.includes("… (") && setDesign(v)} rows={2} placeholder="Design fra Claude (valgfrit): indsæt HTML eller koden fra artefaktet" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={smallBtn} disabled={busy || !/^[A-Z][A-Za-z0-9]{1,40}$/.test(name) || task.trim().length < 15} onClick={run}>
          {busy ? "Kode-agenten skriver …" : "Lad kode-agenten bygge den"}
        </button>
        {busy && <span className="text-[12px] text-[#8e8e93]">Det tager et par minutter.</span>}
        {!/^[A-Z]/.test(name) && name && <span className="text-[12px] text-[#ff3b30]">Navnet skal starte med stort bogstav.</span>}
      </div>
      {error && (
        <div className="text-[13px] text-[#ff3b30]">
          {error}
          {problems.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {made && (
        <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3 text-[13px]">
          <div className="font-semibold">{made.name}</div>
          <p>{made.summary}</p>
          {made.pr ? (
            <p>
              Pull request:{" "}
              <a className="text-[#0066cc] underline" href={made.pr.url} target="_blank" rel="noopener noreferrer">
                {made.pr.title}
              </a>
            </p>
          ) : null}
          {made.notes.length > 0 && (
            <ul className="list-disc pl-5 text-[#3a3a3c]">
              {made.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          <details>
            <summary className="cursor-pointer text-[12px] text-[#6e6e73]">Se koden</summary>
            <pre className="mt-1 max-h-[320px] overflow-auto rounded-lg bg-white p-2 text-[11px] leading-snug ring-1 ring-black/[.06]">{made.file}</pre>
          </details>
          <button type="button" className={smallBtn} disabled={made.used} onClick={() => (onBlock(made.block), setMade({ ...made, used: true }))}>
            {made.used ? "Lagt nederst på forsiden" : "Læg blokken på forsiden"}
          </button>
          <p className="text-[12px] text-[#8e8e93]">Blokken viser intet, før pull requesten er merget. Dens tekster og tal kan rettes under Indhold.</p>
        </div>
      )}
      {prs && !prs.ready && <p className="text-[12px] text-[#8e8e93]">GitHub er ikke sat op (GITHUB_TOKEN og GITHUB_REPO i Vercel), så kode-agenten viser koden uden at lave en pull request.</p>}
      {prs?.list.length ? (
        <ul className="divide-y divide-black/[.05] text-[13px]">
          {prs.list.map((p) => (
            <li key={p.number} className="flex items-baseline gap-2 py-1.5">
              <a className="min-w-0 flex-1 truncate text-[#0066cc] hover:underline" href={p.url} target="_blank" rel="noopener noreferrer">
                {p.title}
              </a>
              <span className={`text-[12px] ${p.state === "merged" ? "text-[#248a3d]" : p.state === "open" ? "text-[#b25000]" : "text-[#8e8e93]"}`}>{STATE[p.state]}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Group>
  );
}
