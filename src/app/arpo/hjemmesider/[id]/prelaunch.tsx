"use client";

import { useCallback, useEffect, useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { LAUNCH_CHECKS, applyFix, blockOf, findOnce, type PrelaunchItem, type PrelaunchLevel, type PrelaunchTicks, type PrelaunchView } from "@/lib/sites/prelaunch-shared";
import { tickPrelaunch } from "@/lib/actions/site-prelaunch";
import { Intro, type Edit, type Go } from "./stages";
import { blueBtn, Choice, Group, smallBtn } from "./ui";

/*
 * "Klar til udgivelse": the button that reviews the whole unpublished site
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

export function PrelaunchPanel({ siteId, c, edit, go, flush }: { siteId: string; c: SiteContent; edit: Edit; go: Go; flush: () => Promise<unknown> }) {
  const [view, setView] = useState<PrelaunchView | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState<PrelaunchLevel | "klaret">("skal");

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
  const running = view?.run?.status === "RUNNING";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void reload(), 5000);
    return () => clearInterval(t);
  }, [running, reload]);

  const start = async () => {
    setStarting(true);
    setError("");
    // The review reads the saved draft, so the last edits are saved first.
    await flush().catch(() => {});
    const r = await fetch(`/api/sites/${siteId}/klar`, { method: "POST" }).catch(() => null);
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
  const items = result?.items ?? [];
  const open = (l: PrelaunchLevel) => items.filter((i) => i.level === l && !ticks[i.key]);
  const done = items.filter((i) => ticks[i.key]);
  const shown = level === "klaret" ? done : open(level);

  return (
    <>
      <Intro>Gennemgå hele siden, før den udgives: Arpo bygger alle sider her (intet kommer på nettet), tjekker dem som Google gør, og nextviewAI læser alle tekster mod strategien. Intet rettes af sig selv - I vælger selv, hvilke forslag der skal bruges.</Intro>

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
          <button type="button" className={blueBtn} disabled={running || starting} onClick={() => void start()}>
            {running || starting ? "Gennemgår…" : result ? "Gennemgå igen" : "Gennemgå hele siden"}
          </button>
        </div>
        {run?.status === "FAILED" && run.error && <p className="mt-2 text-[13px] text-[#b3261e]">{run.error}</p>}
        {error && <p className="mt-2 text-[13px] text-[#b3261e]">{error}</p>}
        {result?.summary && <p className="mt-3 text-[14px] leading-snug text-[#1d1d1f]">{result.summary}</p>}
      </div>

      {result && (
        <Group title="Det, der skal gøres" hint="Sæt flueben, når et punkt er klaret. Fluebenene deles med resten af teamet.">
          <Choice value={level} onChange={setLevel} options={LEVELS.map(([k, t]) => [k, `${t} (${k === "klaret" ? done.length : open(k).length})`] as const)} />
          {shown.length === 0 && <p className="text-[13px] text-[#6e6e73]">{level === "klaret" ? "Intet er sat flueben ved endnu." : "Intet her."}</p>}
          <div className="space-y-3">
            {shown.map((i) => (
              <ItemRow key={i.key} i={i} c={c} tick={ticks[i.key]} onTick={(s) => void tick(i.key, s)} edit={edit} go={go} />
            ))}
          </div>
        </Group>
      )}

      <Group title="Før og efter lanceringen" hint="Det Arpo selv kan se, er sat flueben ved ud fra den seneste gennemgang. Resten sætter I selv.">
        <div className="space-y-2.5">
          {LAUNCH_CHECKS.map((k) => {
            const auto = result?.auto[k.key] ?? null;
            const t = ticks[`l${k.key}`];
            const ok = auto === true || Boolean(t);
            return (
              <label key={k.key} className="flex items-start gap-2.5 text-[14px] leading-snug">
                <input type="checkbox" className="mt-0.5" checked={ok} disabled={auto === true} onChange={(e) => void tick(`l${k.key}`, e.target.checked ? "done" : null)} />
                <span className="min-w-0">
                  <span className={ok ? "text-[#6e6e73] line-through decoration-[#c7c7cc]" : "font-medium"}>{k.title}</span>
                  <span className="block text-[12px] text-[#6e6e73]">
                    {auto === true ? "Arpo kan se, at det er på plads." : auto === false && !t ? `Arpo kan ikke se det endnu. ${k.how}` : t ? `Sat af ${t.by} ${when(t.at)}.` : k.how}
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

function ItemRow({ i, c, tick, onTick, edit, go }: { i: PrelaunchItem; c: SiteContent; tick?: PrelaunchTicks[string]; onTick: (s: "done" | "skipped" | null) => void; edit: Edit; go: Go }) {
  const fix = i.fix && i.page != null ? i.fix : null;
  const still = fix ? Boolean(findOnce(c, i.page!, fix.old)) : false;
  const block = fix && i.page != null ? blockOf(c, i.page, fix.old) : undefined;
  return (
    <div className="flex items-start gap-2.5">
      <input type="checkbox" className="mt-1" checked={Boolean(tick)} onChange={(e) => onTick(e.target.checked ? "done" : null)} aria-label="Klaret" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${DOT[i.level]}`} />
          <div className={`text-[14px] font-medium ${tick ? "text-[#6e6e73] line-through decoration-[#c7c7cc]" : ""}`}>{i.title}</div>
        </div>
        <div className="mt-0.5 text-[12px] text-[#6e6e73]">
          {AREA[i.area]}, {named(i.page)}
          {tick ? `. ${tick.skipped ? "Sprunget over" : "Klaret"} af ${tick.by} ${when(tick.at)}` : ""}
        </div>
        <p className="mt-1 text-[13px] leading-snug text-[#3a3a3c]">{i.why}</p>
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
        {i.page != null && (
          <button type="button" className="mt-1.5 text-[13px] font-medium text-[#0071e3]" onClick={() => go("indhold", { page: i.page!, block })}>
            Vis på siden
          </button>
        )}
      </div>
    </div>
  );
}
