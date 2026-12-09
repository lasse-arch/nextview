"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmVisitAsTeam, updateLeadAsTeam } from "@/lib/actions/site-leads";
import { confirmVisitAsCustomer, updateLeadAsCustomer } from "@/lib/actions/site-leads-customer";
import { FLOW_STATUSES, LEAD_ROLES, ROLE_NAMES, sourceDetails, sourceLine, statusName, type LeadFlow, type LeadStatus, type LeadView } from "@/lib/sites/leads";

type Change = { status?: LeadStatus; note?: string; line?: string; schoolYear?: string; role?: string; followUp?: string };

/*
 * Mini-CRM: the messages from a website's forms as leads - a status, notes
 * and where each came from. The same board on the customer's page (/kunde,
 * "Henvendelser") and in the Website-builder. `as` says whose action saves:
 * the customer's login, the team (Website-builder, or an admin on "Se som
 * kunde"), or nobody (the team only looking). Both actions check on the
 * server who is asking.
 */

type Lang = "da" | "en";
const WORDS = {
  da: {
    all: "Alle",
    search: "Søg i navn, e-mail, firma",
    none: "Ingen henvendelser endnu. Beskeder fra hjemmesidens formularer kommer her.",
    noneHere: "Ingen her.",
    from: (p: string) => `Sendt fra ${p}`,
    source: "Hvor de kom fra",
    sourceUnknown: "Ukendt: besøget begyndte på en anden side, og den besøgende har ikke sagt ja til måling.",
    status: "Status",
    notes: "Noter",
    noNotes: "Ingen noter endnu.",
    write: "Skriv en note, fx hvad I aftalte",
    save: "Gem note",
    saving: "Gemmer…",
    changed: (s: string) => `Status: ${s}`,
    team: "Nextview360",
    interest: "Interesse",
    more: (n: number) => `Vis ${n} mere`,
    due: "Følg op",
    dueToday: "Følg op i dag",
    line: "Linje",
    year: "Skoleår",
    role: "Hvem skriver",
    allYears: "Alle skoleår",
    allLines: "Alle linjer",
    followUp: "Følg op den",
    clear: "Fjern",
    noRole: "Ikke valgt",
    visit: "Besøg",
    wishes: "Ønsker",
    waitlist: (y: string, n: number) => `Venteliste ${y}: ${n}`,
    noYear: "Uden skoleår",
    details: "Familien",
    mailSent: "Mail sendt",
    tourSeen: "Åbnede den virtuelle rundvisning",
    tourSeenShort: "Har set touren",
    inTour: "I touren",
    tourTotal: (m: string, at: string) => `${m} i alt, senest ${at}`,
    tourActions: (n: number) => `Trykkede ${n} ${n === 1 ? "gang" : "gange"} på kontakt eller book`,
    tourNoRooms: "Åbnede touren, men har ikke kigget i nogen rum endnu.",
    confirm: "Bekræft besøg",
    move: "Flyt besøget",
    when: "Dag og tid",
    host: "Hvem tager imod",
    confirmBtn: "Bekræft og send",
    moveBtn: "Gem ny tid og send",
  },
  en: {
    all: "All",
    search: "Search name, e-mail, company",
    none: "No enquiries yet. Messages from your website's forms come here.",
    noneHere: "None here.",
    from: (p: string) => `Sent from ${p}`,
    source: "Where they came from",
    sourceUnknown: "Unknown: the visit began on another page, and the visitor hasn't said yes to measuring.",
    status: "Status",
    notes: "Notes",
    noNotes: "No notes yet.",
    write: "Write a note, e.g. what you agreed",
    save: "Save note",
    saving: "Saving…",
    changed: (s: string) => `Status: ${s}`,
    team: "Nextview360",
    interest: "Interest",
    more: (n: number) => `Show ${n} more`,
    due: "Follow up",
    dueToday: "Follow up today",
    line: "Line",
    year: "School year",
    role: "Who is writing",
    allYears: "All school years",
    allLines: "All lines",
    followUp: "Follow up on",
    clear: "Clear",
    noRole: "Not chosen",
    visit: "Visit",
    wishes: "Wishes",
    waitlist: (y: string, n: number) => `Waiting list ${y}: ${n}`,
    noYear: "No school year",
    details: "The family",
    mailSent: "E-mail sent",
    tourSeen: "Opened the virtual tour",
    tourSeenShort: "Has seen the tour",
    inTour: "In the tour",
    tourTotal: (m: string, at: string) => `${m} in all, last ${at}`,
    tourActions: (n: number) => `Pressed contact or book ${n} ${n === 1 ? "time" : "times"}`,
    tourNoRooms: "Opened the tour but hasn't looked in any rooms yet.",
    confirm: "Confirm visit",
    move: "Move the visit",
    when: "Day and time",
    host: "Who receives them",
    confirmBtn: "Confirm and send",
    moveBtn: "Save new time and send",
  },
};

const PILL: Record<LeadStatus, string> = {
  NEW: "bg-[#e8f1fd] text-[#0060c0]",
  CONTACTED: "bg-[#fff4e0] text-[#8a5300]",
  OFFER: "bg-[#f1e9fb] text-[#6b3fa0]",
  VISIT: "bg-[#fff4e0] text-[#8a5300]",
  VISITED: "bg-[#f1e9fb] text-[#6b3fa0]",
  WAITLIST: "bg-[#e6f6f7] text-[#0b6b73]",
  WON: "bg-[#e5f6ea] text-[#1e7a3a]",
  LOST: "bg-[#f2f2f4] text-[#6e6e73]",
};

/** Seconds as "45 sek." or "6 min". */
const span = (sec: number, lang: Lang) => (sec < 60 ? `${sec} ${lang === "da" ? "sek." : "sec"}` : `${Math.round(sec / 60)} min`);
const when = (iso: string, lang: Lang, time = true) =>
  new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "da-DK", { timeZone: "Europe/Copenhagen", day: "numeric", month: "short", ...(time ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }) });

/** Today as YYYY-MM-DD in Denmark - a follow-up is due on and after its day. */
const todayDK = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const isDue = (l: LeadView) => Boolean(l.followUpAt && l.status !== "WON" && l.status !== "LOST" && dayOf(l.followUpAt) <= todayDK());

export function LeadBoard({ leads, lang = "da", as, sites, flow = "standard", visits }: { leads: LeadView[]; lang?: Lang; as: "customer" | "team" | "view"; sites?: Record<string, string>; flow?: LeadFlow; /** Ønsk et besøg is on: a time can be confirmed on each lead, with this host suggested. */ visits?: { host: string } }) {
  const t = WORDS[lang];
  const school = flow === "efterskole";
  const [filter, setFilter] = useState<LeadStatus | "ALL" | "DUE">("ALL");
  const [year, setYear] = useState("");
  const [lineF, setLineF] = useState("");
  const years = useMemo(() => [...new Set(leads.map((l) => l.schoolYear).filter((x): x is string => Boolean(x)))].sort(), [leads]);
  const lines = useMemo(() => [...new Set(leads.map((l) => l.line).filter((x): x is string => Boolean(x)))].sort(), [leads]);
  const due = school ? leads.filter(isDue).length : 0;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(30);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of leads) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [leads]);
  const needle = q.trim().toLowerCase();
  const list = leads.filter(
    (l) =>
      (filter === "ALL" || (filter === "DUE" ? isDue(l) : l.status === filter)) &&
      (!year || l.schoolYear === year) &&
      (!lineF || l.line === lineF) &&
      (!needle || [l.name, l.email, l.company ?? "", l.phone ?? ""].some((x) => x.toLowerCase().includes(needle)))
  );
  // The waiting list per school year (Efterskole-CRM): how many wait for each year.
  const waiting = school && filter === "WAITLIST" ? Object.entries(list.reduce<Record<string, number>>((m, l) => ((m[l.schoolYear ?? ""] = (m[l.schoolYear ?? ""] ?? 0) + 1), m), {})).sort() : [];

  if (!leads.length) return <p className="text-[14px] text-[#6e6e73]">{t.none}</p>;
  return (
    <div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {school && due > 0 && (
          <button type="button" onClick={() => setFilter("DUE")} className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${filter === "DUE" ? "bg-[#d70015] text-white" : "bg-[#fde8ea] text-[#b0000f] hover:bg-[#fbd9dd]"}`}>
            {t.dueToday} <span className="tabular-nums">{due}</span>
          </button>
        )}
        {(["ALL", ...FLOW_STATUSES[flow]] as const).map((s) => {
          const n = s === "ALL" ? leads.length : (counts[s] ?? 0);
          const on = filter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition ${on ? "bg-[#1d1d1f] text-white" : "bg-[#f2f2f4] text-[#1d1d1f] hover:bg-[#e8e8ed]"}`}
            >
              {s === "ALL" ? t.all : statusName(flow, lang, s)} <span className={`tabular-nums ${on ? "text-white/70" : "text-[#8e8e93]"}`}>{n}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {leads.length > 6 && (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} className="min-w-[200px] flex-1 rounded-xl bg-[#f2f2f4] px-3.5 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#0071e3]/40" />
        )}
        {school && years.length > 0 && (
          <select value={year} onChange={(e) => setYear(e.target.value)} aria-label={t.year} className="rounded-xl bg-[#f2f2f4] px-3 py-2 text-[14px]">
            <option value="">{t.allYears}</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        )}
        {school && lines.length > 0 && (
          <select value={lineF} onChange={(e) => setLineF(e.target.value)} aria-label={t.line} className="rounded-xl bg-[#f2f2f4] px-3 py-2 text-[14px]">
            <option value="">{t.allLines}</option>
            {lines.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        )}
      </div>
      {waiting.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-[13px] font-medium text-[#0b6b73]">
          {waiting.map(([y, n]) => (
            <span key={y}>{t.waitlist(y || t.noYear, n)}</span>
          ))}
        </p>
      )}
      {list.length === 0 ? (
        <p className="mt-3 text-[14px] text-[#6e6e73]">{t.noneHere}</p>
      ) : (
        <ul className="mt-2 divide-y divide-black/[.06]">
          {list.slice(0, shown).map((l) => (
            <LeadRow key={l.id} l={l} lang={lang} as={as} flow={flow} years={years} lines={lines} visits={visits} site={sites && Object.keys(sites).length > 1 ? sites[l.siteId] : undefined} open={open === l.id} toggle={() => setOpen(open === l.id ? null : l.id)} />
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" onClick={() => setShown(shown + 30)} className="mt-2 text-[14px] font-medium text-[#0071e3]">
          {t.more(Math.min(30, list.length - shown))}
        </button>
      )}
    </div>
  );
}

function LeadRow({ l, lang, as, flow, years, lines, visits, site, open, toggle }: { l: LeadView; lang: Lang; as: "customer" | "team" | "view"; flow: LeadFlow; years: string[]; lines: string[]; visits?: { host: string }; site?: string; open: boolean; toggle: () => void }) {
  const school = flow === "efterskole";
  const t = WORDS[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<LeadStatus>(l.status);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const line = sourceLine(l.source, lang);
  const details = sourceDetails(l.source, lang);
  const can = as !== "view";

  const save = (change: Change) =>
    start(async () => {
      setError(null);
      const before = status;
      if (change.status) setStatus(change.status);
      const r = await (as === "customer" ? updateLeadAsCustomer : updateLeadAsTeam)(l.id, change);
      if (!r.ok) {
        setStatus(before);
        setError(r.error);
        return;
      }
      if (change.note) setNote("");
      router.refresh();
    });

  return (
    <li className="py-1">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-start gap-3 rounded-xl px-1 py-2 text-left hover:bg-black/[.02]">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="truncate text-[15px] font-semibold">{l.company ? `${l.name}, ${l.company}` : l.name}</span>
          </div>
          <p className="truncate text-[13px] text-[#6e6e73]">
            {[when(l.at, lang), school ? [l.line, l.schoolYear, l.role && ROLE_NAMES[lang][l.role]].filter(Boolean).join(", ") : null, line, site].filter(Boolean).join(", ")}
          </p>
          {school && l.followUpAt && l.status !== "WON" && l.status !== "LOST" && (
            <p className={`text-[12px] font-medium ${isDue(l) ? "text-[#d70015]" : "text-[#8e8e93]"}`}>
              {t.due} {when(l.followUpAt, lang, false)}
            </p>
          )}
          {l.notes.some((n) => n.kind === "tour") && (
            <p className="text-[12px] font-medium text-[#248a3d]">
              {t.tourSeenShort}
              {l.tour && l.tour.seconds > 0 ? `, ${span(l.tour.seconds, lang)}` : ""}
            </p>
          )}
          {!open && l.message && <p className="mt-0.5 line-clamp-1 text-[14px] text-[#3a3a3c]">{l.message}</p>}
        </div>
        <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${PILL[status]}`}>{statusName(flow, lang, status)}</span>
      </button>
      {open && (
        <div className="space-y-4 px-1 pb-3 pt-1">
          <div className="text-[14px]">
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              {l.email && (
                <a href={`mailto:${l.email}`} className="font-medium text-[#0071e3]">
                  {l.email}
                </a>
              )}
              {l.phone && (
                <a href={`tel:${l.phone.replace(/\s+/g, "")}`} className="font-medium text-[#0071e3]">
                  {l.phone}
                </a>
              )}
            </p>
            {l.interest && (
              <p className="mt-1 text-[13px] text-[#6e6e73]">
                {t.interest}: {l.interest}
              </p>
            )}
            {l.message && <p className="mt-2 whitespace-pre-line rounded-2xl bg-[#f7f7f9] p-3 text-[14px] leading-relaxed">{l.message}</p>}
            {l.page && <p className="mt-1 text-[12px] text-[#8e8e93]">{t.from(l.page)}</p>}
          </div>

          {school && <SchoolFields l={l} lang={lang} can={can} pending={pending} years={years} lines={lines} save={save} />}
          {visits && can && l.status !== "WON" && l.status !== "LOST" && <ConfirmVisit l={l} as={as} host={visits.host} lang={lang} onBooked={() => setStatus("VISIT")} />}

          {l.notes.some((n) => n.kind === "tour") && (
            <div>
              <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#8e8e93]">{t.inTour}</h4>
              {l.tour && l.tour.rooms.length > 0 ? (
                <>
                  <p className="mt-1 text-[13px] text-[#6e6e73]">{t.tourTotal(span(l.tour.seconds, lang), when(l.tour.at, lang))}</p>
                  <ul className="mt-1.5 space-y-1">
                    {l.tour.rooms.map((r) => (
                      <li key={r.name} className="flex items-center gap-2 text-[14px]">
                        <span className="min-w-0 flex-1 truncate">{r.name}</span>
                        <span className="h-1.5 w-24 flex-none overflow-hidden rounded-full bg-[#f2f2f4]">
                          <span className="block h-full rounded-full bg-[#34c759]" style={{ width: `${Math.max(6, Math.round((r.seconds / l.tour!.rooms[0].seconds) * 100))}%` }} />
                        </span>
                        <span className="w-14 flex-none text-right text-[13px] tabular-nums text-[#6e6e73]">{span(r.seconds, lang)}</span>
                      </li>
                    ))}
                  </ul>
                  {l.tour.actions > 0 && <p className="mt-1.5 text-[13px] font-medium text-[#1d1d1f]">{t.tourActions(l.tour.actions)}</p>}
                </>
              ) : (
                <p className="mt-1 text-[13px] text-[#6e6e73]">{t.tourNoRooms}</p>
              )}
            </div>
          )}

          <div>
            <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#8e8e93]">{t.source}</h4>
            {details.length ? (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[14px]">
                {details.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-[#6e6e73]">{k}</dt>
                    <dd className="min-w-0 break-words">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-1 text-[13px] text-[#6e6e73]">{t.sourceUnknown}</p>
            )}
          </div>

          <div>
            <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#8e8e93]">{t.status}</h4>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {FLOW_STATUSES[flow].map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!can || pending || s === status}
                  onClick={() => save({ status: s })}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition disabled:cursor-default ${s === status ? PILL[s] + " ring-1 ring-inset ring-black/10" : can ? "bg-[#f2f2f4] text-[#1d1d1f] hover:bg-[#e8e8ed]" : "bg-[#f2f2f4] text-[#aeaeb2]"}`}
                >
                  {statusName(flow, lang, s)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#8e8e93]">{t.notes}</h4>
            {l.notes.length === 0 ? (
              <p className="mt-1 text-[13px] text-[#6e6e73]">{t.noNotes}</p>
            ) : (
              <ul className="mt-1.5 space-y-2">
                {l.notes.map((n) => (
                  <li key={n.id} className={n.kind !== "note" ? "text-[13px] text-[#6e6e73]" : "rounded-2xl bg-[#f7f7f9] px-3 py-2 text-[14px]"}>
                    {n.kind === "status" ? t.changed(statusName(flow, lang, n.text as LeadStatus)) : n.kind === "mail" ? `${t.mailSent}: ${n.text}` : n.kind === "tour" ? t.tourSeen : <p className="whitespace-pre-line">{n.text}</p>}
                    <span className={`${n.kind !== "note" ? "" : "mt-0.5 block"} text-[12px] text-[#8e8e93]`}>
                      {n.kind !== "note" ? ", " : ""}
                      {[n.byTeam ? (n.byName ? `${n.byName} (${t.team})` : t.team) : n.byName, when(n.at, lang)].filter(Boolean).join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {can && (
              <form
                className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (note.trim()) save({ note });
                }}
              >
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} placeholder={t.write} className="min-w-0 flex-1 resize-y rounded-xl bg-[#f2f2f4] px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#0071e3]/40" />
                <button type="submit" disabled={pending || !note.trim()} className="shrink-0 rounded-full bg-[#1d1d1f] px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-40">
                  {pending ? t.saving : t.save}
                </button>
              </form>
            )}
            {error && <p className="mt-1 text-[13px] text-[#d70015]">{error}</p>}
          </div>
        </div>
      )}
    </li>
  );
}

/** Efterskole-CRM: the line, school year, who is writing, when to follow up - and the visit, when one is wished or agreed. */
function SchoolFields({ l, lang, can, pending, years, lines, save }: { l: LeadView; lang: Lang; can: boolean; pending: boolean; years: string[]; lines: string[]; save: (c: Change) => void }) {
  const t = WORDS[lang];
  const field = "w-full rounded-xl bg-[#f2f2f4] px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#0071e3]/40 disabled:opacity-60";
  const label = "block text-[12px] font-medium text-[#6e6e73]";
  const listId = `lines-${l.id}`;
  const yearId = `years-${l.id}`;
  const commit = (k: "line" | "schoolYear", v: string) => {
    if (v.trim() !== (l[k] ?? "")) save({ [k]: v.trim() });
  };
  return (
    <div>
      <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#8e8e93]">{t.details}</h4>
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={label}>
          {t.line}
          <input list={listId} defaultValue={l.line ?? ""} disabled={!can || pending} maxLength={80} onBlur={(e) => commit("line", e.target.value)} className={`${field} mt-0.5`} />
          <datalist id={listId}>
            {lines.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </label>
        <label className={label}>
          {t.year}
          <input list={yearId} defaultValue={l.schoolYear ?? ""} disabled={!can || pending} maxLength={20} placeholder="2027/28" onBlur={(e) => commit("schoolYear", e.target.value)} className={`${field} mt-0.5`} />
          <datalist id={yearId}>
            {years.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </label>
        <label className={label}>
          {t.role}
          <select value={l.role ?? ""} disabled={!can || pending} onChange={(e) => save({ role: e.target.value })} className={`${field} mt-0.5`}>
            <option value="">{t.noRole}</option>
            {LEAD_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_NAMES[lang][r]}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t.followUp}
          <input type="date" value={l.followUpAt ? dayOf(l.followUpAt) : ""} disabled={!can || pending} onChange={(e) => save({ followUp: e.target.value })} className={`${field} mt-0.5`} />
        </label>
      </div>
      {(l.visitAt || l.visitWishes) && (
        <p className="mt-2 text-[14px]">
          <span className="font-medium">{t.visit}: </span>
          {l.visitAt
            ? [when(l.visitAt, lang), l.visitHost].filter(Boolean).join(", ")
            : `${t.wishes} ${[...(l.visitWishes?.days ?? []).map((d) => when(`${d}T12:00:00`, lang, false)), ...(l.visitWishes?.times ?? [])].join(", ")}`}
        </p>
      )}
    </div>
  );
}

/** Ønsk et besøg: pick the time and who receives them - the family gets the confirmation (when the mails are on). */
function ConfirmVisit({ l, as, host: defaultHost, lang, onBooked }: { l: LeadView; as: "customer" | "team"; host: string; lang: Lang; onBooked: () => void }) {
  const t = WORDS[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const local = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" }).replace(" ", "T").slice(0, 16);
  const firstWish = l.visitWishes?.days[0] ? `${l.visitWishes.days[0]}T10:00` : "";
  const [at, setAt] = useState(l.visitAt ? local(l.visitAt) : firstWish);
  const [host, setHost] = useState(l.visitHost ?? defaultHost);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const field = "w-full rounded-xl bg-[#f2f2f4] px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#0071e3]/40";
  return (
    <div>
      <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[#8e8e93]">{l.visitAt ? t.move : t.confirm}</h4>
      <form
        className="mt-1.5 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setMsg(null);
            const r = await (as === "customer" ? confirmVisitAsCustomer : confirmVisitAsTeam)(l.id, at, host);
            setMsg(r.ok ? { ok: true, text: r.mail } : { ok: false, text: r.error });
            if (r.ok) {
              onBooked();
              router.refresh();
            }
          });
        }}
      >
        <label className="block text-[12px] font-medium text-[#6e6e73]">
          {t.when}
          <input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} className={`${field} mt-0.5`} />
        </label>
        <label className="block text-[12px] font-medium text-[#6e6e73]">
          {t.host}
          <input value={host} maxLength={120} onChange={(e) => setHost(e.target.value)} className={`${field} mt-0.5`} />
        </label>
        <button type="submit" disabled={pending || !at} className="rounded-full bg-[#0071e3] px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-40">
          {l.visitAt ? t.moveBtn : t.confirmBtn}
        </button>
      </form>
      {msg && <p className={`mt-1 text-[13px] ${msg.ok ? "text-[#248a3d]" : "text-[#d70015]"}`}>{msg.text}</p>}
    </div>
  );
}
