"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { LAUNCH_CHECKS, applyFix, findOnce, fixedNow, locate, type PrelaunchItem, type PrelaunchLevel, type PrelaunchTicks, type PrelaunchView } from "@/lib/sites/prelaunch-shared";
import { tickPrelaunch } from "@/lib/actions/site-prelaunch";
import { ranksMeasured, searchConsoleStatus } from "@/lib/actions/site-seo-watch";
import { measureSiteRanks } from "@/lib/actions/site-report";
import { Intro, type Edit, type Go } from "./stages";
import { blueBtn, Choice, Group, input, smallBtn } from "./ui";
import { keptProposal, ProposalBox, type FixAi } from "./proposal";
import { AltFix } from "./alt-fix";
import type { Strategy } from "@/lib/sites/strategy";

/*
 * "Tjek og ret": the button that reviews the whole unpublished site
 * (lib/sites/prelaunch.ts), its to-do list sorted Skal / Bør / Idéer, and the
 * launch checklist. A suggested wording is only put in by a person's click,
 * and only where the page still says the old wording. Ticks are shared by the
 * team.
 */

const LEVELS: [PrelaunchLevel | "klaret", string][] = [
  ["skal", "Skal rettes"],
  ["boer", "Bør rettes"],
  ["ide", "Idéer"],
  ["klaret", "Klaret"],
];
const AREA: Record<PrelaunchItem["area"], string> = { seo: "SEO", tekst: "Tekst", produkt: "Produkt", teknik: "Teknik" };
const DOT: Record<PrelaunchLevel, string> = { skal: "bg-[#ff3b30]", boer: "bg-[#ff9500]", ide: "bg-[#0071e3]" };
const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const named = (slug: string | null) => (slug == null ? "Hele siden" : slug ? `/${slug}` : "Forsiden");

export function PrelaunchPanel({ siteId, c, s, edit, go, flush, ai }: { siteId: string; c: SiteContent; /** For seeing which points are already fixed in the draft. */ s: Strategy; edit: Edit; go: Go; flush: () => Promise<unknown>; /** nextviewAI, for "Ret med nextviewAI" on each item. */ ai?: FixAi }) {
  const [view, setView] = useState<PrelaunchView | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState<PrelaunchLevel | "klaret">("skal");
  // Points picked with the box, to be fixed together by nextviewAI. Picking never marks a point as fixed.
  const [picked, setPicked] = useState<string[]>([]);
  const [fixingAll, setFixingAll] = useState(false);

  const reload = useCallback(async () => {
    const r = await fetch(`/api/sites/${siteId}/klar`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setView(await r.json());
  }, [siteId]);
  useEffect(() => {
    let live = true;
    fetch(`/api/sites/${siteId}/klar`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: PrelaunchView | null) => void (live && v && setView(v)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [siteId]);
  // Search Console is checked live (not from the last review), so the tick follows the moment access is given.
  const [gsc, setGsc] = useState<Awaited<ReturnType<typeof searchConsoleStatus>> | null>(null);
  const [gscN, setGscN] = useState(0);
  useEffect(() => {
    let live = true;
    searchConsoleStatus(siteId).then(
      (r) => live && setGsc(r),
      () => live && setGsc({ state: "error" }),
    );
    return () => {
      live = false;
    };
  }, [siteId, gscN]);
  // The same for the places on Google: measured once = ticked, whenever it happened.
  const [ranked, setRanked] = useState<boolean | null>(null);
  const [ranking, setRanking] = useState<string | null>(null);
  const rankNow = async () => {
    setRanking("Måler placeringerne… (op til et par minutter)");
    const r = await measureSiteRanks(siteId).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
    if (r.ok) {
      setRanked(true);
      setRanking(`Gemt: ${r.searched} søgeord målt.`);
    } else setRanking(r.error);
  };
  useEffect(() => {
    let live = true;
    ranksMeasured(siteId).then(
      (r) => live && setRanked(r),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [siteId]);
  const running = view?.run?.status === "RUNNING";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void reload(), 5000);
    return () => clearInterval(t);
  }, [running, reload]);

  const start = async (fresh = false) => {
    setStarting(true);
    setError("");
    // The review reads the saved draft, so the last edits are saved first.
    await flush().catch(() => {});
    const r = await fetch(`/api/sites/${siteId}/klar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fresh }) }).catch(() => null);
    const body = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) setError(body.error ?? "Kunne ikke starte gennemgangen.");
    await reload();
    setStarting(false);
  };

  const tick = async (key: string, state: "done" | "skipped" | null) => {
    setView((v) => (v ? { ...v, ticks: withTick(v.ticks, key, state) } : v));
    const res = await tickPrelaunch(siteId, key, state).catch(() => null);
    if (res?.ok) setView((v) => (v ? { ...v, ticks: res.ticks } : v));
    else setError(res && !res.ok ? res.error : "Kunne ikke gemme fluebenet.");
  };

  const run = view?.run ?? null;
  const result = run?.status === "DONE" ? run.result : null;
  const ticks = view?.ticks ?? {};
  // The SEO check's own points are shown live just below (seo-check.tsx), so the review's copy of them is left out.
  const items = useMemo(() => (result?.items ?? []).filter((i) => !i.why.startsWith("Fra SEO-tjekket")), [result]);
  // Points Arpo can see are fixed in the draft now count as Klaret at once - no new review needed.
  const fixed = useMemo(() => fixedNow(c, s, items), [c, s, items]);
  const open = (l: PrelaunchLevel) => items.filter((i) => i.level === l && !ticks[i.key] && !fixed.has(i.key));
  const done = items.filter((i) => ticks[i.key] || fixed.has(i.key));
  const shown = level === "klaret" ? done : open(level);

  return (
    <>
      <Intro>Gennemgå hele siden, før den udgives: Arpo bygger alle sider her (intet kommer på nettet), tjekker dem som Google gør, og nextviewAI læser teksterne mod strategien. Næste gang læser nextviewAI kun de tekster, der er nye eller ændret, så det, I har rettet, ikke bliver rettet igen. Intet rettes af sig selv - I vælger selv, hvilke forslag der skal bruges.</Intro>

      <div className="rounded-2xl bg-[#f5f5f7] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[17px] font-semibold">{running ? "Gennemgår siden…" : result ? `${open("skal").length} skal rettes, ${open("boer").length} bør rettes` : "Ikke gennemgået endnu"}</div>
            <div className="text-[13px] text-[#6e6e73]">
              {running
                ? "Det tager typisk et til tre minutter. Du kan arbejde videre imens."
                : run
                  ? `${run.status === "FAILED" ? "Sidste forsøg gik galt" : `${result?.pages ?? 0} sider gennemgået`} ${when(run.finishedAt ?? run.createdAt)}${run.createdByName ? ` af ${run.createdByName}` : ""}${run.costUsd ? `, kostede $${run.costUsd.toFixed(2)}` : ""}`
                  : "Koster lidt hos nextviewAI pr. gennemgang, afhængigt af hvor meget tekst siden har."}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <button type="button" className={blueBtn} disabled={running || starting} onClick={() => void start()}>
              {running || starting ? "Gennemgår…" : result ? "Gennemgå nye ændringer" : "Gennemgå hele siden"}
            </button>
            {result && !running && !starting && (
              <button type="button" className="text-[12px] text-[#0071e3] hover:underline" onClick={() => void start(true)}>
                Læs alle tekster forfra
              </button>
            )}
          </div>
        </div>
        {run?.status === "FAILED" && run.error && <p className="mt-2 text-[13px] text-[#b3261e]">{run.error}</p>}
        {error && <p className="mt-2 text-[13px] text-[#b3261e]">{error}</p>}
        {result?.summary && <p className="mt-3 text-[14px] leading-snug text-[#1d1d1f]">{result.summary}</p>}
      </div>

      {result && (
        <Group title="Det, der skal gøres" hint="Vælg punkter i boksen og ret dem alle på én gang med nextviewAI, eller ret dem ét ad gangen. Når Arpo kan se, at et punkt er rettet, flytter det selv til Klaret. Ellers markerer I det som klaret. Det deles med resten af teamet.">
          <Choice value={level} onChange={(l) => (setLevel(l), setPicked([]), setFixingAll(false))} options={LEVELS.map(([k, t]) => [k, `${t} (${k === "klaret" ? done.length : open(k).length})`] as const)} />
          {level !== "klaret" && shown.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px]">
              <button type="button" className="font-medium text-[#0071e3]" onClick={() => setPicked(picked.length === shown.length ? [] : shown.map((i) => i.key))}>
                {picked.length === shown.length ? "Fravælg alle" : "Vælg alle"}
              </button>
              <span className="flex-1 text-[#6e6e73]">{picked.length ? `${picked.length} valgt` : "Vælg de punkter, nextviewAI skal rette"}</span>
              {ai && picked.length > 0 && !fixingAll && (
                <button type="button" className={blueBtn} onClick={() => setFixingAll(true)}>
                  Ret {picked.length} valgte med nextviewAI
                </button>
              )}
            </div>
          )}
          {ai && fixingAll && picked.length > 0 && (
            <ProposalBox
              key={picked.join()}
              ai={ai}
              start={requestForMany(items.filter((i) => picked.includes(i.key)), c)}
              onDone={(used) => {
                // Approved: the points nextviewAI was asked to fix are marked as fixed; turned down: nothing changes.
                // One at a time, so no mark is lost when they are saved together.
                const keys = picked;
                if (used) void (async () => { for (const k of keys) await tick(k, "done"); })();
                setPicked([]);
                setFixingAll(false);
              }}
            />
          )}
          {shown.length === 0 && <p className="text-[13px] text-[#6e6e73]">{level === "klaret" ? "Intet er klaret endnu." : "Intet her."}</p>}
          <div className="space-y-3">
            {shown.map((i) => (
              <ItemRow key={i.key} i={i} c={c} fixed={fixed.has(i.key)} tick={ticks[i.key]} onTick={(s) => void tick(i.key, s)} edit={edit} go={go} ai={ai} picked={picked.includes(i.key)} onPick={level === "klaret" ? undefined : (on) => setPicked((p) => (on ? [...p, i.key] : p.filter((k) => k !== i.key)))} />
            ))}
          </div>
        </Group>
      )}

      <Group title="Før og efter lanceringen" hint="Det Arpo selv kan se, er sat flueben ved ud fra den seneste gennemgang. Resten sætter I selv.">
        <div className="space-y-2.5">
          {LAUNCH_CHECKS.map((k) => {
            const auto = k.key === "searchconsole" && gsc && gsc.state !== "error" ? gsc.state === "ok" : k.key === "placeringer" && ranked !== null ? ranked : (result?.auto[k.key] ?? null);
            const t = ticks[`l${k.key}`];
            const ok = auto === true || Boolean(t);
            return (
              <label key={k.key} className="flex items-start gap-2.5 text-[14px] leading-snug">
                <input type="checkbox" className="mt-0.5" checked={ok} disabled={auto === true} onChange={(e) => void tick(`l${k.key}`, e.target.checked ? "done" : null)} />
                <span className="min-w-0">
                  <span className={ok ? "text-[#6e6e73] line-through decoration-[#c7c7cc]" : "font-medium"}>{k.title}</span>
                  <span className="block text-[12px] text-[#6e6e73]">
                    {auto === true ? "Arpo kan se, at det er på plads." : auto === false && !t ? `Arpo kan ikke se det endnu. ${k.how}` : t ? `Sat af ${t.by} ${when(t.at)}.` : k.how}
                    {k.key === "searchconsole" && auto !== true && gsc?.state === "no-access" && (
                      <span className="mt-0.5 block">
                        Arpo leder efter {gsc.host} med {gsc.account}. {gsc.seen.length ? `Arpo kan se: ${gsc.seen.join(", ")}.` : "Arpo kan ikke se nogen ejendomme endnu."}{" "}
                        <button type="button" className="font-medium text-[#0071e3]" onClick={(e) => (e.preventDefault(), setGsc(null), setGscN((n) => n + 1))}>
                          Tjek igen
                        </button>
                      </span>
                    )}
                    {k.key === "placeringer" && auto !== true && (
                      <button type="button" className="mt-0.5 block font-medium text-[#0071e3] disabled:text-[#8e8e93]" disabled={ranking?.startsWith("Måler")} onClick={(e) => (e.preventDefault(), void rankNow())}>
                        Gem placeringerne nu
                      </button>
                    )}
                    {k.key === "placeringer" && ranking && <span className="mt-0.5 block">{ranking}</span>}
                    {k.key === "searchconsole" && gsc?.state === "no-host" && <span className="mt-0.5 block">Siden har intet domæne endnu, så der er intet at forbinde til.</span>}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </Group>
    </>
  );
}

function withTick(ticks: PrelaunchTicks, key: string, state: "done" | "skipped" | null): PrelaunchTicks {
  const next = { ...ticks };
  if (state) next[key] = { by: "dig", at: new Date().toISOString(), ...(state === "skipped" ? { skipped: true } : {}) };
  else delete next[key];
  return next;
}

/** One request for several points at once: each with where it is, and the same rules as for one. */
function requestForMany(list: PrelaunchItem[], c: SiteContent): string {
  return [
    `Lav ét samlet forslag, der retter disse ${list.length} punkter fra gennemgangen før udgivelse:`,
    ...list.map((i, n) => {
      const block = locate(c, i);
      const where = i.page != null ? `/${i.page}${block !== undefined ? `, blok nr. ${block + 1}` : ""}` : "hele siden";
      return `${n + 1}. "${i.title}" (${where}). ${i.why}${i.fix ? ` Forslag fra gennemgangen: skriv "${i.fix.new}" i stedet for "${i.fix.old}".` : ""}`;
    }),
    "Ret kun det, der skal til. Lad alle andre tekster stå, som de er, og bevar **fed** og *kursiv*. Er det et link til en side, der ikke findes, så lad det pege på den side på hjemmesiden, der passer bedst. Kræver et punkt fakta, vi ikke har (en e-mail, et tal, et navn, en juridisk tekst), så lad det punkt være og sig kort, hvad du mangler. Sig til sidst kort, hvad du har ændret pr. punkt.",
  ].join("\n");
}

/** What nextviewAI is asked to do for one item: the finding, where it is, and the team's own words. */
function requestFor(i: PrelaunchItem, c: SiteContent, block: number | undefined, comment: string): string {
  const page = i.page != null ? c.pages.find((p) => p.slug === i.page) : undefined;
  return [
    `Lav et forslag, der retter dette punkt fra gennemgangen før udgivelse: "${i.title}".`,
    `Hvorfor: ${i.why}`,
    page ? `Siden: /${page.slug}${block !== undefined && page.blocks[block] ? `, blok nr. ${block + 1} (${page.blocks[block].type})` : ""}.` : "Det gælder hele siden.",
    i.fix ? `Forslag fra gennemgangen: skriv "${i.fix.new}" i stedet for "${i.fix.old}".` : "",
    comment ? `Teamets kommentar (følg den): ${comment}` : "",
    "Ret kun det, der skal til. Lad alle andre tekster stå, som de er, og bevar **fed** og *kursiv*. Er det et link til en side, der ikke findes, så lad det pege på den side på hjemmesiden, der passer bedst. Kræver det fakta, vi ikke har (en e-mail, et tal, et navn, en juridisk tekst), så find ikke på noget: spørg kort, hvad du mangler. Sig til sidst kort, hvad du har ændret.",
  ]
    .filter(Boolean)
    .join("\n");
}

function ItemRow({ i, c, fixed, tick: ticked, onTick, edit, go, ai, picked, onPick }: { i: PrelaunchItem; c: SiteContent; /** Arpo can see it is fixed in the draft. */ fixed?: boolean; tick?: PrelaunchTicks[string]; onTick: (s: "done" | "skipped" | null) => void; edit: Edit; go: Go; ai?: FixAi; /** Picked to be fixed together; the box only picks, it never marks as fixed. */ picked?: boolean; onPick?: (on: boolean) => void }) {
  const keep = `klar:${i.key}`;
  const tick = ticked ?? (fixed ? { by: "Arpo", at: "" } : undefined);
  // A suggestion made earlier and not yet approved or turned down is shown again.
  const kept = Boolean(ai) && typeof window !== "undefined" && Boolean(ai && keptProposal(ai.siteId, keep));
  const [asking, setAsking] = useState(kept);
  const [comment, setComment] = useState("");
  const [start, setStart] = useState<string | null>(() => (kept ? requestFor(i, c, locate(c, i), "") : null));
  const fix = i.fix && i.page != null ? i.fix : null;
  const still = fix ? Boolean(findOnce(c, i.page!, fix.old)) : false;
  const block = locate(c, i);
  return (
    <div className="flex items-start gap-2.5">
      {onPick && !tick ? <input type="checkbox" className="mt-1" checked={Boolean(picked)} onChange={(e) => onPick(e.target.checked)} aria-label="Vælg punktet" /> : <span className="mt-1 w-[13px] flex-none" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${DOT[i.level]}`} />
          <div className={`text-[14px] font-medium ${tick ? "text-[#6e6e73] line-through decoration-[#c7c7cc]" : ""}`}>{i.title}</div>
        </div>
        <div className="mt-0.5 text-[12px] text-[#6e6e73]">
          {AREA[i.area]}, {named(i.page)}
          {ticked ? `. ${ticked.skipped ? "Sprunget over" : "Klaret"} af ${ticked.by} ${when(ticked.at)}` : fixed ? ". Rettet - Arpo kan se det på siden" : ""}
          {ticked && (
            <button type="button" className="ml-2 font-medium text-[#0071e3]" onClick={() => onTick(null)}>
              Fortryd
            </button>
          )}
        </div>
        <p className="mt-1 text-[13px] leading-snug text-[#3a3a3c]">{i.why}</p>
        {/* Picture descriptions are written right here - nextviewAI can't see the pictures. */}
        {!tick && /^Billeder uden alt-tekst/.test(i.title) && (
          <AltFix
            c={c}
            edit={edit}
            page={/ \d+ sider$/.test(i.title) ? null : i.page}
            none="Alle billeder i indholdet har en beskrivelse nu. Er punktet her stadig, er det designets egne billeder (fx logoer i toppen eller bunden) - sæt flueben, når I har set siden igennem."
          />
        )}
        {fix && !tick && (
          <div className="mt-2 space-y-1.5 rounded-xl bg-[#f5f5f7] p-3 text-[13px] leading-snug">
            <div>
              <span className="text-[#6e6e73]">Nu: </span>
              <span className="break-words">{fix.old}</span>
            </div>
            <div>
              <span className="text-[#6e6e73]">Forslag: </span>
              <span className="break-words font-medium">{fix.new}</span>
            </div>
            {still ? (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  className={blueBtn}
                  onClick={() => {
                    edit((d) => void applyFix(d, i.page!, fix));
                    onTick("done");
                  }}
                >
                  Brug forslaget
                </button>
                <button type="button" className={smallBtn} onClick={() => onTick("skipped")}>
                  Spring over
                </button>
              </div>
            ) : (
              <p className="text-[12px] text-[#6e6e73]">Teksten er ændret siden gennemgangen, så forslaget bruges ikke.</p>
            )}
          </div>
        )}
        {!tick && (ai || i.page != null) && (
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
            {ai && !asking && (
              <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => setAsking(true)}>
                Ret med nextviewAI
              </button>
            )}
            {i.page != null && (
              <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => go("indhold", { page: i.page!, block })}>
                {block !== undefined ? "Vis og ret på siden" : "Åbn siden"}
              </button>
            )}
            <button type="button" className="text-[13px] font-medium text-[#6e6e73] hover:underline" onClick={() => onTick("done")}>
              Markér som klaret
            </button>
          </div>
        )}
        {ai && asking && !tick && (
          <div className="mt-2 space-y-2">
            {start ? (
              <ProposalBox
                key={start}
                ai={ai}
                keep={keep}
                start={start}
                onDone={(used) => {
                  if (used) onTick("done");
                  else {
                    setStart(null);
                    setAsking(false);
                  }
                }}
              />
            ) : (
              <div className="space-y-2 rounded-xl bg-[#f5f8ff] p-3 ring-1 ring-[#0071e3]/15">
                <textarea
                  className={`${input} min-h-[56px] w-full bg-white text-[13px]`}
                  value={comment}
                  maxLength={2000}
                  placeholder="Vil I have noget bestemt? Fx &quot;Lad knappen gå til /book-et-moede&quot;. Tomt = nextviewAI retter det, punktet handler om."
                  onChange={(e) => setComment(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={blueBtn} onClick={() => setStart(requestFor(i, c, block, comment.trim()))}>
                    Lav forslag
                  </button>
                  <button type="button" className={smallBtn} onClick={() => setAsking(false)}>
                    Annullér
                  </button>
                </div>
                <p className="text-[12px] text-[#6e6e73]">Forslaget vises i forhåndsvisningen. Intet ændres, før I godkender, og når I godkender, sættes fluebenet.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
