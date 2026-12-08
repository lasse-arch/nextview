"use client";

import { useEffect, useMemo, useState } from "react";
import { languageInfo, translateSite, type LanguageInfo } from "@/lib/actions/site-translate";
import type { SiteContent } from "@/lib/sites/content";
import { Group, Toggle, blueBtn, input, smallBtn } from "./ui";

/*
 * Sprog: the site in more languages (site-engine/src/i18n.ts). Each language is the same site at /<code>/..., with a
 * language switcher and hreflang for Google. nextviewAI translates what is missing, a person reads it here, and the
 * preview's language switcher shows the result. A text without a translation is shown in Danish.
 */

const LANGS = [
  ["en", "Engelsk", "/en"],
  ["de", "Tysk", "/de"],
  ["sv", "Svensk", "/sv"],
  ["no", "Norsk", "/no"],
  ["fr", "Fransk", "/fr"],
  ["es", "Spansk", "/es"],
  ["it", "Italiensk", "/it"],
  ["nl", "Hollandsk", "/nl"],
  ["pl", "Polsk", "/pl"],
  ["fi", "Finsk", "/fi"],
] as const;
type By = "ai" | "deepl";
type L = (typeof LANGS)[number][0];
const nameOf = (l: string) => LANGS.find(([k]) => k === l)?.[1] ?? l;
const SHOW = 40;

export function LanguagesPanel({ siteId, c, edit }: { siteId: string; c: SiteContent; edit: (fn: (d: SiteContent) => void) => void }) {
  const on = (c.languages ?? []) as L[];
  const [open, setOpen] = useState<L | null>(on[0] ?? null);
  const [info, setInfo] = useState<LanguageInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [shown, setShown] = useState(SHOW);
  const [by, setBy] = useState<By>("ai");
  const [page, setPage] = useState("*");
  const json = useMemo(() => JSON.stringify(c), [c]);
  // The site's texts change as it is edited: read them again a moment after the last change.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setTick((n) => n + 1), 1200);
    return () => clearTimeout(t);
  }, [json]);
  useEffect(() => {
    let live = true;
    languageInfo(siteId, json)
      .then((r) => live && setInfo(r))
      .catch(() => {});
    return () => void (live = false);
    // json is read when the tick changes, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, tick]);

  const toggle = (l: L, yes: boolean) => {
    edit((d) => {
      const now = new Set(d.languages ?? []);
      if (yes) now.add(l);
      else now.delete(l);
      d.languages = LANGS.map(([k]) => k).filter((k) => now.has(k));
    });
    if (yes) setOpen(l);
  };
  const setText = (l: L, from: string, to: string) =>
    edit((d) => {
      d.translations ??= {};
      const t = (d.translations[l] ??= {});
      t.texts ??= {};
      if (to.trim()) t.texts[from] = to;
      else delete t.texts[from];
    });
  const setSlug = (l: L, slug: string, to: string) =>
    edit((d) => {
      d.translations ??= {};
      const t = (d.translations[l] ??= {});
      t.slugs ??= {};
      const v = to.toLowerCase().replace(/[^a-z0-9/-]/g, "");
      if (v) t.slugs[slug] = v;
      else delete t.slugs[slug];
    });

  async function translate(l: L, what: "missing" | "all" | { page: string } | { texts: string[] }, tag: string) {
    setBusy(tag);
    setMsg(null);
    const r = await translateSite(siteId, json, l, what, by).catch(() => ({ ok: false as const, error: "Forbindelsen svigtede." }));
    setBusy(null);
    if (!r.ok) return setMsg(r.error);
    edit((d) => {
      d.translations ??= {};
      const t = (d.translations[l] ??= {});
      t.texts = { ...(t.texts ?? {}), ...r.texts };
      t.slugs = { ...(t.slugs ?? {}), ...r.slugs };
    });
    if (typeof what === "object" && "texts" in what) return;
    const who = by === "deepl" ? "DeepL" : "nextviewAI";
    setMsg([r.count ? `${who} har oversat ${r.count} tekster til ${nameOf(l).toLowerCase()}. Læs dem igennem nedenfor og i forhåndsvisningen.` : "Der var ikke noget at oversætte.", r.note].filter(Boolean).join(" "));
  }

  const texts = info?.ok ? info.texts : [];
  const tidy = (l: L) =>
    edit((d) => {
      const t = d.translations?.[l]?.texts;
      if (!t || !info?.ok) return;
      const keep = new Set([...info.texts, ...(info.ui[l] ?? [])]);
      for (const k of Object.keys(t)) if (!keep.has(k)) delete t[k];
    });

  return (
    <Group title="Sprog" hint="Den samme side på flere sprog, med sprogvælger i toppen og hreflang til Google. Hvert sprog får sine egne adresser, fx /en/priser.">
      <div className="grid gap-x-6 sm:grid-cols-2">
        {LANGS.map(([l, name, path]) => (
          <Toggle key={l} on={on.includes(l)} onChange={(v) => toggle(l, v)} title={name} hint={on.includes(l) ? `Ligger på ${path}` : undefined} />
        ))}
      </div>
      {msg && <p className="mt-3 rounded-[10px] bg-[#f2f2f7] px-3 py-2 text-[13px]">{msg}</p>}
      {!info && on.length > 0 && <p className="mt-3 text-[13px] text-[#8e8e93]">Læser sidens tekster …</p>}
      {info && !info.ok && <p className="mt-3 text-[13px] text-[#ff3b30]">{info.error}</p>}
      {info?.ok && on.length > 0 && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {on.map((l) => {
              const have = c.translations?.[l]?.texts ?? {};
              const need = [...texts, ...(info.ui[l] ?? [])];
              const done = need.filter((t) => have[t]?.trim()).length;
              return (
                <button key={l} type="button" onClick={() => (setOpen(l), setShown(SHOW))} className={`rounded-full px-3 py-1 text-[13px] font-medium ${open === l ? "bg-[#1d1d1f] text-white" : "bg-[#f2f2f7] text-[#1d1d1f]"}`}>
                  {nameOf(l)} <span className={open === l ? "text-white/70" : done === need.length ? "text-[#248a3d]" : "text-[#ff9500]"}>{done}/{need.length}</span>
                </button>
              );
            })}
          </div>
          {open && on.includes(open) && (() => {
            const l = open;
            const have = c.translations?.[l]?.texts ?? {};
            const need = [...texts, ...(info.ui[l] ?? [])];
            const scope = page === "*" ? need : (info.pages.find((p) => p.slug === page)?.texts ?? []);
            const missing = scope.filter((t) => !have[t]?.trim());
            const stale = Object.keys(have).filter((k) => !need.includes(k)).length;
            const needle = q.trim().toLowerCase();
            const list = scope.filter((t) => (!onlyMissing || !have[t]?.trim()) && (!needle || t.toLowerCase().includes(needle) || have[t]?.toLowerCase().includes(needle)));
            const who = by === "deepl" ? "DeepL" : "nextviewAI";
            const where = page === "*" ? "hele hjemmesiden" : `siden ${info.pages.find((p) => p.slug === page)?.title ?? ""}`;
            return (
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-[13px]">
                    <span className="mb-1 block text-[#6e6e73]">Oversæt med</span>
                    <select className={input} value={by} onChange={(e) => setBy(e.target.value as By)}>
                      <option value="ai" disabled={!info.ai}>nextviewAI</option>
                      <option value="deepl" disabled={!info.deepl}>DeepL{info.deepl ? "" : " (ikke sat op)"}</option>
                    </select>
                  </label>
                  <label className="text-[13px]">
                    <span className="mb-1 block text-[#6e6e73]">Hvad</span>
                    <select className={input} value={page} onChange={(e) => (setPage(e.target.value), setShown(SHOW))}>
                      <option value="*">Hele hjemmesiden</option>
                      {info.pages.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {p.slug ? `/${p.slug}` : "Forsiden"} ({p.title})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="text-[12px] text-[#8e8e93]">{by === "deepl" ? "DeepL er et oversættelsesprogram: hurtigt, billigt og tæt på den danske tekst. Det laver ikke adresser." : "nextviewAI kender virksomheden og skriver som en tekstforfatter i landet, også titler til Google og adresser."}{!info.deepl && " DeepL kommer med, når en DeepL-nøgle er lagt i Vercel som DEEPL_API_KEY."}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={blueBtn} disabled={busy !== null || !missing.length} onClick={() => translate(l, page === "*" ? "missing" : { page }, `${l}-del`)}>
                    {busy === `${l}-del` ? `${who} oversætter …` : missing.length ? `Oversæt ${missing.length} manglende med ${who}` : `Alt på ${where} er oversat`}
                  </button>
                  {page === "*" && (
                    <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => confirm(`Oversæt alle tekster til ${nameOf(l).toLowerCase()} igen med ${who}? Dine egne rettelser bliver skrevet over.`) && translate(l, "all", `${l}-alt`)}>
                      {busy === `${l}-alt` ? "Oversætter …" : "Oversæt alt igen"}
                    </button>
                  )}
                  {stale > 0 && (
                    <button type="button" className={smallBtn} onClick={() => tidy(l)} title="Oversættelser af tekster, der er ændret eller fjernet siden">
                      Ryd {stale} gamle op
                    </button>
                  )}
                </div>
                <p className="text-[12px] text-[#6e6e73]">Privatlivspolitikken bliver på dansk (det er en juridisk tekst), og Spørg-hjælperen og elevstøtte-beregneren er kun på de danske sider. En tekst uden oversættelse vises på dansk.</p>

                {info.pages.some((p) => p.slug) && (
                  <details className="rounded-[10px] bg-[#f9f9fb] px-3 py-2">
                    <summary className="cursor-pointer text-[13px] font-medium">Adresser på {nameOf(l).toLowerCase()}</summary>
                    <div className="mt-2 space-y-1.5">
                      {info.pages.filter((p) => p.slug).map((p) => (
                        <label key={p.slug} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-[13px]">
                          <span className="truncate text-[#6e6e73]">/{p.slug}</span>
                          <span className="flex items-center gap-1">
                            <span className="text-[#8e8e93]">/{l}/</span>
                            <input className={input} value={c.translations?.[l]?.slugs?.[p.slug] ?? ""} placeholder={p.slug} onChange={(e) => setSlug(l, p.slug, e.target.value)} />
                          </span>
                        </label>
                      ))}
                    </div>
                  </details>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input className={`${input} max-w-[260px]`} placeholder="Søg i teksterne" value={q} onChange={(e) => (setQ(e.target.value), setShown(SHOW))} />
                  <label className="flex items-center gap-1.5 text-[13px]">
                    <input type="checkbox" checked={onlyMissing} onChange={(e) => (setOnlyMissing(e.target.checked), setShown(SHOW))} /> Kun dem der mangler
                  </label>
                </div>
                {list.length === 0 ? (
                  <p className="text-[13px] text-[#8e8e93]">{onlyMissing ? "Ingen tekster mangler." : "Ingen tekster passer til søgningen."}</p>
                ) : (
                  <ul className="space-y-2">
                    {list.slice(0, shown).map((t) => (
                      <li key={t} className="space-y-1 rounded-[10px] bg-[#f9f9fb] p-2.5">
                        <p className="whitespace-pre-line text-[13px] text-[#6e6e73]">{t}</p>
                        <div className="flex items-start gap-1.5">
                          <textarea className={`${input} min-h-[38px] text-[13px]`} rows={Math.min(8, Math.max(1, Math.ceil(t.length / 55)))} value={have[t] ?? ""} placeholder="Ikke oversat (vises på dansk)" onChange={(e) => setText(l, t, e.target.value)} />
                          <button type="button" className={`${smallBtn} mt-1 flex-none`} disabled={busy !== null} title={`Oversæt denne tekst med ${who}`} onClick={() => translate(l, { texts: [t] }, `t:${t}`)}>
                            {busy === `t:${t}` ? "…" : have[t]?.trim() ? "Igen" : "Oversæt"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {list.length > shown && (
                  <button type="button" className={smallBtn} onClick={() => setShown((n) => n + SHOW * 2)}>
                    Vis flere ({list.length - shown})
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </Group>
  );
}
