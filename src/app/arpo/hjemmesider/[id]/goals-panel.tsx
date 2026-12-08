"use client";

import { useState, useTransition } from "react";
import { addSiteGoal, deleteSiteGoal, updateSiteGoal } from "@/lib/actions/site-goals";
import { GOAL_KINDS, goalNow, goalProgress, goalTitle, MAX_GOAL_NOTE, MAX_GOALS, type GoalKind, type GoalView } from "@/lib/sites/goals-shared";
import { Area, blueBtn, Choice, Field, Group, input, smallBtn } from "./ui";

/*
 * "Mål og det vi arbejder på": the site's goals in the SEO watch (lib/sites/goals.ts). The team sets a goal and
 * writes what we are doing about it now; the customer reads the same in /kunde under Statistik. A goal that is
 * reached is marked by itself.
 */

const STATUS: Record<GoalView["status"], [string, string]> = {
  aktiv: ["Aktiv", "bg-[#e8f1fc] text-[#0062c4]"],
  naaet: ["Nået", "bg-[#e9f7ee] text-[#1e7a36]"],
  stoppet: ["Stoppet", "bg-[#f2f2f7] text-[#6e6e73]"],
};

export function GoalBar({ pct, done }: { pct: number; done: boolean }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-[#e9e9eb]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${done ? "bg-[#34c759]" : "bg-[#0071e3]"}`} style={{ width: `${Math.max(pct, 3)}%` }} />
    </div>
  );
}

export function GoalsPanel({ siteId, goals, keywords, reload }: { siteId: string; goals: GoalView[]; keywords: string[]; reload: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const active = goals.filter((g) => g.status === "aktiv").length;

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      after?.();
      await reload();
    });

  return (
    <Group
      title="Mål og det vi arbejder på"
      hint={`Kunden ser de aktive mål og dem, der er nået de sidste 90 dage, i /kunde under Statistik, med linjen om hvad vi gør nu. Placeringer kommer fra den daglige måling på Google, tal fra sidens egen tælling de sidste 30 dage. Højst ${MAX_GOALS} aktive mål.`}
      aside={
        !adding && active < MAX_GOALS ? (
          <button type="button" className={smallBtn} onClick={() => setAdding(true)}>
            Nyt mål
          </button>
        ) : null
      }
    >
      {adding && <NewGoal keywords={keywords} busy={pending} onCancel={() => setAdding(false)} onSave={(g) => run(() => addSiteGoal(siteId, g), () => setAdding(false))} />}
      {!goals.length && !adding && <p className="text-[13px] text-[#8e8e93]">Ingen mål endnu. Sæt et eller to, som kunden kan følge med i, fx top 3 på det vigtigste søgeord eller et antal henvendelser om måneden.</p>}
      {goals.map((g) => (
        <GoalRow key={g.id} g={g} busy={pending} onNote={(note) => run(() => updateSiteGoal(siteId, g.id, { note }))} onStatus={(status) => run(() => updateSiteGoal(siteId, g.id, { status }))} onDelete={() => confirm("Slet målet? Kunden kan så ikke se det mere.") && run(() => deleteSiteGoal(siteId, g.id))} />
      ))}
      {error && <p className="text-[13px] text-[#ff3b30]">{error}</p>}
    </Group>
  );
}

function GoalRow({ g, busy, onNote, onStatus, onDelete }: { g: GoalView; busy: boolean; onNote: (n: string) => void; onStatus: (s: "aktiv" | "stoppet") => void; onDelete: () => void }) {
  const [note, setNote] = useState(g.note);
  const pct = goalProgress(g);
  const [label, cls] = STATUS[g.status];
  return (
    <div className="space-y-1.5 border-t border-black/[.05] pt-2 text-[13px] first:border-0 first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{goalTitle(g)}</div>
          <div className="text-[12px] text-[#6e6e73]">{goalNow(g)}</div>
        </div>
        <span className={`flex-none rounded-full px-1.5 text-[11px] font-semibold ${cls}`}>{label}</span>
      </div>
      {g.status !== "stoppet" && <GoalBar pct={pct} done={g.status === "naaet"} />}
      <Field title="Det arbejder vi på nu" hint="Kunden læser det, som det står.">
        <Area value={note} rows={2} onChange={(v) => setNote(v.slice(0, MAX_GOAL_NOTE))} placeholder="Fx: Vi skriver en ny side om skilsmisse og beder jeres kunder om anmeldelser på Google." />
      </Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={smallBtn} disabled={busy || note.trim() === g.note} onClick={() => onNote(note)}>
          Gem linjen
        </button>
        {g.status === "aktiv" ? (
          <button type="button" className={smallBtn} disabled={busy} onClick={() => onStatus("stoppet")}>
            Stop målet
          </button>
        ) : (
          <button type="button" className={smallBtn} disabled={busy} onClick={() => onStatus("aktiv")}>
            {g.status === "naaet" ? "Følg det igen" : "Start igen"}
          </button>
        )}
        <button type="button" className={`${smallBtn} ml-auto text-[#ff3b30]`} disabled={busy} onClick={onDelete}>
          Slet
        </button>
      </div>
    </div>
  );
}

function NewGoal({ keywords, busy, onCancel, onSave }: { keywords: string[]; busy: boolean; onCancel: () => void; onSave: (g: { kind: GoalKind; query?: string; target: number; note: string }) => void }) {
  const [kind, setKind] = useState<GoalKind>(keywords.length ? "placering" : "henvendelser");
  const [query, setQuery] = useState(keywords[0] ?? "");
  const [target, setTarget] = useState("3");
  const [note, setNote] = useState("");
  const kinds = GOAL_KINDS.filter(([k]) => k !== "placering" || keywords.length);
  return (
    <div className="space-y-2 rounded-xl bg-[#f5f5f7] p-3">
      <Field title="Slags mål">
        <Choice value={kind} options={kinds} onChange={(k) => (setKind(k), setTarget(k === "placering" ? "3" : ""))} />
      </Field>
      {kind === "placering" && (
        <Field title="Søgeord" hint="Fra strategiens søgeord, som måles hver dag.">
          <select className={input} value={query} onChange={(e) => setQuery(e.target.value)}>
            {keywords.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
      )}
      <Field title={kind === "placering" ? "Placering at nå (1-30)" : "Antal på 30 dage"}>
        <input className={input} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 7))} />
      </Field>
      <Field title="Det arbejder vi på nu" hint="Kunden læser det, som det står.">
        <Area value={note} rows={2} onChange={(v) => setNote(v.slice(0, MAX_GOAL_NOTE))} />
      </Field>
      <div className="flex gap-2">
        <button type="button" className={blueBtn} disabled={busy || !target || (kind === "placering" && !query)} onClick={() => onSave({ kind, query: kind === "placering" ? query : undefined, target: Number(target), note })}>
          {busy ? "Gemmer …" : "Sæt målet"}
        </button>
        <button type="button" className={smallBtn} onClick={onCancel}>
          Fortryd
        </button>
      </div>
    </div>
  );
}
