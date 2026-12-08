"use client";

import { useContext, useEffect, useState } from "react";
import { addSiteMemory, forgetSiteMemory, listSiteMemory } from "@/lib/actions/site-memory";
import type { MemoryNote } from "@/lib/sites/ai-memory-shared";
import { MediaContext } from "./media";
import { blueBtn, Group, input, smallBtn } from "./ui";

/**
 * "nextviewAI husker" in Strategi: short notes nextviewAI follows every time it writes for this customer (blocks,
 * design bids, the SEO agent, the reports), and notes for every site. Added here, or from "Skal jeg huske det?".
 */
export function AiMemory() {
  const { siteId } = useContext(MediaContext);
  const [notes, setNotes] = useState<MemoryNote[] | null>(null);
  const [text, setText] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    listSiteMemory(siteId)
      .then((n) => live && setNotes(n))
      .catch(() => live && setNotes([]));
    return () => void (live = false);
  }, [siteId]);
  async function add() {
    setBusy(true);
    setError("");
    const r = await addSiteMemory(siteId, text, shared).catch(() => ({ ok: false as const, error: "Kunne ikke gemme." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setNotes(r.notes);
    setText("");
  }
  const own = notes?.filter((n) => !n.shared) ?? [];
  const all = notes?.filter((n) => n.shared) ?? [];
  const row = (n: MemoryNote) => (
    <li key={n.id} className="flex items-start justify-between gap-3 py-1.5">
      <span className="text-[14px] leading-snug">
        {n.text}
        <span className="block text-[11px] text-[#8e8e93]">{n.createdBy ?? "Ukendt"}, {new Date(n.createdAt).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" })}</span>
      </span>
      <button type="button" className="flex-none text-[12px] text-[#8e8e93] hover:text-[#ff3b30]" onClick={async () => setNotes(await forgetSiteMemory(siteId, n.id))}>
        Glem
      </button>
    </li>
  );
  return (
    <Group title="nextviewAI husker" hint="Korte noter, som nextviewAI følger, hver gang den skriver for kunden: blokke, designbud, SEO-forslag og rapporter. Fx &quot;De siger altid De&quot; eller &quot;Nævn aldrig priser&quot;.">
      {notes === null ? (
        <p className="text-[13px] text-[#8e8e93]">Henter…</p>
      ) : (
        <>
          {own.length > 0 ? <ul className="divide-y divide-black/[.05]">{own.map(row)}</ul> : <p className="text-[13px] text-[#8e8e93]">Intet om denne kunde endnu.</p>}
          {all.length > 0 && (
            <div>
              <p className="mt-1 text-[12px] font-medium text-[#6e6e73]">For alle sider</p>
              <ul className="divide-y divide-black/[.05]">{all.map(row)}</ul>
            </div>
          )}
        </>
      )}
      <div className="space-y-1.5">
        <div className="flex gap-1.5">
          <input className={input} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && !busy && add()} placeholder="Det skal nextviewAI huske" aria-label="Ny note til nextviewAI" />
          <button type="button" className={`${blueBtn} flex-none`} disabled={busy || !text.trim()} onClick={add}>
            Husk
          </button>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-[#3a3a3c]">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          Gælder alle sider
        </label>
        {error && <p className="text-[12px] text-[#b3261e]">{error}</p>}
      </div>
    </Group>
  );
}

/** "Skal jeg huske det?" under Skriv med AI: the team says yes or no to what nextviewAI learned. */
export function AskRemember({ notes }: { notes: { shared: boolean; text: string }[] }) {
  const { siteId } = useContext(MediaContext);
  const [state, setState] = useState<Record<number, string>>({});
  if (!notes.length) return null;
  return (
    <div className="space-y-1.5 rounded-lg bg-white p-2 ring-1 ring-black/[.05]">
      <span className="font-medium">Skal jeg huske det?</span>
      {notes.map((n, i) =>
        state[i] ? (
          <p key={i} className="text-[#6e6e73]">{state[i]}</p>
        ) : (
          <div key={i} className="flex items-start justify-between gap-2">
            <span>
              {n.text}
              {n.shared && <span className="text-[#8e8e93]"> (alle sider)</span>}
            </span>
            <span className="flex flex-none gap-1">
              <button
                type="button"
                className={smallBtn}
                onClick={async () => {
                  const r = await addSiteMemory(siteId, n.text, n.shared).catch(() => ({ ok: false as const, error: "Kunne ikke gemme." }));
                  setState((s) => ({ ...s, [i]: r.ok ? "Husket." : r.error }));
                }}
              >
                Ja
              </button>
              <button type="button" className={smallBtn} onClick={() => setState((s) => ({ ...s, [i]: "Glemt." }))}>
                Nej
              </button>
            </span>
          </div>
        ),
      )}
    </div>
  );
}
