"use client";

import { useState } from "react";
import { blockName } from "@/lib/sites/distinct";
import type { SiteResults } from "@/lib/sites/results";
import type { Go } from "./stages";
import { Group, smallBtn } from "./ui";

/*
 * Resultater: what the published site does - visits, actions (phone, e-mail,
 * forms, the main buttons) and messages, compared with the period before,
 * the suggestions the numbers give (each with a way to the place to change),
 * and per page how far down visitors get. All counted without cookies.
 */

export type Lead = { id: string; name: string; email: string; phone: string | null; company: string | null; interest: string | null; message: string | null; page: string | null; createdAt: string };
const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const WHERE: Record<string, string> = { top: "toppen", bund: "bunden", fast: "ring-knappen" };

export function ResultsView({ r, leads, live, goal, go }: { r: SiteResults | null; leads: Lead[]; live: boolean; goal: string; go: Go }) {
  if (!live || !r)
    return (
      <>
        <Group title="Resultater">
          <p className="text-[14px] text-[#6e6e73]">Tallene kommer, når siden er udgivet. Siden tæller uden cookies: besøg, hvad der bliver brugt (knapper, telefon, e-mail, formularer), hvor langt besøgende kommer ned, og hvilke blokke de ser. Intet om den enkelte besøgende.</p>
        </Group>
        <Leads leads={leads} />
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
      <Leads leads={leads} />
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

function Leads({ leads }: { leads: Lead[] }) {
  return (
    <Group title={`Henvendelser${leads.length ? ` (${leads.length})` : ""}`}>
      {leads.length === 0 ? (
        <p className="text-[14px] text-[#8e8e93]">Ingen henvendelser endnu. Beskeder fra sidens formularer kommer her.</p>
      ) : (
        <ul className="-my-1 divide-y divide-black/[.06]">
          {leads.map((l) => (
            <li key={l.id} className="py-2.5 text-[14px]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{l.company ? `${l.name}, ${l.company}` : l.name}</span>
                <span className="shrink-0 text-[12px] text-[#8e8e93]">{when(l.createdAt)}</span>
              </div>
              <div className="truncate text-[#6e6e73]">
                <a href={`mailto:${l.email}`} className="text-[#0071e3]">
                  {l.email}
                </a>
                {l.phone && (
                  <>
                    {", "}
                    <a href={`tel:${l.phone.replace(/\s+/g, "")}`} className="text-[#0071e3]">
                      {l.phone}
                    </a>
                  </>
                )}
              </div>
              {l.interest && <div className="text-[12px] text-[#8e8e93]">{l.interest}</div>}
              {l.message && <p className="mt-1 whitespace-pre-line">{l.message}</p>}
              {l.page && <div className="mt-1 text-[12px] text-[#aeaeb2]">Sendt fra {l.page}</div>}
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}
