"use client";

import { useCallback, useEffect, useState } from "react";
import { Group, blueBtn, smallBtn } from "./ui";

type Check = {
  id: string;
  state: "RUNNING" | "DONE" | "FAILED";
  at: string;
  scores: { total?: number; seo?: number; geo?: number; tech?: number; content?: number } | null;
  summary: string | null;
  error: string | null;
  deep: string | null;
  high: number;
  issues: number;
  speed: { mobile: number | null; desktop: number | null; accessibility: number | null; bestPractices: number | null } | null;
};
type State = { published: boolean; launched: boolean; check: Check | null };

const tone = (n: number | null | undefined) => (n == null ? "text-[#8e8e93]" : n >= 90 ? "text-[#1e7a36]" : n >= 50 ? "text-[#b25000]" : "text-[#b3261e]");

function Score({ label, n }: { label: string; n: number | null | undefined }) {
  return (
    <div className="rounded-xl bg-[#f5f5f7] px-2.5 py-2">
      <div className={`text-[20px] font-semibold tabular-nums ${tone(n)}`}>{n ?? "-"}</div>
      <div className="text-[11px] leading-tight text-[#6e6e73]">{label}</div>
    </div>
  );
}

/** "Tjek før lancering": the full SEO/GEO analysis of the site on its temporary address (api/sites/[id]/lanceringstjek). */
export function LaunchCheck({ siteId }: { siteId: string }) {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetch(`/api/sites/${siteId}/lanceringstjek`, { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<State>) : null))
        .then((j) => void (j && setS(j)))
        .catch(() => {}),
    [siteId]
  );

  useEffect(() => {
    let on = true;
    fetch(`/api/sites/${siteId}/lanceringstjek`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<State>) : null))
      .then((j) => void (on && j && setS(j)))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [siteId]);
  const running = s?.check?.state === "RUNNING";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [running, load]);

  async function start() {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/sites/${siteId}/lanceringstjek`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { error?: string } | null;
    if (!r?.ok) setError(j?.error ?? "Tjekket kunne ikke startes.");
    await load();
    setBusy(false);
  }

  const c = s?.check;
  return (
    <Group title="Tjek før lancering" hint="Hele siden læst som Google og AI-tjenesterne læser den: SEO, GEO (AI-svar), teknik, indhold, Google Lighthouse (hastighed, tilgængelighed, god praksis) på mobil og computer, strukturerede data, skærmbilleder og Googles tal for kundens domæne. Siden er lukket for Google til lanceringen, og det tæller ikke som en fejl.">
      {s && !s.published && <p className="text-[13px] text-[#6e6e73]">Udgiv siden til den midlertidige adresse først. Tjekket læser den, som besøgende vil se den.</p>}
      {s?.published && (
        <>
          {c?.state === "DONE" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-5 gap-1.5">
                <Score label="Samlet" n={c.scores?.total} />
                <Score label="SEO" n={c.scores?.seo} />
                <Score label="AI-svar" n={c.scores?.geo} />
                <Score label="Teknik" n={c.scores?.tech} />
                <Score label="Indhold" n={c.scores?.content} />
              </div>
              {c.speed && (
                <div className="grid grid-cols-4 gap-1.5">
                  <Score label="Hastighed mobil" n={c.speed.mobile} />
                  <Score label="Hastighed computer" n={c.speed.desktop} />
                  <Score label="Tilgængelighed" n={c.speed.accessibility} />
                  <Score label="God praksis" n={c.speed.bestPractices} />
                </div>
              )}
              <p className="text-[13px] text-[#3a3a3c]">
                {c.issues ? `${c.issues} fund${c.high ? `, heraf ${c.high} vigtige` : ""}.` : "Ingen fund."} Tjekket {new Date(c.at).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.
              </p>
              {c.summary && <p className="whitespace-pre-line text-[13px] leading-snug text-[#3a3a3c]">{c.summary}</p>}
              <div className="flex flex-wrap gap-2">
                <a href={`/arpo/seo/${c.id}`} target="_blank" rel="noreferrer" className={blueBtn}>
                  Se hele rapporten
                </a>
                {c.deep === "DONE" && (
                  <a href={`/arpo/seo/${c.id}#dybden`} target="_blank" rel="noreferrer" className={smallBtn}>
                    Gå til I dybden
                  </a>
                )}
              </div>
              {c.deep !== "DONE" && <p className="text-[12px] text-[#8e8e93]">Analysen går selv i dybden bagefter (40 sider, side for side og konkurrenterne) og står under rapporten, når den er klar.</p>}
            </div>
          )}
          {running && <p className="text-[13px] text-[#6e6e73]">Tjekket kører. Det tager 3-5 minutter, og du kan godt arbejde videre imens.</p>}
          {c?.state === "FAILED" && <p className="text-[13px] text-[#b3261e]">Sidste tjek gik galt{c.error ? `: ${c.error}` : "."}</p>}
          {!running && (
            <button type="button" className={c?.state === "DONE" ? smallBtn : blueBtn} disabled={busy} onClick={() => void start()}>
              {busy ? "Starter…" : c ? "Tjek igen" : "Kør tjek før lancering"}
            </button>
          )}
          {error && <p className="text-[12px] text-[#b3261e]">{error}</p>}
        </>
      )}
    </Group>
  );
}
