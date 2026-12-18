"use client";

import { useContext, useEffect, useState } from "react";
import { backlinksOf, checkBacklink, findBacklinks, setBacklinkState } from "@/lib/actions/site-backlinks";
import { BACKLINK_STATES, STATE_LABEL, type Backlink, type BacklinkPlan, type BacklinkState } from "@/lib/sites/backlinks";
import { MediaContext } from "./media";
import { blueBtn, Group, smallBtn } from "./ui";

const EFFORT = { 1: "Let", 2: "Mellem", 3: "Kræver mere" } as const;
const STATE_COLOR: Record<BacklinkState, string> = { ide: "#8e8e93", kontaktet: "#0071e3", har: "#248a3d", droppet: "#c7c7cc" };

/**
 * Backlinks in "Google og måling": nextviewAI finds places on the web that could link to the customer, with tips and a
 * message to ask with; the team marks each one, and "Tjek" looks for the link on the page. Kept on the site.
 */
export function BacklinksView() {
  const { siteId } = useContext(MediaContext);
  const [plan, setPlan] = useState<BacklinkPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    backlinksOf(siteId)
      .then((p) => live && p && setPlan(p))
      .catch(() => {});
    return () => void (live = false);
  }, [siteId]);

  async function run() {
    setBusy(true);
    setError("");
    const r = await findBacklinks(siteId).catch(() => ({ ok: false as const, error: "Kunne ikke få fat i nextviewAI." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setPlan(r.plan);
  }
  async function act(id: string, f: () => Promise<{ ok: true; plan: BacklinkPlan } | { ok: false; error: string }>) {
    setWorking(id);
    setError("");
    const r = await f().catch(() => ({ ok: false as const, error: "Det lykkedes ikke." }));
    setWorking(null);
    if (!r.ok) return setError(r.error);
    setPlan(r.plan);
  }
  async function copy(i: Backlink) {
    if (!i.ask) return;
    await navigator.clipboard.writeText(i.ask).catch(() => {});
    setCopied(i.id);
    setTimeout(() => setCopied((c) => (c === i.id ? null : c)), 1500);
  }

  const items = plan?.items ?? [];
  const count = (s: BacklinkState) => items.filter((i) => i.state === s).length;
  // The dropped ones last.
  const shown = [...items].sort((a, b) => Number(a.state === "droppet") - Number(b.state === "droppet"));

  return (
    <Group
      title="Backlinks"
      hint="Links fra andre sider er en af de stærkeste grunde til, at Google stoler på en side. nextviewAI søger på nettet efter steder, der kunne linke til kunden, og skriver en besked at spørge med. Adresserne er nogle, den har fundet, aldrig gættet. Koster lidt, hver gang den søger."
    >
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={blueBtn} disabled={busy} onClick={run}>
          {busy ? "nextviewAI søger på nettet…" : plan ? "Find flere" : "Find backlinks med nextviewAI"}
        </button>
        {plan && (
          <span className="text-[12px] text-[#6e6e73]">
            {count("har")} har link, {count("kontaktet")} kontaktet, {count("ide")} idéer. Fundet {new Date(plan.at).toLocaleDateString("da-DK", { day: "numeric", month: "short" })}.
          </span>
        )}
      </div>
      {busy && <p className="text-[12px] text-[#8e8e93]">Det tager et par minutter.</p>}
      {error && <p className="text-[12px] text-[#b3261e]">{error}</p>}
      {plan && plan.tips.length > 0 && (
        <div className="rounded-xl bg-[#f5f5f7] p-3">
          <p className="mb-1 text-[13px] font-semibold">Råd fra nextviewAI til netop denne kunde</p>
          <ul className="ml-4 list-disc space-y-0.5 text-[13px] text-[#3a3a3c]">
            {plan.tips.map((t, n) => (
              <li key={n}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {shown.length > 0 && (
        <ul className="divide-y divide-black/[.06]">
          {shown.map((i) => (
            <li key={i.id} className={`py-2 ${i.state === "droppet" ? "opacity-50" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <button type="button" className="min-w-0 text-left" onClick={() => setOpen(open === i.id ? null : i.id)} aria-expanded={open === i.id}>
                  <span className="block text-[14px] font-medium">{i.name}</span>
                  <span className="block text-[12px] text-[#8e8e93]">
                    {i.kind}, {EFFORT[i.effort]}
                    {i.checkedAt && `, tjekket ${new Date(i.checkedAt).toLocaleDateString("da-DK", { day: "numeric", month: "short" })}: ${i.found ? "linket er der" : "intet link endnu"}`}
                  </span>
                </button>
                <select
                  className="flex-none rounded-full border border-black/10 bg-white px-2 py-1 text-[12px] font-medium"
                  style={{ color: STATE_COLOR[i.state] }}
                  value={i.state}
                  disabled={working === i.id}
                  onChange={(e) => act(i.id, () => setBacklinkState(siteId, i.id, e.target.value))}
                  aria-label={`Status for ${i.name}`}
                >
                  {BACKLINK_STATES.map((s) => (
                    <option key={s} value={s}>
                      {STATE_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              {open === i.id && (
                <div className="mt-2 space-y-2 text-[13px] text-[#3a3a3c]">
                  <p>
                    <b>Hvorfor: </b>
                    {i.why}
                  </p>
                  <p>
                    <b>Sådan: </b>
                    {i.how}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {i.url ? (
                      <a className={smallBtn} href={i.url} target="_blank" rel="noopener noreferrer">
                        Åbn siden
                      </a>
                    ) : (
                      i.search && (
                        <a className={smallBtn} href={`https://www.google.com/search?q=${encodeURIComponent(i.search)}`} target="_blank" rel="noopener noreferrer">
                          Søg: {i.search}
                        </a>
                      )
                    )}
                    {i.url && (
                      <button type="button" className={smallBtn} disabled={working === i.id} onClick={() => act(i.id, () => checkBacklink(siteId, i.id))}>
                        {working === i.id ? "Tjekker…" : "Tjek om linket er der"}
                      </button>
                    )}
                    {i.ask && (
                      <button type="button" className={smallBtn} onClick={() => copy(i)}>
                        {copied === i.id ? "Kopieret" : "Kopiér beskeden"}
                      </button>
                    )}
                  </div>
                  {i.ask && <p className="whitespace-pre-line rounded-lg bg-[#f5f5f7] p-2.5 text-[13px]">{i.ask}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}
