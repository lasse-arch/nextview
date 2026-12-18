import { MAX_USD, type GoogleData } from "@/lib/seo-audit/google-data";
import type { GoogleAdvice } from "@/lib/seo-audit/deep";
import { answerWord, monthShort, rankText } from "@/lib/seo-audit/google-labels";

/*
 * Google's own data in the analysis (lib/seo-audit/google-data.ts) and nextviewAI's reading of it: placements,
 * the Google profiles, the reviews, the gaps, 12 months and the links. The team's view; the PDF carries the same
 * (report-html.ts) except the price, which is only for us.
 */

const nf = new Intl.NumberFormat("da-DK");
const num = (n: number | null | undefined) => (n == null ? "-" : nf.format(n));
/** Line colours: the customer in blue, the competitors in greys (draft approved 18 Dec 2026). */
const LINES = ["#2563eb", "#64748b", "#94a3b8", "#cbd5e1"];

function Card({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Rank({ n }: { n: number | null | undefined }) {
  const t = rankText(n);
  return <span className={n == null ? "text-slate-400" : n <= 3 ? "font-semibold text-emerald-700" : n <= 10 ? "font-medium text-slate-900" : "text-slate-700"}>{t}</span>;
}

function Chip({ tone, children }: { tone: "good" | "bad" | "none"; children: React.ReactNode }) {
  const c = tone === "good" ? "bg-emerald-50 text-emerald-800" : tone === "bad" ? "bg-rose-50 text-rose-800" : "bg-slate-100 text-slate-600";
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${c}`}>{children}</span>;
}

const th = "px-2 pb-1.5 text-left text-xs font-medium text-slate-500 first:pl-0";
const td = "border-t border-slate-100 px-2 py-2 align-top first:pl-0";

export function googleNav(g: GoogleData, a: GoogleAdvice | null | undefined): [string, string][] {
  return [
    g.words.length > 0 && ["placeringer", "Placeringer"],
    g.profiles.length > 0 && ["google-profil", "Google-profilen"],
    g.gaps.length > 0 && ["huller", "Søgeord I ikke er med på"],
    g.history.length > 0 && ["udvikling", "12 måneder"],
    g.links.length > 0 && ["links", "Links udefra"],
    !!a?.summary && ["google-overblik", "Googles tal"],
  ].filter(Boolean) as [string, string][];
}

export function GoogleReport({ g, a, team }: { g: GoogleData; a: GoogleAdvice | null | undefined; team: boolean }) {
  const words = [...g.words].sort((x, y) => (y.volume ?? -1) - (x.volume ?? -1));
  const anyMaps = words.some((w) => w.maps !== undefined);
  const needByGap = new Map((a?.gaps ?? []).map((x) => [x.keyword.trim().toLowerCase(), x.need]));
  const gaps = g.gaps.filter((x) => needByGap.size === 0 || needByGap.has(x.keyword.toLowerCase())).slice(0, 15);
  const linkHow = new Map((a?.links ?? []).map((x) => [x.domain.trim().toLowerCase(), x.how]));
  const chances = (linkHow.size ? g.linkChances.filter((c) => linkHow.has(c.domain)) : g.linkChances).slice(0, 10);

  return (
    <div className="space-y-5">
      {a?.summary && (
        <Card id="google-overblik" title="Det siger Googles tal" sub="nextviewAI har læst alle tallene herunder.">
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-800">{a.summary}</p>
        </Card>
      )}

      {words.length > 0 && (
        <Card
          id="placeringer"
          title={g.reach === "hele landet" ? "Placeringer i hele Danmark" : `Placeringer i ${g.place}`}
          sub={`Googles rigtige resultater ${g.reach === "hele landet" ? "fra hele Danmark, fordi kunderne kommer fra hele landet" : `målt fra ${g.place}, hvor kunderne er`}, på mobil og computer, ned til plads 100${g.other ? `. Og på mobil fra ${g.other}` : ""}. Med om I er med i kortet og i Googles AI-svar.`}
        >
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <th className={th}>Søgeord</th>
                  <th className={`${th} text-right`}>Søgninger/md.</th>
                  <th className={`${th} text-right`}>Mobil</th>
                  <th className={`${th} text-right`}>Computer</th>
                  {g.other && <th className={`${th} text-right`}>Mobil, {g.other}</th>}
                  {anyMaps && <th className={`${th} text-right`}>Kortet</th>}
                  <th className={th}>AI-svar</th>
                  <th className={th}>Øverst nu</th>
                </tr>
              </thead>
              <tbody>
                {words.map((w) => (
                  <tr key={w.keyword}>
                    <td className={`${td} text-slate-900`}>{w.keyword}</td>
                    <td className={`${td} text-right tabular-nums text-slate-700`}>{num(w.volume)}</td>
                    <td className={`${td} text-right tabular-nums`}><Rank n={w.mobile} /></td>
                    <td className={`${td} text-right tabular-nums`}><Rank n={w.desktop} /></td>
                    {g.other && <td className={`${td} text-right tabular-nums`}><Rank n={w.other} /></td>}
                    {anyMaps && <td className={`${td} text-right tabular-nums`}>{w.maps === undefined ? <span className="text-slate-400">-</span> : <Rank n={w.maps} />}</td>}
                    <td className={td}>{w.ai === undefined ? <span className="text-slate-400">-</span> : !w.ai ? <Chip tone="none">Intet AI-svar</Chip> : w.aiCites ? <Chip tone="good">Nævner jer</Chip> : <span title={(w.aiSources ?? []).join(", ")}><Chip tone="bad">Nævner andre</Chip></span>}</td>
                    <td className={`${td} break-all text-slate-700`}>{w.top ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">Grøn = top 3. &quot;Ikke i top 100&quot; = Google viser jer ikke på de første 100 pladser. Kortet = jeres plads i Google Maps.</p>
        </Card>
      )}

      {g.profiles.length > 0 && (
        <Card id="google-profil" title="Google-profilen mod konkurrenterne" sub="Det, folk ser i Google Maps, før de klikker: stjerner, anmeldelser og hvor godt profilen er udfyldt.">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr>
                  <th className={th}>Virksomhed</th>
                  <th className={`${th} text-right`}>Stjerner</th>
                  <th className={`${th} text-right`}>Anmeldelser</th>
                  <th className={th}>Kategori</th>
                  <th className={`${th} text-right`}>Billeder</th>
                  <th className={th}>Svarer på anmeldelser</th>
                </tr>
              </thead>
              <tbody>
                {g.profiles.map((p, i) => (
                  <tr key={`${p.name}-${i}`} className={p.own ? "bg-sky-50 font-semibold" : ""}>
                    <td className={`${td} text-slate-900`}>
                      {p.name || "-"}
                      {p.own && p.claimed === false && <div className="text-xs font-medium text-rose-700">Profilen er ikke overtaget af jer</div>}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{p.rating == null ? "-" : p.rating.toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                    <td className={`${td} text-right tabular-nums`}>{num(p.reviews)}</td>
                    <td className={td}>{p.category ?? "-"}</td>
                    <td className={`${td} text-right tabular-nums`}>{num(p.photos)}</td>
                    <td className={td}>{answerWord(p.answered)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {a?.maps && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">{a.maps}</p>}
        </Card>
      )}

      {a && (a.reviews.praise.length > 0 || a.reviews.complaints.length > 0) && (
        <Card id="anmeldelser" title="Hvad kunderne skriver" sub={`nextviewAI har læst de ${g.reviews.length} nyeste anmeldelser på Google.`}>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="font-semibold text-emerald-700">Det roser de</div>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-800">{a.reviews.praise.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div>
              <div className="font-semibold text-rose-700">Det klager de over</div>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-800">{a.reviews.complaints.length ? a.reviews.complaints.map((x, i) => <li key={i}>{x}</li>) : <li>Intet, der går igen.</li>}</ul>
            </div>
          </div>
          {a.reviews.advice && <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-700">{a.reviews.advice}</p>}
        </Card>
      )}

      {gaps.length > 0 && (
        <Card id="huller" title="Søgeord I ikke er med på" sub="Søgninger, hvor konkurrenterne ligger på Googles første side, og I ikke er i top 20.">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr>
                  <th className={th}>Søgeord</th>
                  <th className={`${th} text-right`}>Søgninger/md.</th>
                  <th className={th}>Hvem ligger der</th>
                  <th className={th}>Det skal der til</th>
                </tr>
              </thead>
              <tbody>
                {gaps.map((x) => (
                  <tr key={x.keyword}>
                    <td className={`${td} text-slate-900`}>{x.keyword}</td>
                    <td className={`${td} text-right tabular-nums`}>{num(x.volume)}</td>
                    <td className={`${td} text-slate-700`}>{x.rival} (nr. {x.rank})</td>
                    <td className={`${td} text-slate-700`}>{needByGap.get(x.keyword.toLowerCase()) ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {g.history.length > 0 && <History g={g} />}

      {g.links.length > 0 && (
        <Card id="links" title="Links udefra" sub="Sider, der linker til hjemmesiden. Google ser dem som anbefalinger.">
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr>
                  <th className={th}>Hjemmeside</th>
                  <th className={`${th} text-right`}>Sider der linker</th>
                  <th className={`${th} text-right`}>Links i alt</th>
                  <th className={`${th} text-right`}>Styrke (0-1000)</th>
                </tr>
              </thead>
              <tbody>
                {[...g.links].sort((x, y) => Number(y.own) - Number(x.own) || y.referringDomains - x.referringDomains).map((l) => (
                  <tr key={l.domain} className={l.own ? "bg-sky-50 font-semibold" : ""}>
                    <td className={`${td} break-all`}>{l.domain}</td>
                    <td className={`${td} text-right tabular-nums`}>{num(l.referringDomains)}</td>
                    <td className={`${td} text-right tabular-nums`}>{num(l.backlinks)}</td>
                    <td className={`${td} text-right tabular-nums`}>{num(l.rank)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {chances.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold text-slate-900">Steder at få et link</h3>
              <p className="text-sm text-slate-500">De stærkeste sider, der linker til konkurrenterne, men ikke til jer.</p>
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {chances.map((c) => (
                  <li key={c.domain} className="py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="break-all font-medium text-slate-900">{c.domain}</span>
                      <span className="text-xs text-slate-500">styrke {num(c.rank)}, linker til {c.linksTo.join(", ")}</span>
                    </div>
                    {linkHow.get(c.domain) && <p className="mt-0.5 text-slate-700">{linkHow.get(c.domain)}</p>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      {g.notes.length > 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Ikke alt kunne hentes fra Google denne gang: {g.notes.join(" ")}</p>}

      {team && (
        <div className="rounded-2xl border border-dashed border-violet-300 bg-violet-50/60 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-widest text-violet-700">Kun til os</div>
          <p className="mt-1 text-sm text-slate-800">
            Google-data i denne analyse kostede ca. {nf.format(Math.round(g.costUsd * DKK_PER_USD * 100) / 100)} kr. ({g.costUsd.toLocaleString("da-DK", { maximumFractionDigits: 3 })} dollar hos DataForSEO). Loft pr. analyse: {MAX_USD_LABEL}.
          </p>
        </div>
      )}
    </div>
  );
}

/** Rough rate for showing DataForSEO's dollars in kroner (only the team's own price note). */
const DKK_PER_USD = 7;
const MAX_USD_LABEL = `${MAX_USD} dollar (ca. ${MAX_USD * DKK_PER_USD} kr.)`;

function History({ g }: { g: GoogleData }) {
  const series = [...g.history].sort((x, y) => Number(y.own) - Number(x.own)).slice(0, 4);
  const months = [...new Set(series.flatMap((s) => s.months.map((m) => m.month)))].sort().slice(-13);
  const max = Math.max(1, ...series.flatMap((s) => s.months.map((m) => m.etv)));
  const W = 900;
  const H = 200;
  const L = 48;
  const T = 12;
  const B = 28;
  const x = (i: number) => L + (months.length <= 1 ? 0 : (i * (W - L - 8)) / (months.length - 1));
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  return (
    <Card id="udvikling" title="Udviklingen de sidste 12 måneder" sub="Googles skøn over besøg fra søgninger hver måned, jer mod de største konkurrenter.">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Besøg fra Google pr. måned">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="#e2e8f0" />
            <text x={L - 6} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{nf.format(Math.round(max * f))}</text>
          </g>
        ))}
        {months.map((m, i) => (i % 2 === 0 || i === months.length - 1 ? <text key={m} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#94a3b8">{monthShort(m)}</text> : null))}
        {[...series].reverse().map((s) => {
          const k = series.indexOf(s);
          const pts = months.map((m, i) => {
            const v = s.months.find((q) => q.month === m);
            return v ? { i, v: v.etv } : null;
          }).filter((p): p is { i: number; v: number } => p != null);
          return (
            <g key={s.domain}>
              <polyline fill="none" stroke={LINES[k]} strokeWidth={s.own ? 2.5 : 2} strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} />
              {pts.map((p) => (
                <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={8} fill="transparent">
                  <title>{`${s.domain}, ${monthShort(months[p.i])}: ${nf.format(p.v)} besøg`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
        {series.map((s, k) => (
          <span key={s.domain} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: LINES[k] }} />
            {s.domain}
            {s.own ? " (jer)" : ""}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-slate-500">Se tallene</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className={th}>Måned</th>
                {series.map((s) => <th key={s.domain} className={`${th} text-right`}>{s.domain}</th>)}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m}>
                  <td className={td}>{monthShort(m, true)}</td>
                  {series.map((s) => <td key={s.domain} className={`${td} text-right tabular-nums`}>{num(s.months.find((q) => q.month === m)?.etv)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}
