"use client";

import { useState } from "react";
import { blockName } from "@/lib/sites/distinct";
import type { SiteResults } from "@/lib/sites/results";
import { TIME_STEPS } from "@/lib/sites/time-steps";
import type { Go } from "./stages";
import { Group, smallBtn } from "./ui";

/*
 * Resultater: what the published site does - visits, actions (phone, e-mail,
 * forms, the main buttons) and messages, compared with the period before,
 * the suggestions the numbers give (each with a way to the place to change),
 * and per page how far down visitors get. All counted without cookies.
 */

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const WHERE: Record<string, string> = { top: "toppen", bund: "bunden", fast: "ring-knappen" };

export function ResultsView({ r, leads, live, goal, go, openLeads }: { r: SiteResults | null; leads: number; live: boolean; goal: string; go: Go; openLeads: () => void }) {
  if (!live || !r)
    return (
      <>
        <Group title="Resultater">
          <p className="text-[14px] text-[#6e6e73]">Tallene kommer, når siden er udgivet. Siden tæller uden cookies: besøg, hvad der bliver brugt (knapper, telefon, e-mail, formularer), hvor langt besøgende kommer ned, og hvilke blokke de ser. Intet om den enkelte besøgende.</p>
        </Group>
        <Leads n={leads} open={openLeads} />
      </>
    );
  return (
    <>
      {goal.trim() && (
        <p className="px-1 text-[13px] text-[#6e6e73]">
          <span className="font-medium text-[#1d1d1f]">Målet:</span> {goal}
        </p>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Tile title="Besøg" n={r.views} prev={r.prevViews} />
        <Tile title="Handlinger" n={r.actions} prev={r.prevActions} note={r.views ? `${pct(r.actions, r.views)}% af besøg` : undefined} />
        <Tile title="Henvendelser" n={r.leads} prev={r.prevLeads} />
      </div>
      <Daily r={r} />
      <Use r={r} />
      <Group title="Forslag ud fra tallene">
        {r.insights.length === 0 ? (
          <p className="text-[14px] text-[#6e6e73]">Intet at bemærke lige nu.</p>
        ) : (
          r.insights.map((x, i) => (
            <div key={i} className="flex items-start gap-2.5">
              <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${x.level === "good" ? "bg-[#34c759]" : x.level === "warn" ? "bg-[#ff9500]" : "bg-[#8e8e93]"}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">{x.title}</div>
                <div className="text-[13px] leading-snug text-[#6e6e73]">{x.detail}</div>
              </div>
              {x.page !== undefined && (
                <button type="button" className={`${smallBtn} flex-none`} onClick={() => go("indhold", { page: x.page, block: x.block, ask: x.block !== undefined && x.level === "warn" ? `Ud fra tallene: ${x.title}. ${x.detail}` : undefined })}>
                  Gå til
                </button>
              )}
            </div>
          ))
        )}
      </Group>
      <Group title="Siderne" hint="Handlinger: opkald, e-mails, sendte formularer og tryk på hovedknapperne.">
        <div className="-my-1 divide-y divide-black/[.06]">
          {r.pages.map((p) => (
            <PageRow key={p.path} p={p} go={go} />
          ))}
        </div>
      </Group>
      <Leads n={leads} open={openLeads} />
    </>
  );
}

function Tile({ title, n, prev, note }: { title: string; n: number; prev: number; note?: string }) {
  const change = prev ? Math.round(((n - prev) / prev) * 100) : null;
  return (
    <div className="rounded-2xl bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">
      <div className="text-[12px] text-[#6e6e73]">{title}</div>
      <div className="text-[24px] font-semibold tabular-nums leading-tight">{n.toLocaleString("da-DK")}</div>
      <div className="text-[11px] text-[#8e8e93]">
        {change === null ? "30 dage" : <span className={change >= 0 ? "text-[#248a3d]" : "text-[#d70015]"}>{change >= 0 ? "+" : ""}{change}% mod før</span>}
      </div>
      {note && <div className="text-[11px] text-[#8e8e93]">{note}</div>}
    </div>
  );
}

/** Visits per day the last 30 days; hover a day for its visits and actions. */
function Daily({ r }: { r: SiteResults }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...r.daily.map((d) => d.views));
  const shown = hover !== null ? r.daily[hover] : null;
  return (
    <Group title="Besøg pr. dag">
      <div className="flex h-5 items-baseline justify-between text-[12px]">
        <span className="text-[#6e6e73]">{shown ? new Date(shown.day).toLocaleDateString("da-DK", { weekday: "short", day: "numeric", month: "short" }) : `Sidste ${r.days} dage`}</span>
        {shown && (
          <span className="tabular-nums">
            {shown.views} besøg, {shown.actions} handlinger
          </span>
        )}
      </div>
      <div className="flex h-24 items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
        {r.daily.map((d, i) => (
          <div key={d.day} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
            <div className={`w-full rounded-t-[3px] ${hover === i ? "bg-[#0071e3]" : "bg-[#0071e3]/55"}`} style={{ height: `${Math.max(d.views ? 3 : 0, (d.views / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="h-px bg-black/[.08]" />
    </Group>
  );
}

const STEP_LABEL: Record<string, string> = { "0-10": "Under 10 sek.", "10-30": "10-30 sek.", "30-60": "30-60 sek.", "60-180": "1-3 min.", "180-600": "3-10 min.", "600+": "Over 10 min." };

/** Counts per rough time step as small bars (the steps are all that is kept of a time). */
function Steps({ of }: { of: Record<string, number> }) {
  const total = TIME_STEPS.reduce((n, k) => n + (of[k] ?? 0), 0);
  if (!total) return <p className="text-[12px] text-[#8e8e93]">Ingen endnu.</p>;
  return (
    <div className="space-y-1">
      {TIME_STEPS.map((k) => (
        <div key={k} className="flex items-center gap-2">
          <span className="w-24 text-[12px] text-[#3a3a3c]">{STEP_LABEL[k]}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#e9e9eb]">
            <span className="block h-full rounded-full bg-[#0071e3]" style={{ width: `${pct(of[k] ?? 0, total)}%` }} />
          </span>
          <span className="w-9 text-right text-[12px] tabular-nums text-[#6e6e73]">{pct(of[k] ?? 0, total)}%</span>
        </div>
      ))}
    </div>
  );
}

/** How the visits go: pages per visit, time on a page before going on, and how long films are watched. */
function Use({ r }: { r: SiteResults }) {
  const time: Record<string, number> = {};
  for (const p of r.pages) for (const k of TIME_STEPS) time[k] = (time[k] ?? 0) + (p.time[k] ?? 0);
  return (
    <Group title="Sådan bruger de siden" hint="Tider gemmes kun i grove trin, uden cookies. Sider pr. besøg: alle sidevisninger delt med de besøg, der startede udefra.">
      <div className="flex items-baseline gap-6">
        <div>
          <div className="text-[12px] text-[#6e6e73]">Sider pr. besøg</div>
          <div className="text-[22px] font-semibold tabular-nums">{r.pagesPerVisit ? r.pagesPerVisit.toLocaleString("da-DK") : "-"}</div>
        </div>
        <div>
          <div className="text-[12px] text-[#6e6e73]">Besøg udefra</div>
          <div className="text-[22px] font-semibold tabular-nums">{r.visits.toLocaleString("da-DK")}</div>
        </div>
      </div>
      <div>
        <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Tid på en side, før de går videre</div>
        <Steps of={time} />
      </div>
      <div>
        <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Hvor længe en film bliver set med lyd</div>
        <Steps of={r.films} />
      </div>
    </Group>
  );
}

function PageRow({ p, go }: { p: SiteResults["pages"][number]; go: Go }) {
  const [open, setOpen] = useState(false);
  const reached50 = p.depth["50"] + p.depth["75"] + p.depth["100"];
  return (
    <div className="py-2">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
        <span className={`text-[10px] text-[#8e8e93] transition ${open ? "rotate-90" : ""}`} aria-hidden>
          ▶
        </span>
        <span className="min-w-0 flex-1 truncate text-[14px]">{p.label}</span>
        <span className="w-14 text-right text-[13px] tabular-nums">{p.views.toLocaleString("da-DK")}</span>
        <span className="w-20 text-right text-[13px] tabular-nums text-[#6e6e73]">
          {p.actions} ({pct(p.actions, p.views)}%)
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-3 pl-5">
          <div>
            <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Hvor langt kommer de? ({pct(reached50, p.views)}% når halvvejs)</div>
            <div className="space-y-1">
              {p.blocks.map((type, i) => (
                <button key={i} type="button" onClick={() => go("indhold", { page: p.slug, block: i })} className="flex w-full items-center gap-2 text-left hover:opacity-80">
                  <span className="w-28 truncate text-[12px] text-[#3a3a3c]">
                    {i + 1}. {blockName(type)}
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#e9e9eb]">
                    <span className="block h-full rounded-full bg-[#0071e3]" style={{ width: `${Math.min(100, pct(p.seen[i], p.views))}%` }} />
                  </span>
                  <span className="w-9 text-right text-[12px] tabular-nums text-[#6e6e73]">{pct(p.seen[i], p.views)}%</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Tid på siden, før de går videre{p.entries ? ` (${p.entries} besøg startede her)` : ""}</div>
            <Steps of={p.time} />
          </div>
          {p.filters.length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Valgt i oversigten</div>
              <ul className="space-y-0.5 text-[13px]">
                {p.filters.map((f) => (
                  <li key={f.label} className="flex justify-between gap-2">
                    <span className="truncate">{f.label}</span>
                    <span className="tabular-nums">{f.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.tours.length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Tours åbnet fra siden, hvor længe de går rundt, og hvor mange der trykkede for at snakke med os</div>
              <ul className="space-y-1 text-[13px]">
                {p.tours.map((t) => {
                  const shown = TIME_STEPS.filter((k) => t.time[k]);
                  return (
                    <li key={t.name}>
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium">{t.name}</span>
                        <span className="tabular-nums">{t.opened} åbnet{t.talk ? `, ${t.talk} ville snakke` : ""}</span>
                      </div>
                      {shown.length > 0 && <div className="text-[12px] text-[#6e6e73]">{shown.map((k) => `${STEP_LABEL[k]}: ${t.time[k]}`).join(", ")}</div>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {p.clicks.length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-medium text-[#6e6e73]">Det, der bliver trykket på</div>
              <ul className="space-y-0.5 text-[13px]">
                {p.clicks.slice(0, 8).map((c, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span className="truncate">
                      {c.label === "tel" ? "Telefon" : c.label === "mail" ? "E-mail" : c.label === "andet" ? "Andet" : `"${c.label}"`}{" "}
                      <span className="text-[#8e8e93]">i {WHERE[c.where] ?? `blok ${Number(c.where) + 1}`}</span>
                    </span>
                    <span className="tabular-nums">{c.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Leads({ n, open }: { n: number; open: () => void }) {
  return (
    <Group title="Henvendelser">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] text-[#6e6e73]">{n ? `${n} beskeder fra sidens formularer, med status og noter.` : "Ingen henvendelser endnu."}</p>
        <button type="button" className={`${smallBtn} flex-none`} onClick={open}>
          Åbn
        </button>
      </div>
    </Group>
  );
}
