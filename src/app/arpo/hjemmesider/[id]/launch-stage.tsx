"use client";

import { useRouter } from "next/navigation";
import { LaunchCheck } from "./launch-check";
import { useState, useTransition } from "react";
import { oldSitePaths } from "@/lib/actions/site-launch";
import { measureSiteRanks, writeSiteLaunchReport } from "@/lib/actions/site-report";
import type { LaunchWatchView } from "@/lib/sites/launch-watch";
import { isLaunch, LAUNCH_REPORT_DAY, WATCH_DAYS, type LaunchNumbers } from "@/lib/sites/report-shared";
import { ReportWork, type SiteReportRow } from "./monthly-report";
import { DomainPanel } from "./domain-panel";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { LAUNCH_CHECKLIST } from "@/lib/sites/profiles";
import type { Strategy } from "@/lib/sites/strategy";
import type { Edit, EditStrategy } from "./stages";
import { Intro } from "./stages";
import { Group, IconBtn, ICONS, input, smallBtn } from "./ui";

/*
 * The last stage, Flytning og lancering: the moving list (every address of
 * the old site and where it goes now - published as 301 redirects, so the
 * rankings and old links come along), the 30-day 404 watch (addresses
 * visitors asked for that the new site doesn't have, counted by the
 * not-found page), the places on Google before and after the move (the
 * starting point is measured before the domain moves; a fall rings the bell -
 * lib/sites/launch-watch.ts), the before-and-after report a month after, and
 * the launch checklist: before, on the day and the first 30 days.
 */

export type Missing = { path: string; count: number };
type Redirect = { from: string; to: string };

const clean = (s: string) => s.trim().replace(/[^A-Za-z0-9\-._~%/#?=&:]/g, "");
const fold = (s: string) => {
  let t = s;
  try {
    t = decodeURIComponent(s);
  } catch {}
  return t.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
};
/** The words in an address or a title, without file endings, numbers and the small words. */
const SMALL = new Set(["og", "os", "vores", "jer", "jeres", "i", "på", "pa", "til", "for", "med", "af", "en", "et", "den", "det", "de", "vi", "om", "the", "and", "of", "index", "html", "htm", "php", "asp", "aspx", "side", "page", "da", "dk", "en-gb"]);
const wordsOf = (s: string) =>
  fold(s)
    .replace(/\.(html?|php|aspx?)$/i, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !/^\d+$/.test(w) && !SMALL.has(w));

/**
 * Where an old address most likely belongs: the new page whose address, menu name and title share the most words with
 * it (and its title on the old site, when we have it) - a word's start counts too, so "priser" finds "pris". Else the
 * front page.
 */
function guess(c: SiteContent, from: string, title = ""): string {
  const want = [...new Set([...wordsOf(from), ...wordsOf(title)])];
  if (!want.length) return "/";
  let best = { path: "/", score: 0 };
  for (const p of c.pages) {
    if (!p.slug) continue;
    const have = [...new Set([...wordsOf(p.slug), ...wordsOf(p.nav?.label ?? ""), ...wordsOf(pageLabel(p))])];
    const score = want.reduce((sum, w) => sum + (have.includes(w) ? 2 : have.some((h) => h.length > 3 && w.length > 3 && (h.startsWith(w.slice(0, 4)) || w.startsWith(h.slice(0, 4)))) ? 1 : 0), 0) + (wordsOf(p.slug).join("-") === wordsOf(from).join("-") ? 3 : 0);
    if (score > best.score) best = { path: `/${p.slug}`, score };
  }
  return best.path;
}

const where = (p: number | null) => (p == null ? "ikke i top 30" : `nr. ${p}`);
const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("da-DK", { day: "numeric", month: "long" });
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function LaunchStage({ siteId, c, edit, s, set, missing, liveAt, watch, report, rankReady, approval, own }: { siteId: string; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; missing: Missing[]; liveAt: string | null; watch: LaunchWatchView; report: SiteReportRow | null; rankReady: boolean; /** The customer approved the whole site in Kundens gennemsyn. */ approval: { by: string | null; at: string } | null; own: boolean }) {
  const router = useRouter();
  const redirects = (Array.isArray(c.redirects) ? c.redirects : []) as Redirect[];
  const [oldDomain, setOldDomain] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [now] = useState(() => Date.now());
  const days = liveAt ? Math.floor((now - Date.parse(liveAt)) / 86_400_000) : null;
  const pages = c.pages.map((p) => [p.slug ? `/${p.slug}` : "/", pageLabel(p)] as const);
  const has = (from: string) => redirects.some((r) => (r.from.replace(/\/+$/, "") || "/") === (from.replace(/\/+$/, "") || "/"));
  const isPage = (from: string) => c.pages.some((p) => `/${p.slug}` === (from.replace(/\/+$/, "") || "/"));

  const setRedirects = (fn: (r: Redirect[]) => Redirect[]) => edit((d) => void (d.redirects = fn((Array.isArray(d.redirects) ? d.redirects : []) as Redirect[])));
  const addMany = (froms: { path: string; title?: string }[]) => setRedirects((r) => [...r, ...froms.filter((f) => !has(f.path) && !isPage(f.path)).map((f) => ({ from: f.path, to: guess(c, f.path, f.title) }))]);
  const fetchOld = () =>
    start(async () => {
      setMsg(null);
      const res = await oldSitePaths(siteId, oldDomain || c.domain).catch(() => null);
      if (!res?.ok) return setMsg(res && !res.ok ? res.error : "Kunne ikke hente adresserne.");
      const fresh = res.paths.filter((p) => !has(p.path) && !isPage(p.path));
      addMany(fresh);
      setMsg(fresh.length ? `${fresh.length} gamle adresser er lagt ind med et gæt på, hvor de skal hen. Gå dem igennem.` : "Ingen nye adresser fundet.");
    });
  const [measuring, startMeasure] = useTransition();
  const [rankMsg, setRankMsg] = useState<string | null>(null);
  const measure = () =>
    startMeasure(async () => {
      setRankMsg(null);
      const r = await measureSiteRanks(siteId).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
      if (!r.ok) return setRankMsg(r.error);
      setRankMsg(r.searched ? `${r.searched} søgeord er målt. Fra nu af måles de hver nat.` : "Søgeordene er allerede målt i dag.");
      router.refresh();
    });
  const fell = watch.words.filter((w) => w.fell);
  /** The launch day waits for the customer's approval (Kundens gennemsyn) - our own site has no customer to wait for. */
  const locked = !own && !approval && !s.onboarding.launch.godkendt;
  const tick = (key: string, on: boolean) =>
    set((d) => {
      if (on) d.onboarding.launch[key] = new Date().toISOString().slice(0, 10);
      else delete d.onboarding.launch[key];
    });

  return (
    <>
      <Intro>Den gamle side må ikke tabe sine placeringer i Google. Hver gammel adresse sendes videre til den nye side, der svarer til den, og de første 30 dage holder vi øje med adresser, der mangler. Ændringer i flyttelisten kommer ud, når siden udgives igen.</Intro>
      <LaunchCheck siteId={siteId} />

      {!own && <DomainPanel siteId={siteId} />}

      <Group title={`Flyttelisten (${redirects.length})`} hint="Gamle adresser sendes videre med en 301, så Google flytter placeringen med. Adressen på en side, der findes på den nye hjemmeside, skal ikke stå her.">
        <div className="flex flex-wrap gap-2">
          <input className={`${input} min-w-[200px] flex-1`} placeholder={`Den gamle sides domæne (${c.domain})`} value={oldDomain} onChange={(e) => setOldDomain(e.target.value)} />
          <button type="button" className={smallBtn} disabled={pending} onClick={fetchOld}>
            {pending ? "Henter…" : "Hent den gamle sides adresser"}
          </button>
        </div>
        {msg && <p className="text-[13px] text-[#6e6e73]">{msg}</p>}
        {redirects.length > 0 && (
          <div className="space-y-1.5">
            {redirects.map((r, i) => {
              const custom = !pages.some(([path]) => path === r.to);
              return (
                <div key={i} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#f9f9fb] p-2">
                  <input className={`${input} min-w-[160px] flex-1 py-1.5 font-mono text-[12px]`} aria-label="Gammel adresse" value={r.from} onChange={(e) => setRedirects((x) => x.map((y, j) => (j === i ? { ...y, from: clean(e.target.value) } : y)))} />
                  <span className="text-[#8e8e93]">→</span>
                  <select className={`${input} w-auto min-w-[150px] flex-1 py-1.5 text-[13px]`} aria-label="Ny side" value={custom ? "andet" : r.to} onChange={(e) => setRedirects((x) => x.map((y, j) => (j === i ? { ...y, to: e.target.value === "andet" ? "https://" : e.target.value } : y)))}>
                    {pages.map(([path, name]) => (
                      <option key={path} value={path}>
                        {name} ({path})
                      </option>
                    ))}
                    <option value="andet">Anden adresse</option>
                  </select>
                  {custom && <input className={`${input} min-w-[160px] flex-1 py-1.5 font-mono text-[12px]`} aria-label="Anden adresse" value={r.to} onChange={(e) => setRedirects((x) => x.map((y, j) => (j === i ? { ...y, to: clean(e.target.value) } : y)))} />}
                  <IconBtn d={ICONS.trash} title="Fjern" danger onClick={() => setRedirects((x) => x.filter((_, j) => j !== i))} />
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className={smallBtn} onClick={() => setRedirects((r) => [...r, { from: "/", to: "/" }])}>
          + Adresse
        </button>
      </Group>

      <Group
        title="Placeringer før og efter flytningen"
        hint="Søgeordene fra strategien måles på google.dk hver nat. Mål startpunktet senest dagen før domænet flyttes, så vi kan se, om placeringerne kommer med. Falder et søgeord mere end det plejer to dage i træk, ringer klokken."
      >
        <p className="text-[14px]">
          {watch.launchDay ? (
            watch.day! <= WATCH_DAYS ? (
              <>
                Vagten kører: <span className="font-medium">dag {watch.day! + 1} af {WATCH_DAYS}</span>, domænet blev flyttet {dayText(watch.launchDay)}.
              </>
            ) : (
              <>Vagten er slut. Domænet blev flyttet {dayText(watch.launchDay)}.</>
            )
          ) : (
            <span className="text-[#6e6e73]">Vagten starter, når du sætter flueben ved &quot;Domænet peger på den nye side&quot; nedenfor.</span>
          )}
          {watch.measuredFrom ? <span className="text-[#6e6e73]"> Placeringerne er målt siden {dayText(watch.measuredFrom)}.</span> : null}
        </p>
        {fell.length > 0 && <p className="rounded-xl bg-[#ff3b30]/10 px-3 py-2 text-[13px] text-[#b3261e]">Faldet mere end normalt: {fell.map((w) => `"${w.query}" (${where(w.before)} til ${where(w.now)})`).join(", ")}. Tjek at den gamle adresse til siden sendes videre, og at siden stadig handler om søgeordet.</p>}
        {watch.words.length > 0 && (
          <ul className="divide-y divide-black/[.05] text-[14px]">
            <li className="flex gap-2 pb-1 text-[12px] text-[#8e8e93]">
              <span className="flex-1">Søgeord</span>
              {watch.launchDay && <span className="w-24 text-right">Før flytningen</span>}
              <span className="w-24 text-right">Nu</span>
            </li>
            {watch.words.map((w) => (
              <li key={w.query} className="flex items-baseline gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate">{w.query}</span>
                {watch.launchDay && <span className="w-24 text-right tabular-nums text-[#6e6e73]">{where(w.before)}</span>}
                <span className={`w-24 text-right tabular-nums font-medium ${w.fell ? "text-[#d70015]" : ""}`}>{where(w.now)}</span>
              </li>
            ))}
          </ul>
        )}
        {!watch.launchDay && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={smallBtn} disabled={measuring || !rankReady || !s.keywords.length} onClick={measure}>
              {measuring ? "Måler…" : watch.measuredFrom ? "Mål igen i dag" : "Mål startpunktet nu"}
            </button>
            <span className="text-[12px] text-[#8e8e93]">{!rankReady ? "DataForSEO er ikke sat op." : !s.keywords.length ? "Skriv søgeordene under Strategi først." : `${Math.min(8, s.keywords.length)} søgeord på ${c.domain || "domænet"}, ca. 0,04 kr. pr. søgeord.`}</span>
          </div>
        )}
        {rankMsg && <p className="text-[13px] text-[#6e6e73]">{rankMsg}</p>}
      </Group>

      <Group title="404-vagten" hint="Adresser, besøgende har bedt om de sidste 30 dage, som den nye side ikke har. Talt af siden &quot;Siden findes ikke&quot;, uden cookies.">
        {days === null ? (
          <p className="text-[14px] text-[#8e8e93]">Starter, når siden er udgivet.</p>
        ) : missing.length ? (
          <ul className="space-y-1">
            {missing.map((m) => (
              <li key={m.path} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate font-mono">{m.path}</span>
                <span className="text-[#8e8e93]">{m.count}×</span>
                {m.path !== "andet" && (
                  <>
                  {!has(m.path) && <span className="hidden truncate text-[12px] text-[#8e8e93] sm:inline">→ {guess(c, m.path)}</span>}
                  <button type="button" className={smallBtn} disabled={has(m.path)} onClick={() => addMany([{ path: m.path }])}>
                    {has(m.path) ? "På listen" : "Send videre"}
                  </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-[#1e7a36]">Ingen manglende adresser{days < 30 ? ` (dag ${days + 1} af 30)` : ""}.</p>
        )}
      </Group>

      <div className="px-1 pt-2 text-[13px] font-semibold uppercase tracking-wide text-[#8e8e93]">Før og efter-rapporten</div>
      <ReportWork
        siteId={siteId}
        report={report}
        canWrite={watch.day != null && watch.day >= 14}
        empty={watch.launchDay ? `nextviewAI skriver den automatisk ${dayText(plus(watch.launchDay, LAUNCH_REPORT_DAY))}: de 28 dage før flytningen mod de 28 dage efter. Du kan skrive den selv fra dag 14.` : "Kommer en måned efter, at domænet er flyttet: Google før og efter, placeringerne og de manglende adresser."}
        write={() => writeSiteLaunchReport(siteId)}
        figures={report && isLaunch(report.numbers) ? <LaunchFigures n={report.numbers} /> : null}
      />

      {(["Før", "Lanceringsdagen", "De første 30 dage"] as const).map((when) => (
        <Group key={when} title={when === "Før" ? "Før lanceringen" : when}>
          {when === "Lanceringsdagen" && locked && <p className="text-[13px] text-[#a05a00]">Låst, til kunden har godkendt hjemmesiden under Kundens gennemsyn (eller I har sat flueben ved det ovenfor).</p>}
          {LAUNCH_CHECKLIST.filter((x) => x.when === when).map((x) => {
            const byReview = x.key === "godkendt" && approval;
            return (
              <label key={x.key} className="flex items-start gap-2.5">
                <input type="checkbox" className="mt-1" checked={Boolean(byReview || s.onboarding.launch[x.key])} disabled={Boolean(byReview) || (when === "Lanceringsdagen" && locked && !s.onboarding.launch[x.key])} onChange={(e) => tick(x.key, e.target.checked)} />
                <span className="text-[14px]">
                  {x.text}
                  {byReview ? (
                    <span className="ml-1.5 text-[12px] text-[#1e7a36]">i gennemsynet{approval.by ? ` af ${approval.by}` : ""}, {approval.at.slice(0, 10)}</span>
                  ) : (
                    s.onboarding.launch[x.key] && <span className="ml-1.5 text-[12px] text-[#8e8e93]">{s.onboarding.launch[x.key]}</span>
                  )}
                </span>
              </label>
            );
          })}
        </Group>
      ))}
    </>
  );
}

/** The before-and-after report's numbers: Google before and after the move, and the moving list. */
function LaunchFigures({ n }: { n: LaunchNumbers }) {
  const tiles: [string, string, string, number | null][] = [
    ...(n.google
      ? ([
          ["Klik fra Google", String(n.google.clicks), `før ${n.google.prevClicks}`, n.google.prevClicks ? Math.round(((n.google.clicks - n.google.prevClicks) / n.google.prevClicks) * 100) : null],
          ["Søgeord i top 10", String(n.google.top10), `før ${n.google.prevTop10}`, null],
        ] as [string, string, string, number | null][])
      : []),
    ["Omdirigeringer", String(n.redirects), "gamle adresser sendt videre", null],
    ["Manglende adresser", String(n.missing.open), `af ${n.missing.addresses} mangler stadig`, null],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map(([t, v, note, change]) => (
        <div key={t} className="rounded-2xl bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">
          <div className="text-[12px] text-[#6e6e73]">{t}</div>
          <div className="text-[24px] font-semibold tabular-nums leading-tight">{v}</div>
          <div className="text-[11px] text-[#8e8e93]">{change == null ? note : <span className={change >= 0 ? "text-[#248a3d]" : "text-[#d70015]"}>{change >= 0 ? "+" : ""}{change}% ({note})</span>}</div>
        </div>
      ))}
    </div>
  );
}
