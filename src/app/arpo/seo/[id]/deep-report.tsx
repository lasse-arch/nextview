import type { AuditResult } from "@/lib/seo-audit/run";
import type { DeepResult } from "@/lib/seo-audit/deep";
import { PRIORITY_NAMES, REC_AREA_NAMES } from "@/lib/seo-audit/labels";
import { CopyButton } from "./audit-actions";
import { GoogleReport, googleNav } from "./google-report";

/*
 * The analysis's second half, shown at the bottom of the report: every point in depth (lib/seo-audit/deep.ts).
 * The team's view; the PDF carries the same.
 */

const PRIO: Record<1 | 2 | 3, string> = { 1: "bg-rose-50 text-rose-700", 2: "bg-amber-50 text-amber-800", 3: "bg-slate-100 text-slate-600" };
const LEVEL: Record<string, string> = { lav: "bg-slate-100 text-slate-600", mellem: "bg-sky-50 text-sky-800", høj: "bg-emerald-50 text-emerald-800", lille: "bg-emerald-50 text-emerald-800", stor: "bg-rose-50 text-rose-700" };

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function NowNew({ label, now, proposal }: { label: string; now: string; proposal: string }) {
  if (!now && !proposal) return null;
  return (
    <div className="grid gap-1 sm:grid-cols-[110px_1fr]">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="min-w-0 space-y-1 text-sm">
        <div className="break-words text-slate-500">{now || <span className="italic">(mangler)</span>}</div>
        {proposal && proposal !== now && (
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 break-words rounded-lg bg-emerald-50 px-2.5 py-1.5 text-emerald-900">{proposal}</div>
            <CopyButton text={proposal} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Every point in depth, inside the report (id "dybden"). */
export function DeepReport({ r, d, team = true }: { r: AuditResult; d: DeepResult; team?: boolean }) {
  // Where the site came in for every search, old and new - counted from the results, not nextviewAI's word.
  const position = new Map<string, number | null>();
  for (const x of [...(r.ai?.searches ?? []), ...d.newSearches]) position.set(x.query.trim().toLowerCase(), x.position);
  const nav = [
    ["overblik", "Overblik"],
    ...(d.google ? googleNav(d.google, d.googleAdvice) : []),
    d.findings.length > 1 && ["effekt", "Effekt og arbejde"],
    d.plan.length > 0 && ["plan", "Plan"],
    d.findings.length > 0 && ["fund", `Fund i dybden (${d.findings.length})`],
    d.pages.length > 0 && ["sider", `Side for side (${d.pages.length})`],
    d.content.length > 0 && ["indhold", "Indhold at skrive"],
    d.searches.length > 0 && ["soegninger", "Søgninger"],
    (d.competitors.length > 0 || d.competitorFacts.length > 0) && ["konkurrenter", "Konkurrenter"],
    d.ux.length > 0 && ["brugeroplevelse", "Brugeroplevelse"],
  ].filter(Boolean) as [string, string][];

  return (
    <div id="dybden" className="scroll-mt-4 space-y-5">
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">I dybden</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          {d.pagesRead} sider læst
          {d.newSearches.length ? `, ${d.newSearches.length} ekstra søgninger` : ""}
          {d.competitorFacts.length ? `, ${d.competitorFacts.length} konkurrenter sammenlignet` : ""}. Hvert punkt trin for trin med færdige tekster og kode.
        </p>
      </div>
      <nav aria-label="Indhold" className="sticky top-0 z-10 -mx-1 flex gap-1.5 overflow-x-auto bg-slate-50/95 px-1 py-2 backdrop-blur">
        {nav.map(([href, label]) => (
          <a key={href} href={`#${href}`} className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-slate-400">{label}</a>
        ))}
      </nav>

      {d.missing.length > 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">nextviewAI leverede ikke denne gang: {d.missing.join(", ")}. Resten står her. Kør analysen igen for at få det hele.</p>}

      <Section id="overblik" title="Overblik">
        <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-800">{d.overview || r.ai?.summary || "nextviewAI skrev ikke et overblik denne gang."}</p>
      </Section>

      {d.google && <GoogleReport g={d.google} a={d.googleAdvice} team={team} />}

      {d.findings.length > 1 && <EffortImpact findings={d.findings} />}

      {d.plan.length > 0 && (
        <Section id="plan" title="Plan" sub="Rækkefølgen, der giver mest først.">
          <div className="grid gap-3 md:grid-cols-3">
            {d.plan.map((ph, i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3">
                <div className="text-sm font-semibold text-slate-900">{ph.phase}</div>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                  {ph.items.map((it, k) => <li key={k} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />{it}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      )}

      {d.findings.length > 0 && (
        <Section id="fund" title="Fund i dybden" sub="Hvert punkt fra rapporten: hvad, hvorfor, trin for trin og et færdigt eksempel.">
          <ol className="space-y-4">
            {d.findings.map((f, i) => (
              <li key={i} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PRIO[f.priority as 1 | 2 | 3]}`}>{PRIORITY_NAMES[f.priority as 1 | 2 | 3]}</span>
                  <span className="text-xs text-slate-500">{REC_AREA_NAMES[f.area] ?? ""}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LEVEL[f.effort]}`}>Arbejde: {f.effort}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LEVEL[f.impact]}`}>Effekt: {f.impact}</span>
                </div>
                <h3 className="mt-2 font-semibold text-slate-900">{i + 1}. {f.title}</h3>
                {f.what && <p className="mt-1 text-sm text-slate-700"><span className="font-medium text-slate-900">Det har vi fundet: </span>{f.what}</p>}
                {f.why && <p className="mt-1 text-sm text-slate-700"><span className="font-medium text-slate-900">Derfor betyder det noget: </span>{f.why}</p>}
                {f.steps.length > 0 && (
                  <div className="mt-3">
                    <div className="text-sm font-medium text-slate-900">Sådan gør I</div>
                    <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-700">{f.steps.map((st, k) => <li key={k}>{st}</li>)}</ol>
                  </div>
                )}
                {f.example && (
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-slate-900">Eksempel</div>
                      <CopyButton text={f.example} />
                    </div>
                    <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">{f.example}</pre>
                  </div>
                )}
                {f.pages.length > 0 && <p className="mt-2 break-words text-xs text-slate-500">Sider: {f.pages.join(", ")}</p>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {d.pages.length > 0 && (
        <Section id="sider" title="Side for side" sub="Titel, beskrivelse og overskrift i dag, og et bedre forslag. Grøn = forslaget.">
          <ul className="space-y-4">
            {d.pages.map((p, i) => (
              <li key={i} className="rounded-xl border border-slate-200 p-4">
                <div className="break-words font-semibold text-slate-900">{p.path === "/" ? "Forsiden" : p.path}</div>
                {p.verdict && <p className="mt-0.5 text-sm text-slate-600">{p.verdict}</p>}
                <div className="mt-3 space-y-3">
                  <NowNew label="Titel" {...p.title} />
                  <NowNew label="Beskrivelse" {...p.description} />
                  <NowNew label="H1" {...p.h1} />
                </div>
                {p.missing.length > 0 && (
                  <div className="mt-3">
                    <div className="text-sm font-medium text-slate-900">Mangler</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{p.missing.map((m, k) => <li key={k}>{m}</li>)}</ul>
                  </div>
                )}
                {p.notes && <p className="mt-2 text-sm text-slate-600">{p.notes}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {d.content.length > 0 && (
        <Section id="indhold" title="Indhold at skrive" sub="Ud fra det, kunderne søger efter.">
          <div className="grid gap-3 md:grid-cols-2">
            {d.content.map((c, i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-4">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold text-slate-900">{c.topic}</span>
                  {c.format && <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-600">{c.format}</span>}
                </div>
                {c.why && <p className="mt-1 text-sm text-slate-600">{c.why}</p>}
                {c.outline.length > 0 && <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-sm text-slate-700">{c.outline.map((o, k) => <li key={k}>{o}</li>)}</ol>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {d.searches.length > 0 && (
        <Section id="soegninger" title="Søgninger" sub="Hvem vinder, hvorfor, og hvad der skal til for at komme med.">
          <ul className="divide-y divide-slate-100">
            {d.searches.map((q, i) => {
              const pos = position.get(q.query.trim().toLowerCase());
              return (
                <li key={i} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-medium text-slate-900">{q.query}</span>
                    {pos === undefined ? null : pos != null ? <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Nr. {pos}</span> : <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">Ikke fundet</span>}
                  </div>
                  {q.whoWins && <p className="mt-1 text-sm text-slate-700"><span className="font-medium">Vinder: </span>{q.whoWins}</p>}
                  {q.why && <p className="mt-0.5 text-sm text-slate-600">{q.why}</p>}
                  {q.howToWin && <p className="mt-1 text-sm text-slate-800"><span className="font-medium">Sådan kommer I med: </span>{q.howToWin}</p>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {(d.competitors.length > 0 || d.competitorFacts.length > 0) && (
        <Section id="konkurrenter" title="Konkurrenter" sub="Dem, der oftest står over jer i søgningerne. Tallene er målt på deres forsider.">
          <div className="space-y-4">
            {[...new Set([...d.competitorFacts.map((c) => c.host), ...d.competitors.map((c) => c.host)])].map((host) => {
              const f = d.competitorFacts.find((c) => c.host === host);
              const ai = d.competitors.find((c) => c.host === host);
              return (
                <div key={host} className="rounded-xl border border-slate-200 p-4">
                  <div className="font-semibold text-slate-900">{host}</div>
                  {f && (
                    <p className="mt-1 text-xs text-slate-500">
                      {f.words} ord på forsiden, {f.questions} spørgsmål som overskrifter, strukturerede data: {f.schema.join(", ") || "ingen"}
                      {f.title ? `. Titel: "${f.title}"` : ""}
                    </p>
                  )}
                  {ai && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {ai.strengths.length > 0 && <div><div className="text-sm font-medium text-emerald-800">Gør bedre</div><ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{ai.strengths.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
                      {ai.weaknesses.length > 0 && <div><div className="text-sm font-medium text-rose-800">Gør dårligere</div><ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">{ai.weaknesses.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
                    </div>
                  )}
                  {ai?.takeaway && <p className="mt-2 text-sm text-slate-800"><span className="font-medium">Tag med: </span>{ai.takeaway}</p>}
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {d.ux.length > 0 && (
        <Section id="brugeroplevelse" title="Brugeroplevelse" sub={`Set på skærmbilleder af ${[...new Set(d.shots.map((x) => x.label.toLowerCase()))].join(", ") || "siden"} på mobil og computer.`}>
          <ul className="divide-y divide-slate-100">
            {d.ux.map((x, i) => (
              <li key={i} className="py-3 first:pt-0 last:pb-0">
                <div className="text-xs text-slate-500">{[x.where, x.device === "begge" ? "mobil og computer" : x.device].filter(Boolean).join(", ")}</div>
                <p className="mt-0.5 text-sm font-medium text-slate-900">{x.problem}</p>
                {x.fix && <p className="mt-0.5 text-sm text-slate-700"><span className="font-medium">Ret det: </span>{x.fix}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/** The findings sorted by what they give against what they take: quick wins first. */
function EffortImpact({ findings }: { findings: DeepResult["findings"] }) {
  const big = (x: DeepResult["findings"][number]) => x.impact === "høj" || (x.impact === "mellem" && x.priority === 1);
  const groups: [string, string, DeepResult["findings"]][] = [
    ["Hurtige gevinster", "Giver meget og tager lidt. Start her.", findings.filter((x) => big(x) && x.effort === "lille")],
    ["Store løft", "Giver meget, men tager tid. Planlæg dem.", findings.filter((x) => big(x) && x.effort !== "lille")],
    ["Små forbedringer", "Giver mindre, men er hurtige.", findings.filter((x) => !big(x) && x.effort !== "stor")],
    ["Kan vente", "Giver mindre og tager tid.", findings.filter((x) => !big(x) && x.effort === "stor")],
  ];
  const tone = ["border-emerald-200 bg-emerald-50/60", "border-sky-200 bg-sky-50/60", "border-slate-200 bg-slate-50", "border-slate-200 bg-white"];
  return (
    <Section id="effekt" title="Effekt og arbejde" sub="Alle fund sorteret efter, hvad de giver, og hvor meget arbejde de kræver.">
      <div className="grid gap-3 sm:grid-cols-2">
        {groups.map(([title, sub, list], i) => (
          <div key={title} className={`rounded-xl border p-3 ${tone[i]}`}>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">{title}</div>
              <div className="text-xs text-slate-500">{list.length}</div>
            </div>
            <div className="text-xs text-slate-500">{sub}</div>
            {list.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm text-slate-800">{list.map((x, k) => <li key={k} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />{x.title}</li>)}</ul>
            ) : (
              <p className="mt-2 text-sm text-slate-400">Ingen</p>
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}
