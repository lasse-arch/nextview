"use client";

import { useRef, useState } from "react";
import type { SiteBlock, SiteTheme } from "@/lib/sites/content";
import { importClaudeDesign, type DesignFeature } from "@/lib/actions/site-import";
import { TEMPLATES } from "@/lib/sites/block-templates";
import { Area, Group, smallBtn } from "./ui";

/*
 * "Importer design fra Claude" in the Design stage: paste the HTML or the
 * code of a page designed in Claude, or pick the file. nextviewAI makes a
 * direction from its colours and fonts, and the engine's own blocks from its
 * sections (lib/actions/site-import.ts). The team adds the direction, and
 * puts the blocks on the front page if it wants to - both go into the draft,
 * where they can be undone.
 */

const MAX = 900_000;

export function DesignImport({ siteId, flush, onTheme, onBlocks, homeBlocks, onAgent }: { siteId: string; flush: () => Promise<void>; onTheme: (t: SiteTheme) => void; onBlocks: (b: SiteBlock[]) => void; homeBlocks: number; /** Hand a function to the kode-agent (KodePanel), with the design. */ onAgent?: (f: DesignFeature, design: string) => void }) {
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [got, setGot] = useState<{ theme: SiteTheme; blocks: SiteBlock[]; check: string[]; dropped: string[]; features: DesignFeature[]; themeAdded?: boolean; blocksUsed?: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const read = async (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (f.size > MAX) return setError("Filen er for stor (højst 900 KB). Fjern indlejrede billeder og prøv igen.");
    setSource(await f.text());
  };
  const run = async () => {
    setBusy(true);
    setError("");
    setGot(null);
    try {
      await flush();
      const r = await importClaudeDesign(siteId, source);
      if (r.ok) setGot(r);
      else setError(r.error);
    } catch {
      setError("Kunne ikke få fat i nextviewAI. Prøv igen.");
    }
    setBusy(false);
  };

  return (
    <Group title="Importer design fra Claude" hint="Har I lavet siden i Claude? Indsæt HTML-filen eller koden fra Claude-artefaktet. Farver, skrift og former bliver en ny retning, og afsnittene bliver motorens egne blokke med designets tekster. Billeder og links udefra kommer ikke med.">
      <Area value={source.length > 4000 ? `${source.slice(0, 4000)}\n… (${Math.round(source.length / 1000)} KB i alt)` : source} onChange={(v) => !v.includes("… (") && setSource(v)} rows={4} placeholder="Indsæt HTML eller kode her" />
      <div className="flex flex-wrap items-center gap-2">
        <input ref={file} type="file" accept=".html,.htm,.jsx,.tsx,.js,.txt" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
        <button type="button" className={smallBtn} onClick={() => file.current?.click()}>
          Vælg fil
        </button>
        <button type="button" className={smallBtn} disabled={busy || source.trim().length < 200} onClick={run}>
          {busy ? "nextviewAI læser designet …" : "Importer"}
        </button>
        {source && !busy && (
          <button type="button" className={smallBtn} onClick={() => (setSource(""), setGot(null))}>
            Ryd
          </button>
        )}
        {busy && <span className="text-[12px] text-[#8e8e93]">Det tager et par minutter.</span>}
      </div>
      {error && <p className="text-[13px] text-[#ff3b30]">{error}</p>}
      {got && (
        <div className="space-y-2">
          <div className="rounded-xl p-3 ring-1 ring-black/[.06]" style={{ background: got.theme.colors.background, color: got.theme.colors.ink }}>
            <div style={{ fontFamily: `"nv ${got.theme.fonts.heading}"`, fontWeight: got.theme.fonts.headingWeight ?? 600, fontSize: 19 }}>{got.theme.name}</div>
            <div className="mt-0.5 text-[12px]" style={{ fontFamily: `"nv ${got.theme.fonts.body}"`, color: got.theme.colors.muted }}>
              {got.theme.fonts.heading} og {got.theme.fonts.body}
            </div>
            <div className="mt-2 flex h-7 overflow-hidden rounded-lg ring-1 ring-black/[.06]">
              {[got.theme.colors.background, got.theme.colors.soft, got.theme.colors.ink, got.theme.colors.accent, got.theme.colors.dark].map((col, i) => (
                <span key={i} className="flex-1" style={{ background: col }} />
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-block px-3 py-1.5 text-[13px] font-medium" style={{ background: got.theme.colors.accent, color: got.theme.colors.accentInk, borderRadius: Math.min(got.theme.radius.button ?? 6, 999) }}>
                Sådan ser en knap ud
              </span>
              <button type="button" className={smallBtn} disabled={got.themeAdded} onClick={() => (onTheme(got.theme), setGot({ ...got, themeAdded: true }))}>
                {got.themeAdded ? "Tilføjet og valgt" : "Tilføj retningen og vælg"}
              </button>
            </div>
          </div>
          {got.blocks.length > 0 && (
            <div className="rounded-xl bg-[#f9f9fb] p-3">
              <div className="text-[13px] font-semibold">{got.blocks.length} blokke til forsiden</div>
              <ol className="mt-1 list-decimal pl-5 text-[13px] text-[#3a3a3c]">
                {got.blocks.map((b, i) => (
                  <li key={i}>
                    {TEMPLATES[b.type]?.name ?? b.type}
                    {typeof b.title === "string" && b.title ? `: ${b.title.replace(/\*/g, "")}` : ""}
                  </li>
                ))}
              </ol>
              <button
                type="button"
                className={`${smallBtn} mt-2`}
                disabled={got.blocksUsed}
                onClick={() => {
                  if (homeBlocks && !window.confirm(`Forsidens ${homeBlocks} blokke bliver erstattet. Det kan fortrydes. Fortsæt?`)) return;
                  onBlocks(got.blocks);
                  setGot({ ...got, blocksUsed: true });
                }}
              >
                {got.blocksUsed ? "Lagt på forsiden" : "Læg blokkene på forsiden"}
              </button>
              <p className="mt-1 text-[12px] text-[#8e8e93]">Billederne er tomme, så kundens egne kan komme på.</p>
            </div>
          )}
          {got.features.length > 0 && <Features list={got.features} onAgent={onAgent ? (f) => onAgent(f, source) : undefined} />}
          {(got.check.length > 0 || got.dropped.length > 0) && (
            <div className="rounded-xl bg-[#fff8e6] p-3 text-[13px] text-[#6b4e00]">
              <div className="font-semibold">Tjek med kunden</div>
              <ul className="mt-1 list-disc pl-5">
                {got.check.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
                {got.dropped.length > 0 && <li>Kunne ikke laves om til motorens blokke: {got.dropped.map((t) => TEMPLATES[t]?.name ?? t).join(", ")}.</li>}
              </ul>
            </div>
          )}
        </div>
      )}
    </Group>
  );
}

const KINDS: { kind: DesignFeature["kind"]; title: string; about: string; tone: string }[] = [
  { kind: "findes", title: "Findes allerede i motoren", about: "Kan bruges med det samme.", tone: "bg-[#e8f8ec] text-[#1d5e2c]" },
  { kind: "kode", title: "Kundens egen kode", about: "Kun denne kunde har brug for det. Bygges i kundens kode-mappe og godkendes af en af os.", tone: "bg-[#e8f1fd] text-[#0b4a8f]" },
  { kind: "motor", title: "Ny funktion i motoren", about: "Andre kunder kan også bruge det. Bygges som en ny blok til alle sider.", tone: "bg-[#f3ecfc] text-[#53288f]" },
];

/** The design's functions, sorted by nextviewAI: what the engine has, what is the customer's own code, and what should become new engine code. */
function Features({ list, onAgent }: { list: DesignFeature[]; onAgent?: (f: DesignFeature) => void }) {
  return (
    <div className="space-y-2">
      <div className="text-[13px] font-semibold">Funktionerne i designet</div>
      {KINDS.map((k) => {
        const items = list.filter((f) => f.kind === k.kind);
        if (!items.length) return null;
        return (
          <div key={k.kind} className={`rounded-xl p-3 text-[13px] ${k.tone}`}>
            <div className="font-semibold">
              {k.title} ({items.length})
            </div>
            <div className="text-[12px] opacity-80">{k.about}</div>
            <ul className="mt-1.5 space-y-1">
              {items.map((f, i) => (
                <li key={i}>
                  <span className="font-medium">{f.part}</span>
                  {f.uses && <span className={k.kind === "kode" ? "font-mono text-[12px]" : ""}>: {f.uses}</span>}
                  <div className="opacity-80">{f.why}</div>
                  {onAgent && f.kind !== "findes" && (
                    <button type="button" className="mt-0.5 text-[12px] font-medium underline" onClick={() => onAgent(f)}>
                      Lad kode-agenten bygge den
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
