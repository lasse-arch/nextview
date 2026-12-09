"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { adOverview, adRefresh } from "@/lib/actions/ad-overview";
import { kr, overviewOf, statusText, MIN_DAYS, MIN_SPEND, type Grade, type OverviewData } from "@/lib/sites/ad-overview";
import { Choice, Group, smallBtn } from "./ui";
import { LandingFunnelView } from "./landing-funnel";

/*
 * Annoncer → Overblik: every campaign Arpo made in Meta on one page, day by day - the numbers Meta gives each night
 * (lib/sites/ad-sync.ts) and Arpo's own henvendelser. The verdict per ad suggests; it never switches anything.
 */

const RANGES = [
  ["7", "7 dage"],
  ["30", "30 dage"],
  ["90", "90 dage"],
] as const;
type Metric = "leads" | "clicks" | "spend";
const METRICS = [
  ["leads", "Henvendelser"],
  ["clicks", "Klik"],
  ["spend", "Brugt"],
] as const;

const GRADE: Record<Grade, { text: string; cls: string; mark: string }> = {
  god: { text: "God", cls: "text-[#248a3d]", mark: "▲" },
  middel: { text: "Middel", cls: "text-[#b25000]", mark: "●" },
  daarlig: { text: "Dårlig", cls: "text-[#d70015]", mark: "▼" },
  tidligt: { text: "For tidligt", cls: "text-[#8e8e93]", mark: "" },
};
const TONE = { run: "bg-[#e3f5e8] text-[#1d6b31]", plan: "bg-[#e6f0fd] text-[#0b57b8]", pause: "bg-[#efeff4] text-[#3a3a3c]", bad: "bg-[#fde8ea] text-[#a1000f]" };

const num = (n: number) => Math.round(n).toLocaleString("da-DK");
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("da-DK", { day: "numeric", month: "short" });

/** The change against the period before, as an arrow and a number. `lower` = less is better (price). */
function Delta({ now, prev, money, lower }: { now: number | null; prev: number | null; money?: boolean; lower?: boolean }) {
  if (now === null || prev === null || (now === 0 && prev === 0)) return <div className="mt-0.5 text-[12px] text-[#8e8e93]">-</div>;
  const diff = now - prev;
  if (Math.abs(diff) < 0.5) return <div className="mt-0.5 text-[12px] text-[#8e8e93]">Uændret</div>;
  const better = lower ? diff < 0 : diff > 0;
  const words = money ? kr(Math.abs(diff)) : prev ? `${Math.round((Math.abs(diff) / prev) * 100)} %` : num(Math.abs(diff));
  return (
    <div className={`mt-0.5 text-[12px] font-medium ${better ? "text-[#248a3d]" : "text-[#d70015]"}`}>
      {diff > 0 ? "▲" : "▼"} {words}
    </div>
  );
}

function Tile({ k, v, children }: { k: string; v: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">
      <div className="text-[13px] text-[#6e6e73]">{k}</div>
      <div className="mt-0.5 whitespace-nowrap text-[22px] font-semibold tabular-nums tracking-tight text-[#1d1d1f]">{v}</div>
      {children}
    </div>
  );
}

/** One bar per day, one series; hover (or tap) a day for its numbers. */
function Chart({ series, metric }: { series: { day: string; spend: number; clicks: number; leads: number }[]; metric: Metric }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 200;
  const pad = { l: 36, r: 8, t: 10, b: 22 };
  const max = Math.max(1, ...series.map((s) => s[metric]));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const ticks = [0, top / 2, top];
  const bw = (W - pad.l - pad.r) / series.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const every = Math.ceil(series.length / 7);
  const h = hover !== null ? series[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-[200px] w-full" preserveAspectRatio="none" role="img" aria-label="Dag for dag" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgba(0,0,0,.07)" vectorEffect="non-scaling-stroke" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8e8e93">
              {num(t)}
            </text>
          </g>
        ))}
        {series.map((s, i) => {
          const v = s[metric];
          const x = pad.l + i * bw;
          const bh = H - pad.b - y(v);
          return (
            <g key={s.day} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={x} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              {v > 0 && <rect x={x + Math.min(2, bw * 0.15)} y={y(v)} width={Math.max(1, bw - Math.min(4, bw * 0.3))} height={Math.max(1, bh)} rx={Math.min(4, bw / 3)} fill={hover === i ? "#0058b0" : "#0071e3"} />}
              {i % every === 0 && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#8e8e93">
                  {dayLabel(s.day)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 rounded-[10px] bg-white px-2.5 py-2 text-[12px] shadow-[0_8px_24px_rgba(0,0,0,.12)] ring-1 ring-black/[.06]" style={{ left: `clamp(0px, calc(${((hover! + 0.5) / series.length) * 100}% - 70px), calc(100% - 150px))` }}>
          <b className="block text-[13px]">{new Date(`${h.day}T12:00:00Z`).toLocaleDateString("da-DK", { weekday: "short", day: "numeric", month: "short" })}</b>
          {h.leads} henvendelser
          <br />
          {num(h.clicks)} klik
          <br />
          {kr(h.spend)} brugt
        </div>
      )}
    </div>
  );
}

export function AdOverview({ siteId, onPlan }: { siteId: string; onPlan?: () => void }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [campaign, setCampaign] = useState("");
  const [metric, setMetric] = useState<Metric>("leads");
  const [table, setTable] = useState(false);
  const [busy, start] = useTransition();

  useEffect(() => {
    let on = true;
    adOverview(siteId)
      .then((r) => on && (r.ok ? setData(r.data) : setError(r.error)))
      .catch(() => on && setError("Kunne ikke hente overblikket."));
    return () => {
      on = false;
    };
  }, [siteId]);

  const o = useMemo(() => (data ? overviewOf(data, Number(range), campaign) : null), [data, range, campaign]);
  const refresh = () =>
    start(async () => {
      setError("");
      const r = await adRefresh(siteId);
      if (r.ok) setData(r.data);
      else setError(r.error);
    });

  if (!data) return <p className="px-1 text-[13px] text-[#8e8e93]">{error || "Henter overblikket…"}</p>;
  if (!data.campaigns.length)
    return (
      <div className="@container space-y-4">
        <Group title="Overblik">
          <p className="text-[14px] text-[#6e6e73]">Når en kampagne er oprettet i Meta fra Arpo, kommer tallene her dag for dag: hvad den har brugt, klik, henvendelser og hvilke annoncer der virker bedst. Google kommer med, når adgangen til Google Ads er på plads.</p>
        </Group>
        <LandingFunnelView siteId={siteId} days={30} campaign="" />
      </div>
    );

  const n = Number(range);
  const camps = data.campaigns.filter((c) => !campaign || c.id === campaign);
  const daily = camps.filter((c) => c.status === "ACTIVE").reduce((s, c) => s + c.daily, 0);
  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-[230px] max-w-full">
          <Choice value={range} options={RANGES} onChange={setRange} />
        </div>
        <select className="ml-auto max-w-full rounded-[10px] bg-white px-3 py-1.5 text-[14px] ring-1 ring-black/[.08]" value={campaign} onChange={(e) => setCampaign(e.target.value)} aria-label="Kampagne">
          <option value="">Alle kampagner</option>
          {data.campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" className={smallBtn} disabled={busy} onClick={refresh}>
          {busy ? "Henter…" : "Hent tallene nu"}
        </button>
      </div>
      {error && <p className="px-1 text-[13px] text-[#d70015]">{error}</p>}

      {o && (
        <>
          <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
            <Tile k="Brugt" v={kr(o.spend)}>
              <div className="mt-0.5 text-[12px] text-[#6e6e73]">{daily ? `${kr(daily)} om dagen nu` : "Intet kører nu"}</div>
            </Tile>
            <Tile k="Klik til siden" v={num(o.clicks)}>
              <Delta now={o.clicks} prev={o.clicksPrev} />
            </Tile>
            <Tile k="Henvendelser" v={num(o.leads)}>
              <Delta now={o.leads} prev={o.leadsPrev} />
            </Tile>
            <Tile k="Pris pr. henvendelse" v={o.cpl === null ? "-" : kr(o.cpl)}>
              <Delta now={o.cpl} prev={o.cplPrev} money lower />
            </Tile>
          </div>

          <p className="-mt-1 px-1 text-[12px] text-[#8e8e93]">Pilene sammenligner med de {n} dage før.</p>
          <Group
            title="Dag for dag"
            aside={
              <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => setTable((t) => !t)}>
                {table ? "Vis som graf" : "Vis som tabel"}
              </button>
            }
          >
            {table ? (
              <div className="max-h-[320px] overflow-auto">
                <table className="w-full text-[13px] tabular-nums">
                  <thead className="sticky top-0 bg-white text-left text-[12px] text-[#6e6e73]">
                    <tr>
                      <th className="py-1.5 font-medium">Dag</th>
                      <th className="py-1.5 text-right font-medium">Henvendelser</th>
                      <th className="py-1.5 text-right font-medium">Klik</th>
                      <th className="py-1.5 text-right font-medium">Brugt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...o.series].reverse().map((s) => (
                      <tr key={s.day} className="border-t border-black/[.06]">
                        <td className="py-1.5">{dayLabel(s.day)}</td>
                        <td className="py-1.5 text-right">{s.leads}</td>
                        <td className="py-1.5 text-right">{num(s.clicks)}</td>
                        <td className="py-1.5 text-right">{kr(s.spend)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <>
                <div className="w-[300px] max-w-full">
                  <Choice value={metric} options={METRICS} onChange={setMetric} />
                </div>
                <Chart series={o.series} metric={metric} />
              </>
            )}
          </Group>

          <Group
            title="Annoncerne"
            aside={
              onPlan && (
                <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={onPlan}>
                  Planlæg en kampagne
                </button>
              )
            }
            hint={`Henvendelser pr. annonce er Metas egen optælling (pixel). Tallene øverst er Arpos egne henvendelser. En annonce vurderes først efter ${MIN_DAYS} dage og ${kr(MIN_SPEND)}, mod kundens egne andre annoncer. Arpo slår aldrig noget til eller fra af sig selv.`}
          >
            {o.rows.length ? (
              <ul className="-my-1 divide-y divide-black/[.06]">
                {o.rows.map((r) => {
                  const st = statusText(r.status);
                  const g = GRADE[r.grade];
                  return (
                    <li key={r.id} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[15px] font-medium leading-snug">{r.name || "Annonce"}</div>
                          {!campaign && <div className="text-[12px] text-[#8e8e93]">{r.campaign}</div>}
                        </div>
                        <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold ${TONE[st.tone]}`}>{st.text}</span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-4 gap-2 text-[13px] tabular-nums">
                        {(
                          [
                            ["Brugt", kr(r.spend)],
                            ["Klik", num(r.clicks)],
                            ["Henv.", String(r.leads)],
                            ["Pr. henv.", r.cpl === null ? "-" : kr(r.cpl)],
                          ] as const
                        ).map(([k, v]) => (
                          <div key={k} className="min-w-0">
                            <div className="text-[11px] text-[#8e8e93]">{k}</div>
                            <div className="truncate font-medium">{v}</div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-1.5 text-[13px] leading-snug">
                        <span className={`font-semibold ${g.cls}`}>
                          {g.mark} {g.text}
                        </span>{" "}
                        <span className="text-[#6e6e73]">{r.note}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[14px] text-[#6e6e73]">Ingen tal fra Meta endnu. De hentes hver nat, eller tryk Hent tallene nu.</p>
            )}
          </Group>
          <LandingFunnelView siteId={siteId} days={n} campaign={campaign} />
          {data.fetchedAt && <p className="px-1 text-[12px] text-[#8e8e93]">Hentet fra Meta {new Date(data.fetchedAt).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Google kommer med, når adgangen til Google Ads er på plads.</p>}
        </>
      )}
    </div>
  );
}
