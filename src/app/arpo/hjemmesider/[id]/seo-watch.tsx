"use client";

import { useEffect, useState } from "react";
import { type SiteContent, type SiteBlock } from "@/lib/sites/content";
import { CHANGE_KINDS, VERDICTS, customers, restReason, type LearningRow, type PageRest, type SiteChangeView, type Verdict } from "@/lib/sites/seo-changes";
import type { Strategy } from "@/lib/sites/strategy";
import { aiShare, CARD_AREAS, ENGINE_NAMES, CARD_STATUS, type CardStatus, type GscReport, type PhoneRank, type SeoCard, type WatchData, type WebRank } from "@/lib/sites/seo-watch";
import { setSeoCardStatus } from "@/lib/actions/site-seo-watch";
import { TEMPLATES } from "./block-form";
import { GoalsPanel } from "./goals-panel";
import { Intro, type Edit, type EditStrategy, type Go } from "./stages";
import { ResearchBox } from "./research-box";
import { blueBtn, Choice, Field, Fold, Group, Lines, smallBtn } from "./ui";

/*
 * SEO-overvågning (after launch): the weekly watch of the live site and the
 * SEO agent's cards (lib/sites/seo-watch.ts) - what to do next, each with
 * why, how and the expected effect, some ready to put in the draft or as a
 * brief for a new page - then Google's numbers from Search Console, the
 * search words in web search, whether AI answers name the customer, and the
 * settings (questions and competitors). "Ændringer og effekt" is the change
 * log (lib/sites/seo-changes.ts): each page's changes, its rest and what the
 * changes gave; "Hvad virker" is every customer's measured changes together.
 */

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const date = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short" });
const AREA_COLOR: Record<string, string> = { seo: "#0071e3", geo: "#8e44ad", indhold: "#1e7a36", teknik: "#6e6e73" };

export function SeoWatch({ siteId, live, c, edit, s, set, initial, go, onNew }: { siteId: string; live: boolean; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; initial: WatchData; go: Go; onNew: (n: number) => void }) {
  const [data, setData] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [show, setShow] = useState<"open" | "done">("open");
  const running = data.checks[0]?.status === "RUNNING";
  const latest = data.latest?.result ?? null;

  const reload = async () => {
    const r = await fetch(`/api/sites/${siteId}/seo-watch`, { cache: "no-store" });
    if (r.ok) setData((await r.json()) as WatchData);
  };
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void reload(), 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const fresh = data.cards.filter((k) => k.status === "ny").length;
  useEffect(() => onNew(fresh), [fresh, onNew]);

  const start = async () => {
    setStarting(true);
    setMsg(null);
    const r = await fetch(`/api/sites/${siteId}/seo-watch`, { method: "POST" });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) setMsg({ ok: false, text: j.error ?? "Målingen kunne ikke startes." });
    await reload();
    setStarting(false);
  };

  const status = async (card: SeoCard, to: CardStatus) => {
    const r = await setSeoCardStatus(siteId, card.id, to);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setData((d) => ({ ...d, cards: d.cards.map((k) => (k.id === card.id ? { ...k, status: to, doneAt: to === "ny" ? null : new Date().toISOString() } : k)) }));
  };
  const putFix = async (card: SeoCard) => {
    const f = card.fix;
    if (!f) return;
    if (!c.pages.some((p) => p.slug === f.slug)) return setMsg({ ok: false, text: "Siden findes ikke længere i kladden." });
    edit((d) => {
      const p = d.pages.find((x) => x.slug === f.slug);
      if (!p) return;
      p.title = f.title;
      p.description = f.description;
    });
    await status(card, "lagt-ind");
    setMsg({ ok: true, text: `Titel og beskrivelse er lagt i kladden på ${f.slug ? `/${f.slug}` : "forsiden"}. De kommer ud, når siden udgives.` });
  };
  const putBrief = async (card: SeoCard) => {
    const b = card.brief;
    if (!b) return;
    if (c.pages.some((p) => p.slug === b.slug)) return setMsg({ ok: false, text: `Der findes allerede en side på /${b.slug}.` });
    const hero = { ...TEMPLATES.hero.make(), variant: "minimal", title: b.h1 } as SiteBlock;
    const sections = b.outline.map((h) => ({ ...TEMPLATES.text.make(), title: h }) as SiteBlock);
    const faq = b.questions.length ? [{ ...TEMPLATES.faq.make(), title: "Spørgsmål og svar", items: b.questions.map((q) => ({ q, a: "" })) } as SiteBlock] : [];
    edit((d) => void d.pages.push({ slug: b.slug, title: b.title, description: b.description, blocks: [hero, ...sections, ...faq, TEMPLATES.contact.make() as SiteBlock] }));
    await status(card, "lagt-ind");
    setMsg({ ok: true, text: `Siden /${b.slug} er lagt i kladden med overskrifterne fra briefen. Skriv teksterne under Indhold, når vi har fakta fra kunden. Den er ikke i menuen endnu.` });
  };

  // The most important first; within the same priority, the newest.
  const open = data.cards.filter((k) => k.status === "ny" || k.status === "lagt-ind").sort((a, b) => (a.status === b.status ? 0 : a.status === "ny" ? -1 : 1) || a.priority - b.priority || b.createdAt.localeCompare(a.createdAt));
  const closed = data.cards.filter((k) => k.status === "udfoert" || k.status === "afvist");
  const shown = show === "open" ? open : closed;

  return (
    <>
      <Intro>Hver uge måler Arpo den udgivne side igen: Googles tal fra Search Console, søgeordene i websøgning, om AI-svar nævner kunden, og analysens tjek. SEO-agenten læser det hele og foreslår, hvad vi gør nu. Et menneske godkender alt, før det kommer ud.</Intro>

      <ResearchBox siteId={siteId} topic="seo" />

      <Group
        title="Målingen"
        aside={
          <button type="button" className={blueBtn} disabled={!live || running || starting} onClick={start}>
            {running ? "Måler …" : "Mål nu"}
          </button>
        }
      >
        {!live ? (
          <p className="text-[14px] text-[#6e6e73]">Overvågningen starter, når siden er udgivet.</p>
        ) : running ? (
          <p className="text-[14px] text-[#6e6e73]">Måler nu. Det tager 2-4 minutter: siden læses, søgeordene søges, spørgsmålene stilles, og SEO-agenten skriver sine forslag.</p>
        ) : data.latest ? (
          <p className="text-[14px] text-[#6e6e73]">
            Sidst målt {when(data.latest.at)}
            {data.latest.trigger === "uge" ? " (den ugentlige måling)" : data.latest.by ? ` af ${data.latest.by}` : ""}. Næste ugentlige måling kommer af sig selv.
          </p>
        ) : (
          <p className="text-[14px] text-[#6e6e73]">Ingen målinger endnu. Den første kommer af sig selv inden for et døgn, eller tryk Mål nu.</p>
        )}
        {data.checks[0]?.status === "FAILED" && <p className="text-[13px] text-[#ff3b30]">Den seneste måling fejlede: {data.checks[0].error ?? "ukendt fejl"}</p>}
        {msg && <p className={`text-[13px] ${msg.ok ? "text-[#1e7a36]" : "text-[#ff3b30]"}`}>{msg.text}</p>}
        {data.latest?.summary && (
          <div className="rounded-xl bg-[#f5f5f7] p-3 text-[14px] leading-snug">
            <span className="font-semibold">SEO-agenten: </span>
            {data.latest.summary}
          </div>
        )}
        {latest?.notes.length ? <p className="text-[12px] text-[#ff9500]">{latest.notes.join(" ")}</p> : null}
      </Group>

      <GoalsPanel siteId={siteId} goals={data.goals} keywords={s.keywords.map((k) => k.trim()).filter(Boolean)} reload={reload} />

      <Group title={`Forslag fra SEO-agenten (${open.length})`}>
        <Choice
          value={show}
          options={[
            ["open", `Åbne (${open.length})`],
            ["done", `Udført og fravalgt (${closed.length})`],
          ]}
          onChange={setShow}
        />
        {!shown.length && <p className="text-[13px] text-[#8e8e93]">{show === "open" ? "Ingen åbne forslag." : "Ingen endnu."}</p>}
        {shown.map((k) => (
          <CardView key={k.id} k={k} rest={k.slug != null ? data.rest.find((r) => r.slug === k.slug) : undefined} host={latest?.host ?? c.domain} onStatus={(to) => status(k, to)} onFix={() => putFix(k)} onBrief={() => putBrief(k)} />
        ))}
      </Group>

      {live && <ChangesView c={c} changes={data.changes} rest={data.rest} />}
      <LearningView rows={data.learning} />

      {latest && <GoogleView r={latest.gsc} account={data.account} />}
      {Object.keys(data.google.daily).length > 0 && <GoogleRanksView google={data.google} keywords={s.keywords} changes={data.changes} />}
      {latest && <RanksView ranks={latest.ranks} history={data.history} keywords={s.keywords} go={go} google={Object.keys(data.google.daily).length > 0} />}
      {latest && <AiView latest={latest.ai} history={data.history} />}

      {latest && (
        <Group title="Teknik og indhold" hint="Analysens egne tjek på den udgivne side.">
          {latest.scores ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["Samlet", latest.scores.total],
                  ["SEO", latest.scores.seo],
                  ["AI-svar", latest.scores.geo],
                  ["Teknik", latest.scores.tech],
                ] as const
              ).map(([t, n]) => (
                <div key={t} className="rounded-xl bg-[#f5f5f7] px-3 py-2">
                  <div className="text-[12px] text-[#6e6e73]">{t}</div>
                  <div className="text-[20px] font-semibold">{n}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-[#8e8e93]">Siden kunne ikke læses denne gang.</p>
          )}
          {latest.pagespeed != null && <p className="text-[13px] text-[#6e6e73]">Hastighed på mobil hos Google: {latest.pagespeed}/100.</p>}
          {latest.issues.length > 0 && (
            <ul className="space-y-1 text-[13px]">
              {latest.issues.map((i, n) => (
                <li key={n}>
                  <span className={i.severity === "high" ? "text-[#ff3b30]" : i.severity === "medium" ? "text-[#ff9500]" : "text-[#8e8e93]"}>●</span> {i.title}
                  {i.pages > 1 ? ` (${i.pages} sider)` : ""}
                </li>
              ))}
            </ul>
          )}
        </Group>
      )}

      <Group title="Indstillinger" hint="Søgeordene står under Strategi. Spørgsmålene stilles til en AI-assistent hver uge, som kundens kunder ville stille dem.">
        <Field title="Søgeord, der måles" hint={`De første 8 af strategiens søgeord.`}>
          <p className="text-[13px]">
            {s.keywords.slice(0, 8).join(", ") || "Ingen endnu."}{" "}
            <button type="button" className="text-[#0071e3]" onClick={() => go("strategi")}>
              Ret under Strategi
            </button>
          </p>
        </Field>
        <Field title="Spørgsmål til AI-svar (én pr. linje, højst 5)" hint={s.watch.questions.length ? undefined : "Tomt: SEO-agenten skriver dem ud fra søgeordene."}>
          <Lines value={s.watch.questions} onChange={(v) => set((d) => void (d.watch = { ...d.watch, questions: v.slice(0, 8) }))} placeholder={latest?.questions.join("\n") || "Hvem laver virtuelle rundvisninger i Aalborg?"} />
          {!s.watch.questions.length && latest?.questions.length ? (
            <button type="button" className={smallBtn} onClick={() => set((d) => void (d.watch = { ...d.watch, questions: latest.questions }))}>
              Brug de sidste spørgsmål og ret dem
            </button>
          ) : null}
        </Field>
        <Field title="Konkurrenter (adresser, én pr. linje)">
          <Lines value={s.watch.rivals} onChange={(v) => set((d) => void (d.watch = { ...d.watch, rivals: v.slice(0, 8) }))} placeholder="konkurrent.dk" />
          {latest?.rivalsSeen.length ? (
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[12px] text-[#6e6e73]">Set mest i søgninger og svar:</span>
              {latest.rivalsSeen
                .filter((r) => !s.watch.rivals.includes(r.host))
                .slice(0, 6)
                .map((r) => (
                  <button key={r.host} type="button" className={smallBtn} onClick={() => set((d) => void (d.watch = { ...d.watch, rivals: [...d.watch.rivals.filter(Boolean), r.host].slice(0, 8) }))}>
                    + {r.host} ({r.count})
                  </button>
                ))}
            </div>
          ) : null}
        </Field>
      </Group>
    </>
  );
}

function CardView({ k, rest, host, onStatus, onFix, onBrief }: { k: SeoCard; rest?: PageRest; host: string; onStatus: (to: CardStatus) => void; onFix: () => void; onBrief: () => void }) {
  return (
    <Fold
      open={k.status === "ny" && k.priority === 1}
      title={
        <span className="block min-w-0">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: AREA_COLOR[k.area] }}>
            {CARD_AREAS[k.area] ?? k.area}
            {k.priority === 1 && k.status === "ny" && <span className="rounded-full bg-[#ff3b30] px-1.5 text-[11px] text-white">Gør det nu</span>}
            {k.status !== "ny" && <span className="rounded-full bg-[#f2f2f7] px-1.5 text-[11px] font-medium text-[#6e6e73]">{CARD_STATUS[k.status]}</span>}
          </span>
          <span className="block text-[14px] font-medium">{k.title}</span>
        </span>
      }
    >
      <div className="space-y-2 text-[13px] leading-snug">
        <p>
          <b className="font-semibold">Hvorfor:</b> {k.why}
        </p>
        <p>
          <b className="font-semibold">Sådan:</b> {k.how}
        </p>
        <p>
          <b className="font-semibold">Forventet effekt:</b> {k.effect}
        </p>
        {rest?.until && (k.status === "ny" || k.status === "lagt-ind") && (
          <p className="rounded-lg bg-[#fff4e5] px-2 py-1.5 text-[#a05a00]">Siden hviler til {date(rest.until)}, så effekten af den sidste ændring kan måles. Vent med at udgive dette til da, medmindre det er en fejl.</p>
        )}
        {k.outcome && (
          <p className="rounded-lg bg-[#e9f7ee] px-2 py-1.5">
            <b className="font-semibold">Hvad det gav:</b> {k.outcome}
          </p>
        )}
        {k.fix && (
          <div className="rounded-xl bg-[#f9f9fb] p-3">
            <div className="text-[12px] text-[#6e6e73]">Sådan kommer {k.fix.slug ? `/${k.fix.slug}` : "forsiden"} til at stå i Google:</div>
            <div className="mt-1 truncate text-[12px] text-[#3a3a3c]">
              {host}
              {k.fix.slug ? ` › ${k.fix.slug}` : ""}
            </div>
            <div className="text-[16px] text-[#1a0dab]">{k.fix.title}</div>
            <div className="text-[13px] text-[#4d5156]">{k.fix.description}</div>
          </div>
        )}
        {k.brief && (
          <div className="space-y-1 rounded-xl bg-[#f9f9fb] p-3">
            <div className="text-[13px] font-semibold">Brief: /{k.brief.slug}</div>
            <div className="text-[12px] text-[#6e6e73]">
              Til &quot;{k.brief.keyword}&quot;. {k.brief.intent}
            </div>
            <div className="text-[13px]">
              <b className="font-medium">Overskrift:</b> {k.brief.h1}
            </div>
            <div className="text-[13px]">
              <b className="font-medium">Afsnit:</b> {k.brief.outline.join(", ")}
            </div>
            {k.brief.questions.length > 0 && (
              <div className="text-[13px]">
                <b className="font-medium">Spørgsmål:</b> {k.brief.questions.join(" ")}
              </div>
            )}
            {k.brief.facts.length > 0 && (
              <div className="text-[13px] text-[#a05a00]">
                <b className="font-medium">Skal vi have fra kunden:</b> {k.brief.facts.join(", ")}
              </div>
            )}
            {k.brief.links.length > 0 && (
              <div className="text-[13px]">
                <b className="font-medium">Link til og fra:</b> {k.brief.links.map((l) => `/${l}`).join(", ")}
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {k.status === "ny" && k.fix && (
            <button type="button" className={blueBtn} onClick={onFix}>
              Læg i kladden
            </button>
          )}
          {k.status === "ny" && k.brief && (
            <button type="button" className={blueBtn} onClick={onBrief}>
              Opret siden i kladden
            </button>
          )}
          {(k.status === "ny" || k.status === "lagt-ind") && (
            <button type="button" className={smallBtn} onClick={() => onStatus("udfoert")}>
              Udført
            </button>
          )}
          {k.status === "ny" && (
            <button type="button" className={smallBtn} onClick={() => onStatus("afvist")}>
              Fravælg
            </button>
          )}
          {k.status !== "ny" && (
            <button type="button" className={smallBtn} onClick={() => onStatus("ny")}>
              Tilbage til åbne
            </button>
          )}
        </div>
        {k.doneAt && k.status !== "ny" && (
          <p className="text-[12px] text-[#8e8e93]">
            {CARD_STATUS[k.status]} {date(k.doneAt)}
            {k.doneByName ? ` af ${k.doneByName}` : ""}
          </p>
        )}
      </div>
    </Fold>
  );
}

function Change({ now, before, lowerIsBetter }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now == null || before == null || now === before) return null;
  const better = lowerIsBetter ? now < before : now > before;
  const d = Math.abs(Math.round((now - before) * 10) / 10);
  return <span className={`text-[12px] ${better ? "text-[#1e7a36]" : "text-[#ff3b30]"}`}>{better ? `▲ ${d}` : `▼ ${d}`}</span>;
}

function GoogleView({ r, account }: { r: GscReport; account: string | null }) {
  if (r.state !== "ok")
    return (
      <Group title="Google (Search Console)">
        {r.state === "no-access" ? (
          <p className="text-[13px] leading-snug text-[#3a3a3c]">
            Kunden har ikke givet Arpo adgang endnu. Bed kunden (eller gør det selv, hvis vi ejer ejendommen) åbne Search Console, vælge siden, gå til Indstillinger, Brugere og tilladelser, og tilføje <b className="select-all font-semibold">{account}</b> som bruger med Begrænset adgang. Så kommer Googles tal med i næste måling: søgninger, klik og placeringer.
          </p>
        ) : r.state === "off" ? (
          <p className="text-[13px] text-[#6e6e73]">Arpos Google-servicekonto er ikke sat op endnu (den samme, som HR bruger til Google-konti). Når den er, kan Arpo læse Search Console for de kunder, der giver adgang.</p>
        ) : (
          <p className="text-[13px] text-[#ff3b30]">Search Console svarede ikke: {r.error}</p>
        )}
      </Group>
    );
  const t = r.totals;
  const noClick = r.queries.filter((q) => q.impressions >= 20 && q.clicks === 0).slice(0, 8);
  return (
    <Group title="Google (Search Console)" hint={`${date(r.from)} til ${date(r.to)} mod de 28 dage før. Googles tal er et par dage bagud.`}>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-[#f5f5f7] px-3 py-2">
          <div className="text-[12px] text-[#6e6e73]">Klik fra Google</div>
          <div className="flex items-baseline gap-2 text-[20px] font-semibold">
            {t.clicks} <Change now={t.clicks} before={t.prevClicks} />
          </div>
        </div>
        <div className="rounded-xl bg-[#f5f5f7] px-3 py-2">
          <div className="text-[12px] text-[#6e6e73]">Visninger i Google</div>
          <div className="flex items-baseline gap-2 text-[20px] font-semibold">
            {t.impressions} <Change now={t.impressions} before={t.prevImpressions} />
          </div>
        </div>
      </div>
      {r.queries.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-[#6e6e73]">
                <th className="py-1 font-medium">Søgning</th>
                <th className="py-1 text-right font-medium">Klik</th>
                <th className="py-1 text-right font-medium">Visninger</th>
                <th className="py-1 text-right font-medium">Placering</th>
              </tr>
            </thead>
            <tbody>
              {r.queries.slice(0, 15).map((q) => (
                <tr key={q.query} className="border-t border-black/[.05]">
                  <td className="py-1 pr-2">{q.query}</td>
                  <td className="py-1 text-right">{q.clicks}</td>
                  <td className="py-1 text-right">{q.impressions}</td>
                  <td className="py-1 text-right whitespace-nowrap">
                    {q.position} <Change now={q.position} before={q.prevPosition} lowerIsBetter />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {noClick.length > 0 && (
        <p className="text-[13px] text-[#3a3a3c]">
          <b className="font-medium">Vises uden at blive klikket på:</b> {noClick.map((q) => `"${q.query}" (${q.impressions})`).join(", ")}
        </p>
      )}
    </Group>
  );
}

/** A word's place day by day as a small line (place 1 at the top). */
function RankSpark({ seq, marks = [] }: { seq: { day: string; position: number | null }[]; marks?: { day: string; what: string }[] }) {
  const w = 96;
  const h = 26;
  const pts = seq.map((x, i) => ({ x: seq.length > 1 ? (i / (seq.length - 1)) * w : w / 2, y: x.position == null ? null : 2 + ((Math.min(x.position, 30) - 1) / 29) * (h - 4) }));
  // The published changes inside the line's days, as small orange ticks (the same day, one tick with all of them).
  const ticks = [...new Set(marks.map((m) => m.day))]
    .map((day) => ({ day, i: seq.findIndex((x) => x.day >= day), what: marks.filter((m) => m.day === day).map((m) => m.what) }))
    .filter((t) => t.i > 0);
  const d = pts.reduce((acc, p, i) => (p.y == null ? acc : `${acc}${acc && pts[i - 1]?.y != null ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`), "");
  const last = [...pts].reverse().find((p) => p.y != null);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="flex-none" aria-hidden>
      <line x1="0" x2={w} y1={2 + (9 / 29) * (h - 4)} y2={2 + (9 / 29) * (h - 4)} stroke="#e5e5ea" strokeDasharray="2 3" />
      {ticks.map((t) => (
        <line key={t.day} x1={pts[t.i].x} x2={pts[t.i].x} y1="0" y2={h} stroke="#ff9500" strokeWidth="1.5">
          <title>{`${t.day}: ${t.what.join("; ")}`}</title>
        </line>
      ))}
      {d && <path d={d} fill="none" stroke="#0071e3" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
      {last && <circle cx={last.x} cy={last.y!} r="2.5" fill="#0071e3" />}
    </svg>
  );
}

/** Google's name for a place ("8000,Central Denmark Region,Denmark" or "Aarhus,Central Denmark Region,Denmark") as we say it. */
function placeLabel(name: string): string {
  const first = name.split(",")[0];
  return /^\d{4}$/.test(first) ? `postnummer ${first}` : first === "Copenhagen" ? "København" : first;
}

const chip = (good: boolean | null) => `rounded-full px-1.5 text-[11px] font-medium ${good == null ? "bg-[#f2f2f7] text-[#6e6e73]" : good ? "bg-[#e9f7ee] text-[#1e7a36]" : "bg-[#fdecea] text-[#c4271c]"}`;

/** The word on a phone: the place on the first page, the map results and the AI answer - only what Google showed. */
function PhoneChips({ p }: { p: PhoneRank }) {
  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      <span className={chip(p.position == null ? false : p.position <= 3 ? true : null)}>{p.position == null ? "Mobil: ikke på side 1" : `Mobil: ${p.position}`}</span>
      {p.mapShown && <span className={chip(p.mapPosition != null)}>{p.mapPosition == null ? "Kort: ikke med" : `Kort: nr. ${p.mapPosition}`}</span>}
      {p.aiShown && <span className={chip(p.aiCited)}>{p.aiCited ? "AI-svar: bruger siden" : "AI-svar: uden siden"}</span>}
    </div>
  );
}

function GoogleRanksView({ google, keywords, changes }: { google: WatchData["google"]; keywords: string[]; changes: SiteChangeView[] }) {
  const words = [...new Set([...keywords.filter((k) => google.daily[k]), ...Object.keys(google.daily)])];
  const marks = changes.map((c) => ({ day: c.publishedAt.slice(0, 10), what: c.what }));
  return (
    <Group
      title="Søgeordene på Google"
      hint={`Googles egne resultater i Danmark, målt hver morgen (DataForSEO). Placeringen er på computer blandt de første 30. Stregen viser de sidste 90 dage, den stiplede linje er plads 10, og de orange streger er dage, hvor en ændring blev udgivet (hold musen over for at se hvilken). Søgninger er pr. måned i Danmark.${google.phone.place ? ` Mobil er søgt på en telefon fra ${placeLabel(google.phone.place)}: placeringen på første side, om Google viser kortresultater og om Googles AI-svar bruger siden.` : ""}`}
    >
      <div className="space-y-1.5">
        {words.map((q) => {
          const seq = google.daily[q] ?? [];
          const now = seq[seq.length - 1]?.position ?? null;
          const weekAgo = seq.length > 7 ? seq[seq.length - 8].position : null;
          const vol = google.volumes[q.trim().toLowerCase()];
          return (
            <div key={q} className="flex items-center justify-between gap-3 border-t border-black/[.05] pt-1.5 text-[13px] first:border-0 first:pt-0">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{q}</div>
                <div className="text-[12px] text-[#6e6e73]">{vol == null ? "Søgninger ukendt" : `${vol.toLocaleString("da-DK")} søgninger om måneden`}</div>
                {google.phone.words[q] && <PhoneChips p={google.phone.words[q]} />}
              </div>
              {seq.length > 1 && <RankSpark seq={seq} marks={marks} />}
              <div className="w-20 flex-none text-right">
                <div className={`text-[16px] font-semibold ${now == null ? "text-[#8e8e93]" : now <= 3 ? "text-[#1e7a36]" : ""}`}>{now ?? "Over 30"}</div>
                <Change now={now} before={weekAgo} lowerIsBetter />
              </div>
            </div>
          );
        })}
      </div>
    </Group>
  );
}

function RanksView({ ranks, history, keywords, go, google }: { ranks: WebRank[]; history: WatchData["history"]; keywords: string[]; go: Go; google: boolean }) {
  const past = (q: string) => history.map((h) => h.ranks.find((x) => x.query.toLowerCase() === q.toLowerCase())).filter((x): x is WebRank => Boolean(x));
  if (google) return null;
  return (
    <Group title="Søgeordene i websøgning" hint="Hvor siden kommer ind blandt de første 10 resultater i Claudes websøgning - den søgemaskine, AI-assistenter bruger. Med DataForSEO sat op måles Googles egne placeringer hver dag i stedet.">
      {!ranks.length ? (
        <p className="text-[13px] text-[#8e8e93]">
          {keywords.length ? "Søgeordene blev ikke søgt denne gang." : "Ingen søgeord endnu. "}
          {!keywords.length && (
            <button type="button" className="text-[#0071e3]" onClick={() => go("strategi")}>
              Skriv dem under Strategi
            </button>
          )}
        </p>
      ) : (
        <div className="space-y-1.5">
          {ranks.map((r) => {
            const seq = past(r.query);
            const before = seq.length > 1 ? seq[seq.length - 2].position : null;
            return (
              <div key={r.query} className="flex items-start justify-between gap-2 border-t border-black/[.05] pt-1.5 text-[13px] first:border-0 first:pt-0">
                <div className="min-w-0">
                  <div className="font-medium">{r.query}</div>
                  <div className="truncate text-[12px] text-[#6e6e73]">Øverst: {r.top.slice(0, 3).map((t) => t.host).join(", ") || "ingen"}</div>
                  {seq.length > 1 && <div className="text-[12px] text-[#8e8e93]">Over tid: {seq.slice(-6).map((x) => x.position ?? "-").join(", ")}</div>}
                </div>
                <div className="flex-none text-right">
                  <div className={`text-[16px] font-semibold ${r.position == null ? "text-[#8e8e93]" : r.position <= 3 ? "text-[#1e7a36]" : ""}`}>{r.position ?? "Ikke i top 10"}</div>
                  <Change now={r.position} before={before} lowerIsBetter />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Group>
  );
}

function AiView({ latest, history }: { latest: WatchData["history"][number]["ai"]; history: WatchData["history"] }) {
  const share = aiShare(latest);
  const trend = history.map((h) => aiShare(h.ai)).filter((x): x is number => x != null);
  const engines = [...new Set(latest.map((a) => a.engine ?? "claude"))];
  return (
    <Group title="AI-svar" hint="Spørgsmålene stilles til AI-assistenter med websøgning, som kundens kunder ville stille dem: Claude altid, og ChatGPT, Perplexity og Gemini, når deres nøgler ligger i Vercel. Svarene varierer fra gang til gang, så det er udviklingen over uger, der tæller.">
      {!latest.length ? (
        <p className="text-[13px] text-[#8e8e93]">Ingen svar denne gang.</p>
      ) : (
        <>
          <div className="rounded-xl bg-[#f5f5f7] px-3 py-2">
            <div className="text-[12px] text-[#6e6e73]">Kunden nævnt eller brugt som kilde</div>
            <div className="text-[20px] font-semibold">
              {share}% <span className="text-[13px] font-normal text-[#6e6e73]">({latest.filter((a) => a.mentioned || a.cited).length} af {latest.length} svar)</span>
            </div>
            {trend.length > 1 && <div className="text-[12px] text-[#8e8e93]">Over tid: {trend.slice(-6).map((x) => `${x}%`).join(", ")}</div>}
            {engines.length > 1 && (
              <div className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-[#3a3a3c]">
                {engines.map((e) => (
                  <span key={e}>
                    {ENGINE_NAMES[e]}: {aiShare(latest.filter((a) => (a.engine ?? "claude") === e))}%
                  </span>
                ))}
              </div>
            )}
          </div>
          {latest.map((a) => (
            <Fold
              key={`${a.engine ?? "claude"}:${a.question}`}
              title={
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`flex-none rounded-full px-1.5 text-[11px] font-semibold ${a.mentioned || a.cited ? "bg-[#e9f7ee] text-[#1e7a36]" : "bg-[#fdecea] text-[#c4271c]"}`}>{a.mentioned || a.cited ? "Nævnt" : "Ikke nævnt"}</span>
                  {engines.length > 1 && <span className="flex-none text-[11px] font-medium text-[#6e6e73]">{ENGINE_NAMES[a.engine ?? "claude"]}</span>}
                  <span className="truncate">{a.question}</span>
                </span>
              }
            >
              <div className="space-y-1 text-[13px]">
                <p className="text-[#3a3a3c]">&quot;{a.excerpt}&quot;</p>
                <p>
                  <b className="font-medium">Kilder:</b> {a.sources.join(", ") || "ingen"}
                  {a.cited ? " (kundens side er med)" : ""}
                </p>
                {a.rivals.length > 0 && (
                  <p>
                    <b className="font-medium">Konkurrenter i svaret:</b> {a.rivals.join(", ")}
                  </p>
                )}
              </div>
            </Fold>
          ))}
        </>
      )}
    </Group>
  );
}

const VERDICT_STYLE: Record<Verdict, string> = { bedre: "bg-[#e9f7ee] text-[#1e7a36]", vaerre: "bg-[#fdecea] text-[#c4271c]", uaendret: "bg-[#f2f2f7] text-[#6e6e73]", "for-lidt-data": "bg-[#f2f2f7] text-[#8e8e93]" };

function ChangesView({ c, changes, rest }: { c: SiteContent; changes: SiteChangeView[]; rest: PageRest[] }) {
  const label = (slug: string) => {
    const p = c.pages.find((x) => x.slug === slug);
    return p?.nav?.label || (slug ? `/${slug}` : "Forsiden");
  };
  const active = rest.filter((r) => r.until || changes.some((x) => x.slug === r.slug));
  const ready = rest.filter((r) => !active.includes(r));
  return (
    <Group
      title="Ændringer og effekt"
      hint="Hver udgivelse skrives her side for side, både forslag og ændringer i hånden. Bagefter hviler siden, til den har haft tid til at vise, hvad ændringen gav: en side med mange visninger i Google i 3 uger, en stille side op til 8. Imens foreslår SEO-agenten ikke nye ændringer til den, medmindre noget er i stykker."
    >
      {!active.length && <p className="text-[13px] text-[#8e8e93]">Ingen ændringer siden lanceringen. De kommer her, når en ny version udgives.</p>}
      {active.map((r) => {
        const mine = changes.filter((x) => x.slug === r.slug);
        return (
          <div key={r.slug} className="space-y-1.5 border-t border-black/[.05] pt-2 first:border-0 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[14px] font-medium">{label(r.slug)}</span>{r.slug && label(r.slug) !== `/${r.slug}` && <span className="text-[12px] text-[#8e8e93]"> /{r.slug}</span>}
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.until ? "bg-[#fff4e5] text-[#a05a00]" : "bg-[#e9f7ee] text-[#1e7a36]"}`}>{r.until ? `Hviler til ${date(r.until)}` : "Klar til nye forslag"}</span>
            </div>
            <div className="text-[12px] text-[#6e6e73]">Takt: {restReason(r)}.</div>
            {mine.slice(0, 5).map((x) => (
              <div key={x.id} className="rounded-xl bg-[#f9f9fb] p-2.5 text-[13px] leading-snug">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] text-[#6e6e73]">{date(x.publishedAt)}</span>
                  {x.kinds.map((k) => (
                    <span key={k} className="rounded-full bg-white px-1.5 text-[11px] text-[#3a3a3c] ring-1 ring-black/[.06]">
                      {CHANGE_KINDS[k] ?? k}
                    </span>
                  ))}
                  {x.verdict ? (
                    <span className={`rounded-full px-1.5 text-[11px] font-semibold ${VERDICT_STYLE[x.verdict]}`}>{VERDICTS[x.verdict]}</span>
                  ) : (
                    <span className="rounded-full bg-[#f2f2f7] px-1.5 text-[11px] text-[#6e6e73]">Måles fra {date(x.judgeAt)}</span>
                  )}
                </div>
                <p className="mt-1">{x.what}</p>
                <p className="text-[12px] text-[#6e6e73]">
                  {x.cards.length ? `Fra forslag: ${x.cards.map((k) => k.title).join("; ")}` : "Rettet i hånden"}
                  {x.by ? `, udgivet af ${x.by}` : ""}.
                </p>
                {x.note && (
                  <p className="mt-1 text-[12px] text-[#3a3a3c]">
                    <b className="font-medium">{x.verdict ? (x.verdictBy === "gsc" ? "Målt i Google: " : "Målt i websøgning og AI-svar: ") : "Indtil nu: "}</b>
                    {x.note}
                  </p>
                )}
              </div>
            ))}
          </div>
        );
      })}
      {ready.length > 0 && (
        <p className="text-[12px] text-[#6e6e73]">
          {ready.length} {ready.length === 1 ? "side er" : "sider er"} klar til nye forslag og uden ændringer siden lanceringen: {ready.slice(0, 6).map((r) => label(r.slug)).join(", ")}
          {ready.length > 6 ? ` og ${ready.length - 6} flere` : ""}.
        </p>
      )}
    </Group>
  );
}

function LearningView({ rows }: { rows: LearningRow[] }) {
  return (
    <Group title="Hvad virker hos alle kunder" hint="Alle kunders målte ændringer samlet, uden navne. SEO-agenten bruger det, når den vælger forslag. Klik er ud over, hvad resten af kundens side gjorde i samme tid. Få målinger betyder usikre tal.">
      {!rows.length ? (
        <p className="text-[13px] text-[#8e8e93]">Ingen målte ændringer endnu. Tallene kommer, efterhånden som ændringer har haft ro til at blive målt.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-[#6e6e73]">
                <th className="py-1 font-medium">Ændring</th>
                <th className="py-1 pl-3 text-right font-medium">Bedre</th>
                <th className="py-1 pl-3 text-right font-medium">Uændret</th>
                <th className="py-1 pl-3 text-right font-medium">Værre</th>
                <th className="py-1 pl-3 text-right font-medium whitespace-nowrap">Klik</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.kind} className="border-t border-black/[.05]">
                  <td className="py-1 pr-2">
                    {CHANGE_KINDS[r.kind] ?? r.kind} <span className="text-[11px] text-[#8e8e93]">({customers(r.sites)})</span>
                  </td>
                  <td className="py-1 text-right text-[#1e7a36]">{r.better}</td>
                  <td className="py-1 text-right">{r.same}</td>
                  <td className="py-1 text-right text-[#c4271c]">{r.worse}</td>
                  <td className="py-1 text-right">{r.medianClicksPct == null ? "-" : `${r.medianClicksPct >= 0 ? "+" : ""}${r.medianClicksPct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Group>
  );
}
