"use client";

import { useContext, useEffect, useState } from "react";
import { findKeywordPlan, keywordPlanOf } from "@/lib/actions/site-keywords";
import type { KeywordPlan, PlanWord } from "@/lib/sites/keyword-plan-shared";
import type { Strategy } from "@/lib/sites/strategy";
import type { EditStrategy } from "./stages";
import { MediaContext } from "./media";
import { blueBtn, Group, input, smallBtn } from "./ui";

const KEYWORDS_MAX = 20;
const fmt = (n: number) => n.toLocaleString("da-DK");

const PARTS = [
  ["beskyt", "Beskyt", "Det, siden allerede findes på i top 3 eller får klik fra. Skal med på den nye side, på samme adresse eller med en omdirigering i flyttelisten.", "#248a3d"],
  ["loeft", "Løft", "Det, siden findes på som nr. 4 til 30, hvor folk søger. En bedre side kan flytte dem op.", "#0071e3"],
  ["nyt", "Nyt", "Det, konkurrenterne findes på i top 10, og kunden slet ikke. Kræver en ny side eller et nyt afsnit.", "#bf5af2"],
] as const;

/**
 * Søgeord i Strategi: Beskyt, Løft og Nyt from the customer's current site, Search Console and the nearest
 * competitors. Fetched on request (it costs a little at DataForSEO) and kept on the site. "+" puts a word in the
 * strategy's search words.
 */
export function KeywordPlanView({ s, set, domain }: { s: Strategy; set: EditStrategy; domain: string }) {
  const { siteId } = useContext(MediaContext);
  const [plan, setPlan] = useState<KeywordPlan | null>(null);
  const [address, setAddress] = useState(domain);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    keywordPlanOf(siteId)
      .then((p) => {
        if (!live || !p) return;
        setPlan(p);
        setAddress(p.domain);
      })
      .catch(() => {});
    return () => void (live = false);
  }, [siteId]);
  async function run() {
    setBusy(true);
    setError("");
    const r = await findKeywordPlan(siteId, address).catch(() => ({ ok: false as const, error: "Kunne ikke spørge Google." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setPlan(r.plan);
  }
  const have = new Set(s.keywords.map((k) => k.trim().toLowerCase()));
  const full = s.keywords.filter((k) => k.trim()).length >= KEYWORDS_MAX;
  const add = (k: string) => set((d) => void (d.keywords = [...d.keywords.filter((x) => x.trim()), k].slice(0, KEYWORDS_MAX)));
  const row = (w: PlanWord, part: string) => {
    const facts = [
      w.position != null ? `nr. ${w.position}` : null,
      w.volume != null ? `${fmt(w.volume)} søg./md.` : null,
      w.clicks != null && w.clicks > 0 ? `${fmt(w.clicks)} klik` : null,
      part === "beskyt" && w.page ? (w.page === "/" ? "forsiden" : w.page) : null,
      w.rivals?.length ? w.rivals.join(", ") : null,
    ].filter(Boolean);
    const inIt = have.has(w.keyword);
    return (
      <li key={w.keyword} className="flex items-center justify-between gap-3 py-1.5">
        <span className="min-w-0">
          <span className="block truncate text-[14px]">{w.keyword}</span>
          <span className="block truncate text-[12px] text-[#8e8e93]">{facts.join(", ")}</span>
        </span>
        {inIt ? (
          <span className="flex-none text-[12px] text-[#8e8e93]">I strategien</span>
        ) : (
          <button type="button" className={`${smallBtn} flex-none`} disabled={full} title={full ? `Strategien har allerede ${KEYWORDS_MAX} søgeord` : undefined} onClick={() => add(w.keyword)}>
            + Tilføj
          </button>
        )}
      </li>
    );
  };
  return (
    <Group title="Søgeord fra Google" hint="Hvad kundens nuværende side findes på, og hvad de nærmeste konkurrenter findes på. Koster et par kroner hos DataForSEO, hver gang det hentes.">
      <div className="flex gap-1.5">
        <input className={input} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="kundens-side.dk" aria-label="Kundens nuværende domæne" />
        <button type="button" className={`${blueBtn} flex-none whitespace-nowrap`} disabled={busy || !address.trim()} onClick={run}>
          {busy ? "Spørger Google…" : plan ? "Hent igen" : "Find søgeord"}
        </button>
      </div>
      {error && <p className="text-[12px] text-[#b3261e]">{error}</p>}
      {plan && (
        <>
          <p className="text-[12px] text-[#6e6e73]">
            {plan.domain}, hentet {new Date(plan.at).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" })}. {plan.console ? "Med klik fra Search Console." : "Uden Search Console."}
            {plan.rivals.length > 0 && ` Konkurrenter: ${plan.rivals.join(", ")}.`}
          </p>
          {PARTS.map(([key, name, about, color]) => {
            const words = plan[key];
            return (
              <div key={key}>
                <p className="text-[14px] font-semibold" style={{ color }}>
                  {name} <span className="font-normal text-[#8e8e93]">({words.length})</span>
                </p>
                <p className="text-[12px] leading-snug text-[#6e6e73]">{about}</p>
                {words.length ? <ul className="divide-y divide-black/[.05]">{words.map((w) => row(w, key))}</ul> : <p className="py-1 text-[13px] text-[#8e8e93]">Ingen.</p>}
              </div>
            );
          })}
          {plan.notes.length > 0 && (
            <ul className="ml-4 list-disc text-[12px] text-[#6e6e73]">
              {plan.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </Group>
  );
}
