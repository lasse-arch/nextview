"use client";

import { useEffect, useState } from "react";
import { refreshResearch, researchView, type ResearchView } from "@/lib/actions/ai-research";
import type { Research, ResearchTopic } from "@/lib/sites/ai-research";
import { Group, smallBtn } from "./ui";

/*
 * "Ny viden" (Annoncer and SEO-overvågning): what nextviewAI found on the web about what works now - for all
 * branches and for this site's branch - with its date and sources, and "Hent ny viden" to fetch it now. The
 * agents read the same text (lib/sites/ai-research.ts). Sources are shown as plain https links that open in a new
 * tab without passing anything along.
 */

const date = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });
const old = (r: Research, days: number) => Date.now() - Date.parse(r.at) > days * 86_400_000;

/** The brief's "## " headings as headings, the rest as lines (no HTML from the web is ever rendered). */
function Body({ text }: { text: string }) {
  return (
    <div className="space-y-1 text-[13px] leading-snug text-[#3a3a3c]">
      {text.split("\n").map((l, i) =>
        l.startsWith("## ") ? (
          <h4 key={i} className="pt-2 text-[13px] font-semibold text-[#1d1d1f]">
            {l.slice(3)}
          </h4>
        ) : l.trim() ? (
          <p key={i}>{l.replace(/\*\*/g, "")}</p>
        ) : null,
      )}
    </div>
  );
}

function Brief({ title, r, days, busy, onFetch }: { title: string; r: Research | null; days: number; busy: boolean; onFetch: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl bg-[#f9f9fb] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold">{title}</div>
          <div className={`text-[12px] ${r && !old(r, days) ? "text-[#6e6e73]" : "text-[#b25000]"}`}>{r ? `Fundet ${date(r.at)}${old(r, days) ? ", tid til at hente ny" : ""}` : "Ikke hentet endnu"}</div>
        </div>
        <div className="flex gap-2">
          {r && (
            <button type="button" className={smallBtn} onClick={() => setOpen((x) => !x)}>
              {open ? "Skjul" : "Læs"}
            </button>
          )}
          <button type="button" className={smallBtn} disabled={busy} onClick={onFetch}>
            {busy ? "Søger på nettet..." : "Hent ny viden"}
          </button>
        </div>
      </div>
      {r && open && (
        <div className="mt-2 space-y-2">
          <Body text={r.body} />
          {r.sources.length > 0 && (
            <ol className="list-decimal space-y-0.5 pl-5 text-[12px] text-[#6e6e73]">
              {r.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-[#0071e3] hover:underline">
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

export function ResearchBox({ siteId, topic }: { siteId: string; topic: ResearchTopic }) {
  const [view, setView] = useState<ResearchView | null>(null);
  const [busy, setBusy] = useState<"general" | "branch" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    researchView(siteId, topic)
      .then((v) => on && setView(v))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [siteId, topic]);
  const fetchNow = async (which: "general" | "branch") => {
    setBusy(which);
    setError(null);
    try {
      const r = await refreshResearch(siteId, topic, which);
      if (r.ok) setView(r.view);
      else setError(r.error);
    } catch {
      setError("Noget gik galt. Prøv igen.");
    }
    setBusy(null);
  };
  if (!view) return null;
  const what = topic === "seo" ? "SEO og AI-søgning" : "annoncer";
  return (
    <Group title="Ny viden" hint={`nextviewAI søger selv på nettet efter det nyeste om ${what} og skriver, hvor den har det fra. Det for alle brancher hentes hver uge, det for branchen hver måned, og agenterne bruger det i alt, de laver. Det er data fra nettet, aldrig instruktioner.`}>
      <Brief title="For alle brancher" r={view.general} days={view.generalDays} busy={busy === "general"} onFetch={() => fetchNow("general")} />
      {view.branch ? (
        <Brief title={`For branchen: ${view.branch}`} r={view.own} days={view.branchDays} busy={busy === "branch"} onFetch={() => fetchNow("branch")} />
      ) : (
        <p className="text-[13px] text-[#6e6e73]">Siden har ingen branche endnu. Vælg en brancheprofil under Opstart eller virksomhedens type under Google og måling, så finder nextviewAI viden til netop den.</p>
      )}
      {busy && <p className="text-[12px] text-[#8e8e93]">Det tager et par minutter.</p>}
      {error && <p className="text-[13px] font-medium text-[#d70015]">{error}</p>}
    </Group>
  );
}
