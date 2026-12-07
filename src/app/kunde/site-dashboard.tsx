"use client";

import { useRef, useState, type ReactNode } from "react";
import type { Period } from "@/lib/periods";
import { periodText } from "@/lib/periods";
import type { DashRow, GoogleDash, SiteDash } from "@/lib/sites/customer-stats";
import type { CustomerSeo } from "@/lib/sites/seo-customer";
import { PortalPeriod } from "./portal-ui";
import { TEXT, type Lang } from "./text";

/*
 * The customer's own website numbers: two tabs (Hjemmeside, Google-søgning),
 * the period picker and a compare switch on top, number cards with the change
 * against the period before, curves for this period against the one before,
 * and lists with a thin bar under each row. Only numbers we have - the
 * tracking is cookie-free, so there are no sources, devices or countries.
 */

const ACCENT = "#0071e3";
const PREV = "#8e8e93";
const card = "min-w-0 rounded-3xl bg-white p-4 sm:p-5";

type Words = (typeof TEXT)["da"]["dash"];

/** A country's name from its code ("DK" -> Danmark), in the customer's language. */
function countryName(code: string, lang: Lang, other: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return other;
  try {
    return new Intl.DisplayNames([lang === "en" ? "en" : "da"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

const fmtN = (n: number, lang: Lang) => n.toLocaleString(lang === "en" ? "en-GB" : "da-DK");
const change = (v: number, prev: number) => (prev > 0 ? ((v - prev) / prev) * 100 : null);

function Change({ v, prev, words, lang, small = false }: { v: number; prev: number; words: Words; lang: Lang; small?: boolean }) {
  const c = change(v, prev);
  const size = small ? "text-[11.5px]" : "text-[12.5px]";
  if (c == null) return v > 0 ? <span className={`${size} font-semibold text-[#1e7a36]`}>↑ {words.newValue}</span> : <span className={`${size} text-[#8e8e93]`}>→ 0%</span>;
  const r = Math.round(c * 10) / 10;
  const txt = `${Math.abs(r).toLocaleString(lang === "en" ? "en-GB" : "da-DK", { maximumFractionDigits: 1 })}%`;
  if (r === 0) return <span className={`${size} text-[#8e8e93]`}>→ 0%</span>;
  return <span className={`${size} font-semibold ${r > 0 ? "text-[#1e7a36]" : "text-[#c4271a]"}`}>{r > 0 ? "↑" : "↓"} {txt}</span>;
}

const ICONS: Record<string, ReactNode> = {
  eye: <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />,
  tap: <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 15.5a1.5 1.5 0 0 1 2.5-1.7L9 16" />,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />,
  mail: <path d="M3 6h18v12H3z M3 7l9 6 9-6" />,
  cursor: <path d="M5 3l14 7-6 2-2 6L5 3Z" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z M20 20l-4-4" />,
  trophy: <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z M7 6H4a3 3 0 0 0 3 4 M17 6h3a3 3 0 0 1-3 4 M12 14v4 M8 21h8" />,
};

function Kpi({ label, icon, value, prev, note, compare, words, lang, suffix = "" }: { label: string; icon: keyof typeof ICONS; value: number; prev: number; note: string; compare: boolean; words: Words; lang: Lang; suffix?: string }) {
  return (
    <div className={card}>
      <div className="flex items-start justify-between gap-2 border-b border-black/[.06] pb-2.5">
        <p className="text-[14px] font-semibold leading-tight">{label}</p>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke={ACCENT} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {ICONS[icon]}
        </svg>
      </div>
      <div className="mt-2.5 h-4">{compare && <Change v={value} prev={prev} words={words} lang={lang} />}</div>
      <p className="mt-0.5 text-[28px] font-bold leading-tight tracking-tight tabular-nums sm:text-[32px]">
        {fmtN(value, lang)}
        {suffix}
      </p>
      <p className="mt-0.5 text-[12px] leading-snug text-[#6e6e73]">{note}</p>
    </div>
  );
}

/** A top for the axis that splits into four round steps. */
function niceMax(v: number): number {
  if (v <= 20) return Math.max(4, Math.ceil(v / 4) * 4);
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const dayLabel = (iso: string, lang: Lang) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "short", timeZone: "UTC" });

/** This period as a solid line with a light fill, the period before as a dashed grey line; hover shows the day. */
function Curve({ points, compare, words, lang, unit, labels = 8 }: { points: { day: string; v: number; prev: number }[]; compare: boolean; words: Words; lang: Lang; unit: string; /** About how many dates under the curve on a computer (half on a phone). */ labels?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const H = 220;
  const n = points.length;
  const max = niceMax(Math.max(1, ...points.map((p) => (compare ? Math.max(p.v, p.prev) : p.v))));
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / max) * H;
  const path = (key: "v" | "prev") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const area = `${path("v")} L${x(n - 1)},${H} L${x(0)},${H} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  // About `labels` dates on a computer, every other one of them on a phone.
  const every = Math.max(1, Math.ceil(n / labels));
  const onMove = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !n) return;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1)))));
  };
  const h = hover != null ? points[hover] : null;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#3a3a3c]">
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-4 rounded" style={{ background: ACCENT }} />
          {words.thisPeriod}
        </span>
        {compare && (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: PREV }} />
            {words.prevPeriod}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <div className="relative w-8 shrink-0 text-right text-[10.5px] tabular-nums text-[#8e8e93]" style={{ height: 180 }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / max) * 100}%` }}>
              {fmtN(t, lang)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            ref={box}
            className="relative touch-pan-y"
            style={{ height: 180 }}
            onPointerMove={(e) => onMove(e.clientX)}
            onPointerDown={(e) => onMove(e.clientX)}
            onPointerLeave={() => setHover(null)}
          >
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-black/[.05]" style={{ top: `${(1 - t / max) * 100}%` }} />
            ))}
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              <path d={area} fill={ACCENT} opacity={0.08} />
              {compare && <path d={path("prev")} fill="none" stroke={PREV} strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
              <path d={path("v")} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            {h && hover != null && (
              <>
                <div className="pointer-events-none absolute inset-y-0 w-px bg-black/20" style={{ left: `${(x(hover) / W) * 100}%` }} />
                <div className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(h.v) / H) * 100}%`, background: ACCENT }} />
                <div
                  className="pointer-events-none absolute top-1 z-10 min-w-[130px] rounded-xl bg-white px-3 py-2 text-[12px] shadow-[0_4px_20px_rgba(0,0,0,.12)]"
                  style={hover > n / 2 ? { right: `${100 - (x(hover) / W) * 100 + 2}%` } : { left: `${(x(hover) / W) * 100 + 2}%` }}
                >
                  <p className="font-semibold">{dayLabel(h.day, lang)}</p>
                  <p className="mt-0.5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[#3a3a3c]">
                      <span className="h-[2px] w-3" style={{ background: ACCENT }} />
                      {words.thisPeriod}
                    </span>
                    <span className="font-semibold tabular-nums">{fmtN(h.v, lang)}</span>
                  </p>
                  {compare && (
                    <p className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-1.5 text-[#3a3a3c]">
                        <span className="w-3 border-t-2 border-dashed" style={{ borderColor: PREV }} />
                        {words.prevPeriod}
                      </span>
                      <span className="tabular-nums">{fmtN(h.prev, lang)}</span>
                    </p>
                  )}
                  <p className="mt-0.5 text-[11px] text-[#8e8e93]">{unit}</p>
                </div>
              </>
            )}
          </div>
          <div className="relative mt-1.5 h-4 text-[10.5px] text-[#8e8e93]">
            {points.map((p, i) =>
              i % every === 0 && (n - 1 - i) * labels >= n ? (
                <span key={p.day} className={`absolute whitespace-nowrap ${i === 0 ? "" : "-translate-x-1/2"} ${(i / every) % 2 ? "hidden sm:inline" : ""}`} style={{ left: `${(x(i) / W) * 100}%` }}>
                  {dayLabel(p.day, lang)}
                </span>
              ) : null
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Name, number and change, with a thin bar under each row (relative to the biggest). */
function BarList({ rows, compare, words, lang, value }: { rows: DashRow[]; compare: boolean; words: Words; lang: Lang; value?: (r: DashRow) => string }) {
  if (!rows.length) return <p className="text-[13.5px] text-[#6e6e73]">{words.none}</p>;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${fmtN(r.value, lang)}`}>
          <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="min-w-0 truncate">{r.name}</span>
            <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
              <span className="font-semibold">{value ? value(r) : fmtN(r.value, lang)}</span>
              {compare && (
                <span className="w-[58px] text-right">
                  <Change v={r.value} prev={r.prev} words={words} lang={lang} small />
                </span>
              )}
            </span>
          </div>
          <div className="mt-1 h-[3px] rounded-full bg-black/[.05]">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: ACCENT }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** How many search words land in each band of places. */
function PlaceBars({ bands, words, lang }: { bands: { name: string; v: number }[]; words: Words; lang: Lang }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...bands.map((b) => b.v)));
  return (
    <div className="relative">
      <div className="flex h-[170px] items-end gap-3 border-b border-black/[.08] px-1 sm:gap-6">
        {bands.map((b, i) => (
          <div key={b.name} className="flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <span className="mb-1 text-[12px] font-semibold tabular-nums">{fmtN(b.v, lang)}</span>
            <div className="w-full max-w-[56px] rounded-t-[4px] transition-opacity" style={{ height: `${Math.max(1.5, (b.v / max) * 100)}%`, background: ACCENT, opacity: hover == null || hover === i ? 1 : 0.45 }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-3 px-1 sm:gap-6">
        {bands.map((b) => (
          <span key={b.name} className="min-w-0 flex-1 text-center text-[11.5px] leading-tight text-[#6e6e73]">
            {b.name}
          </span>
        ))}
      </div>
      {hover != null && (
        <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded-xl bg-white px-3 py-1.5 text-[12px] shadow-[0_4px_20px_rgba(0,0,0,.12)]">
          {bands[hover].name}: <b className="tabular-nums">{fmtN(bands[hover].v, lang)}</b> {words.searches}
        </div>
      )}
    </div>
  );
}

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className={card}>
      <h3 className="mb-3.5 border-b border-black/[.06] pb-2.5 text-[15px] font-semibold">{title}</h3>
      {children}
      {note && <p className="mt-3 text-[12px] text-[#6e6e73]">{note}</p>}
    </section>
  );
}

export function SiteDashboard({ title, lang, period, site, google, seo, children }: { title: string; lang: Lang; period: Period; site: SiteDash; google: GoogleDash | null; seo: CustomerSeo | null; children?: ReactNode }) {
  const T = TEXT[lang];
  const w = T.dash as Words;
  const s = T.seoSite;
  const hasGoogle = Boolean(google || seo);
  const [tab, setTab] = useState<"site" | "google">("site");
  const [compare, setCompare] = useState(true);
  const fmtDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "long", timeZone: "UTC" });
  const weekly = !google && seo?.google ? seo.google : null;

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate text-[22px] font-bold tracking-tight sm:text-[24px]">{title}</h2>
          {hasGoogle && (
            <div className="mt-2 inline-flex rounded-full bg-black/[.05] p-[3px]" role="tablist">
              {(["site", "google"] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition ${tab === k ? "bg-white text-[#1d1d1f] shadow-sm" : "text-[#6e6e73]"}`}>
                  {w.tabs[k]}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition ${compare ? "bg-[#0071e3] text-white" : "bg-white text-[#1d1d1f]"}`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M7 4v16M7 4 4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3" />
            </svg>
            {w.compare}
          </button>
          <div className="min-w-[200px]">
            <PortalPeriod value={period} lang={lang} />
          </div>
        </div>
      </div>
      {compare && (tab === "site" || google) && <p className="-mt-1 text-[12px] text-[#6e6e73]">{w.vsPeriod(periodText(site.prevRange, lang))}</p>}

      {tab === "site" ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {site.visitsSince && <Kpi label={w.visits} icon="eye" value={site.visits} prev={site.prevVisits} note={w.visitsNote} compare={compare} words={w} lang={lang} />}
            <Kpi label={w.views} icon="eye" value={site.views} prev={site.prevViews} note={w.viewsNote} compare={compare} words={w} lang={lang} />
            <Kpi label={w.actions} icon="cursor" value={site.actions} prev={site.prevActions} note={w.actionsNote} compare={compare} words={w} lang={lang} />
            {!site.visitsSince && <Kpi label={w.calls} icon="phone" value={site.calls} prev={site.prevCalls} note={w.callsNote} compare={compare} words={w} lang={lang} />}
            <Kpi label={w.leads} icon="mail" value={site.leads} prev={site.prevLeads} note={w.leadsNote} compare={compare} words={w} lang={lang} />
          </div>
          {site.visitsSince && site.visitsSince <= site.range.from ? (
            <Panel title={w.visitsOverTime} note={w.cookieFree}>
              <Curve points={site.daily.map((d) => ({ day: d.day, v: d.visits, prev: d.prevVisits }))} compare={compare} words={w} lang={lang} unit={w.visits} />
            </Panel>
          ) : (
            <Panel title={w.viewsOverTime} note={`${w.cookieFree}${site.visitsSince ? ` ${w.visitsSince(fmtDay(site.visitsSince))}` : ""}`}>
              <Curve points={site.daily.map((d) => ({ day: d.day, v: d.views, prev: d.prev }))} compare={compare} words={w} lang={lang} unit={w.views} />
            </Panel>
          )}
          {site.channels.length > 0 && (
            <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
              <Panel title={w.channels}>
                <BarList rows={site.channels.map((r) => ({ ...r, name: w.channelNames[r.name] ?? r.name }))} compare={compare} words={w} lang={lang} />
              </Panel>
              <Panel title={w.devices}>
                <BarList rows={site.devices.map((r) => ({ ...r, name: w.deviceNames[r.name] ?? r.name }))} compare={compare} words={w} lang={lang} />
              </Panel>
              <Panel title={w.countries}>
                <BarList rows={site.countries.map((r) => ({ ...r, name: countryName(r.name, lang, w.other) }))} compare={compare} words={w} lang={lang} />
              </Panel>
            </div>
          )}
          <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
            <Panel title={w.pages}>
              <BarList rows={site.pages} compare={compare} words={w} lang={lang} />
            </Panel>
            <Panel title={w.used}>
              <BarList rows={site.used} compare={compare} words={w} lang={lang} />
            </Panel>
          </div>
          {(site.actionPages.length > 0 || site.referrers.length > 0) && (
            <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
              {site.actionPages.length > 0 && (
                <Panel title={w.actionPages}>
                  <BarList rows={site.actionPages} compare={compare} words={w} lang={lang} />
                </Panel>
              )}
              {site.referrers.length > 0 && (
                <Panel title={w.referrers}>
                  <BarList rows={site.referrers.map((r) => ({ ...r, name: r.name === "andet" ? w.other : r.name }))} compare={compare} words={w} lang={lang} />
                </Panel>
              )}
            </div>
          )}
          {children}
        </>
      ) : (
        <>
          {google ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <Kpi label={w.clicks} icon="cursor" value={google.clicks} prev={google.prevClicks} note={w.clicksNote} compare={compare} words={w} lang={lang} />
                <Kpi label={w.impressions} icon="eye" value={google.impressions} prev={google.prevImpressions} note={w.impressionsNote} compare={compare} words={w} lang={lang} />
                <Kpi label={w.top3} icon="trophy" value={google.top3} prev={google.prevTop3} note={w.top3Note} compare={compare} words={w} lang={lang} />
                <Kpi label={w.top10} icon="trophy" value={google.top10} prev={google.prevTop10} note={w.top10Note} compare={compare} words={w} lang={lang} />
              </div>
              {google.daily.length > 1 && (
                <>
                  <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
                    <Panel title={w.clicksOverTime}>
                      <Curve points={google.daily.map((d) => ({ day: d.day, v: d.clicks, prev: d.prevClicks }))} compare={compare} words={w} lang={lang} unit={w.clicks} labels={5} />
                    </Panel>
                    <Panel title={w.impressionsOverTime}>
                      <Curve points={google.daily.map((d) => ({ day: d.day, v: d.impressions, prev: d.prevImpressions }))} compare={compare} words={w} lang={lang} unit={w.impressions} labels={5} />
                    </Panel>
                  </div>
                  {google.through && <p className="-mt-1 px-1 text-[12px] text-[#6e6e73]">{w.lag(fmtDay(google.through))}</p>}
                </>
              )}
              <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
                <Panel title={w.queries}>
                  <BarList
                    rows={google.queries.map((q) => ({ name: q.query, value: q.clicks, prev: q.prevClicks }))}
                    compare={compare}
                    words={w}
                    lang={lang}
                    value={(r) => {
                      const q = google.queries.find((x) => x.query === r.name)!;
                      return w.queryValue(q.clicks, q.impressions);
                    }}
                  />
                </Panel>
                <Panel title={w.places} note={w.placesNote(google.places.total)}>
                  <PlaceBars
                    bands={[google.places.top3, google.places.top10, google.places.top20, google.places.rest].map((v, i) => ({ name: w.placeNames[i], v }))}
                    words={w}
                    lang={lang}
                  />
                </Panel>
              </div>
            </>
          ) : weekly ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <Kpi label={w.clicks} icon="cursor" value={weekly.clicks} prev={weekly.prevClicks} note={w.clicksNote} compare={compare} words={w} lang={lang} />
                <Kpi label={w.impressions} icon="eye" value={weekly.impressions} prev={weekly.prevImpressions} note={w.impressionsNote} compare={compare} words={w} lang={lang} />
              </div>
              <p className="-mt-1 px-1 text-[12px] text-[#6e6e73]">{w.weekly(fmtDay(seo!.at.slice(0, 10)))}</p>
              {weekly.queries.length > 0 && (
                <Panel title={w.queries}>
                  <BarList rows={weekly.queries.map((q) => ({ name: q.query, value: q.clicks, prev: 0 }))} compare={false} words={w} lang={lang} />
                </Panel>
              )}
            </>
          ) : (
            <section className={card}>
              <p className="text-[14px] text-[#3a3a3c]">{s.noGoogle}</p>
            </section>
          )}
          {seo && (seo.ai || seo.words.length > 0) && (
            <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
              {seo.words.length > 0 && (
                <Panel title={w.words} note={w.wordsNote}>
                  <ul className="divide-y divide-black/[.06]">
                    {seo.words.map((x) => (
                      <li key={x.query} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
                        <span className="min-w-0 truncate">{x.query}</span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span className={x.position != null && x.position <= 3 ? "font-semibold text-[#1e7a36]" : x.position == null ? "text-[#8e8e93]" : "font-semibold"}>{x.position ?? s.notTop}</span>
                          {x.before !== x.position && <span className="block text-[11px] text-[#8e8e93]">{s.was(x.before)}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              {seo.ai && (
                <Panel title={s.ai}>
                  <p className="text-[32px] font-bold leading-tight tracking-tight tabular-nums">{seo.ai.share}%</p>
                  <p className="mt-0.5 text-[12.5px] text-[#6e6e73]">{s.aiNote(seo.ai.named, seo.ai.asked)}</p>
                  <div className="mt-3 h-[6px] rounded-full bg-black/[.05]">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(1, seo.ai.share)}%`, background: ACCENT }} />
                  </div>
                </Panel>
              )}
            </div>
          )}
          {seo && seo.done.length > 0 && (
            <Panel title={s.done}>
              <ul className="divide-y divide-black/[.06]">
                {seo.done.map((d, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
                    <span className="min-w-0">
                      <span className="block">{d.kinds.map((k) => s.kinds[k] ?? k).join(", ")}</span>
                      <span className="block text-[12px] text-[#6e6e73]">
                        {d.page || s.front}, {fmtDay(d.at.slice(0, 10))}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] ${d.verdict === "bedre" ? "bg-[#e9f7ee] text-[#1e7a36]" : "bg-[#f2f2f7] text-[#6e6e73]"}`}>{d.verdict ? s.verdict[d.verdict] : s.measuring}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
