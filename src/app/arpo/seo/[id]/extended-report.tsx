import type { ExtendedResult } from "@/lib/seo-audit/extended";

/*
 * "Udvidet analyse" in the report (lib/seo-audit/extended.ts): the AI assistants, Google's AI answers, Trustpilot,
 * the same search on two pages, the whole site and trust - with nextviewAI's reading. The price only for the team.
 */

const nf = new Intl.NumberFormat("da-DK");
const th = "px-2 pb-1.5 text-left text-xs font-medium text-slate-500 first:pl-0";
const td = "border-t border-slate-100 px-2 py-2 align-top first:pl-0";
const DKK_PER_USD = 7;

function Card({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Advice({ text }: { text: string | undefined }) {
  return text ? <p className="mt-4 whitespace-pre-line rounded-xl bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-700">{text}</p> : null;
}

function Count({ n, label }: { n: number; label: string }) {
  return (
    <div className={`rounded-xl p-3 ${n ? "bg-rose-50" : "bg-emerald-50"}`}>
      <div className={`text-2xl font-semibold tabular-nums ${n ? "text-rose-700" : "text-emerald-700"}`}>{nf.format(n)}</div>
      <div className="text-xs text-slate-600">{label}</div>
    </div>
  );
}

const STATUS: Record<string, string> = { ja: "bg-emerald-50 text-emerald-800", delvis: "bg-amber-50 text-amber-800", nej: "bg-rose-50 text-rose-800", "ikke relevant": "bg-slate-100 text-slate-600" };
const LEVEL: Record<string, string> = { lav: "bg-slate-100 text-slate-600", mellem: "bg-sky-50 text-sky-800", høj: "bg-emerald-50 text-emerald-800", lille: "bg-emerald-50 text-emerald-800", stor: "bg-rose-50 text-rose-700" };

export function ExtendedReport({ x, team }: { x: ExtendedResult; team: boolean }) {
  const a = x.advice;
  const ai = x.ai;
  const platforms = ai?.platforms ?? [];
  const named = (p: string) => (ai?.questions ?? []).filter((q) => q.answers.some((s) => s.platform === p && (s.mentioned || s.cited))).length;
  const asked = (p: string) => (ai?.questions ?? []).filter((q) => q.answers.some((s) => s.platform === p)).length;
  const c = x.crawl;
  const tp = x.trustpilot;

  return (
    <div id="udvidet" className="scroll-mt-4 space-y-5">
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">Udvidet analyse</h2>
        <p className="mt-0.5 text-sm text-slate-500">AI-assistenterne, Googles AI-svar, Trustpilot, hele hjemmesiden og tillid.</p>
      </div>

      {a?.summary && (
        <Card id="udvidet-overblik" title="Overblik">
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-800">{a.summary}</p>
        </Card>
      )}

      {ai && ai.questions.length > 0 && (
        <Card id="ai-assistenter" title="Når kunderne spørger en AI" sub="Kundernes spørgsmål stillet til hver assistent med søgning på nettet slået til. Bliver I nævnt, eller bruger den jeres side som kilde?">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {platforms.map((p) => (
              <div key={p} className="rounded-xl bg-slate-50 p-3 text-center">
                <div className="text-2xl font-semibold tabular-nums text-slate-900">{named(p)}<span className="text-base font-normal text-slate-400">/{asked(p)}</span></div>
                <div className="text-xs text-slate-600">{p} nævner jer</div>
              </div>
            ))}
          </div>
          <div className="-mx-4 mt-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr><th className={th}>Spørgsmål</th>{platforms.map((p) => <th key={p} className={th}>{p}</th>)}</tr></thead>
              <tbody>
                {ai.questions.map((q) => (
                  <tr key={q.question}>
                    <td className={`${td} text-slate-900`}>{q.question}</td>
                    {platforms.map((p) => {
                      const s = q.answers.find((z) => z.platform === p);
                      return (
                        <td key={p} className={td} title={s ? `Kilder: ${s.sources.join(", ") || "ingen"}\n\n${s.excerpt}` : undefined}>
                          {!s ? <span className="text-slate-400">-</span> : s.mentioned || s.cited ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">{s.cited ? "Kilde" : "Nævnt"}</span> : <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800">Ikke nævnt</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Advice text={a?.ai} />
        </Card>
      )}

      {x.mentions && x.mentions.shares.length > 0 && (
        <Card id="ai-google" title="Googles AI-svar i Danmark" sub="Hvor mange af Googles AI-svar, der nævner jer og konkurrenterne som kilde.">
          <table className="w-full text-sm">
            <thead><tr><th className={th}>Hjemmeside</th><th className={`${th} text-right`}>AI-svar der nævner dem</th></tr></thead>
            <tbody>
              {[...x.mentions.shares].sort((p, q) => q.mentions - p.mentions).map((s) => (
                <tr key={s.domain} className={s.own ? "bg-sky-50 font-semibold" : ""}><td className={td}>{s.domain}</td><td className={`${td} text-right tabular-nums`}>{nf.format(s.mentions)}</td></tr>
              ))}
            </tbody>
          </table>
          {x.mentions.questions.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-semibold text-slate-900">Spørgsmål hvor Google nævner jer</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{x.mentions.questions.slice(0, 10).map((q) => <li key={q.question}>{q.question}</li>)}</ul>
            </>
          )}
        </Card>
      )}

      {tp && (
        <Card id="trustpilot" title="Trustpilot" sub={tp.found ? "Stjerner, antal anmeldelser og om I svarer." : undefined}>
          {tp.found ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 p-3 text-center"><div className="text-2xl font-semibold tabular-nums">{tp.rating == null ? "-" : tp.rating.toLocaleString("da-DK", { maximumFractionDigits: 1 })}</div><div className="text-xs text-slate-600">stjerner</div></div>
                <div className="rounded-xl bg-slate-50 p-3 text-center"><div className="text-2xl font-semibold tabular-nums">{tp.reviews == null ? "-" : nf.format(tp.reviews)}</div><div className="text-xs text-slate-600">anmeldelser</div></div>
                <div className="rounded-xl bg-slate-50 p-3 text-center"><div className="text-2xl font-semibold tabular-nums">{tp.answered == null ? "-" : `${Math.round(tp.answered * 100)}%`}</div><div className="text-xs text-slate-600">besvaret</div></div>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-700">Vi fandt ingen profil på Trustpilot for hjemmesiden.</p>
          )}
          <Advice text={a?.trustpilot} />
        </Card>
      )}

      {x.cannibal.length > 0 && (
        <Card id="konkurrerende-sider" title="Jeres sider konkurrerer med hinanden" sub="Søgninger, hvor to eller flere af jeres egne sider ligger i Google. Så ved Google ikke, hvilken der er den rigtige.">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr><th className={th}>Søgning</th><th className={`${th} text-right`}>Søgninger/md.</th><th className={th}>Sider (plads i Google)</th></tr></thead>
              <tbody>
                {x.cannibal.map((k) => (
                  <tr key={k.keyword}>
                    <td className={`${td} text-slate-900`}>{k.keyword}</td>
                    <td className={`${td} text-right tabular-nums`}>{k.volume == null ? "-" : nf.format(k.volume)}</td>
                    <td className={`${td} text-slate-700`}>{k.pages.map((p) => <div key={p.url} className="break-all">{pathOf(p.url)} <span className="text-slate-400">nr. {p.rank}</span></div>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Advice text={a?.cannibal} />
        </Card>
      )}

      {c && (
        <Card id="hele-siden" title="Hele hjemmesiden gennemgået" sub={`${nf.format(c.pages)} sider læst${c.score != null ? `. Teknisk score ${c.score}/100` : ""}.`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Count n={c.broken.length} label="døde links" />
            <Count n={c.duplicateTitles.length + c.duplicateDescriptions.length} label="ens titler eller beskrivelser" />
            <Count n={c.alike.length} label="sider der næsten er ens" />
            <Count n={c.notShown.length} label="sider Google ikke må vise" />
            <Count n={c.thin.length} label="tynde sider (under 150 ord)" />
            <Count n={c.noH1.length} label="sider uden overskrift (H1)" />
            <Count n={c.redirectChains.length} label="omdirigeringskæder" />
            <Count n={c.orphans.length} label="sider ingen linker til" />
          </div>
          <div className="mt-4 space-y-3 text-sm">
            {c.broken.length > 0 && <Details title="Døde links">{c.broken.map((b, i) => <li key={i} className="break-all">{b.from} <span className="text-slate-400">linker til</span> {b.to} <span className="text-slate-400">({b.status ?? "svarer ikke"})</span></li>)}</Details>}
            {c.duplicateTitles.length > 0 && <Details title="Samme titel på flere sider">{c.duplicateTitles.map((d, i) => <li key={i}><span className="font-medium">&quot;{d.value}&quot;</span>: {d.pages.join(", ")}</li>)}</Details>}
            {c.duplicateDescriptions.length > 0 && <Details title="Samme beskrivelse på flere sider">{c.duplicateDescriptions.map((d, i) => <li key={i}><span className="font-medium">&quot;{d.value}&quot;</span>: {d.pages.join(", ")}</li>)}</Details>}
            {c.alike.length > 0 && <Details title="Sider der næsten er ens">{c.alike.map((d, i) => <li key={i} className="break-all">{d.url} <span className="text-slate-400">ligner</span> {d.with.join(", ")}</li>)}</Details>}
            {c.notShown.length > 0 && <Details title="Sider Google ikke må vise">{c.notShown.map((d, i) => <li key={i} className="break-all">{d.url} <span className="text-slate-400">({d.reason})</span></li>)}</Details>}
            {c.thin.length > 0 && <Details title="Tynde sider">{c.thin.map((d, i) => <li key={i} className="break-all">{d.url} <span className="text-slate-400">({d.words} ord)</span></li>)}</Details>}
            {c.slow.length > 0 && <Details title="Langsomme sider">{c.slow.map((d, i) => <li key={i} className="break-all">{d.url} <span className="text-slate-400">({(d.ms / 1000).toLocaleString("da-DK", { maximumFractionDigits: 1 })} sek.)</span></li>)}</Details>}
          </div>
          <Advice text={a?.crawl} />
        </Card>
      )}

      {a && a.trust.length > 0 && (
        <Card id="tillid" title="Viser siden, hvem I er?" sub="Det, Google og kunderne kigger efter, før de stoler på en virksomhed.">
          <ul className="divide-y divide-slate-100">
            {a.trust.map((t, i) => (
              <li key={i} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[t.status]}`}>{t.status === "ja" ? "Ja" : t.status === "nej" ? "Nej" : t.status === "delvis" ? "Delvis" : "Ikke relevant"}</span>
                <div className="min-w-0 text-sm"><div className="font-medium text-slate-900">{t.check}</div>{t.note && <div className="text-slate-600">{t.note}</div>}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {a && a.actions.length > 0 && (
        <Card id="udvidet-opgaver" title="Det skal I gøre" sub="De vigtigste opgaver fra den udvidede analyse, med effekt og arbejde.">
          <ol className="divide-y divide-slate-100">
            {a.actions.map((t, i) => (
              <li key={i} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{i + 1}. {t.title}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL[t.impact]}`}>Effekt: {t.impact}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL[t.effort]}`}>Arbejde: {t.effort}</span>
                </div>
                {t.why && <p className="mt-0.5 text-sm text-slate-600">{t.why}</p>}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {x.notes.length > 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Ikke alt kunne hentes denne gang: {x.notes.join(" ")}</p>}

      {team && (
        <div className="rounded-2xl border border-dashed border-violet-300 bg-violet-50/60 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-widest text-violet-700">Kun til os</div>
          <p className="mt-1 text-sm text-slate-800">Data til den udvidede analyse kostede ca. {nf.format(Math.round(x.costUsd * DKK_PER_USD * 100) / 100)} kr. hos DataForSEO ({x.costUsd.toLocaleString("da-DK", { maximumFractionDigits: 3 })} dollar). nextviewAI kommer oveni.</p>
        </div>
      )}
    </div>
  );
}

function pathOf(u: string) {
  try {
    const p = new URL(u);
    return p.pathname + p.search;
  } catch {
    return u;
  }
}

function Details({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="rounded-xl border border-slate-200 px-3 py-2">
      <summary className="cursor-pointer font-medium text-slate-900">{title}</summary>
      <ul className="mt-2 space-y-1 text-slate-700">{children}</ul>
    </details>
  );
}
