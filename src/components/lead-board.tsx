"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateLeadAsTeam } from "@/lib/actions/site-leads";
import { updateLeadAsCustomer } from "@/lib/actions/site-leads-customer";
import { LEAD_STATUSES, LEAD_STATUS_NAMES, sourceDetails, sourceLine, type LeadStatus, type LeadView } from "@/lib/sites/leads";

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
  },
};

const PILL: Record<LeadStatus, string> = {
  NEW: "bg-[#e8f1fd] text-[#0060c0]",
  CONTACTED: "bg-[#fff4e0] text-[#8a5300]",
  OFFER: "bg-[#f1e9fb] text-[#6b3fa0]",
  WON: "bg-[#e5f6ea] text-[#1e7a3a]",
  LOST: "bg-[#f2f2f4] text-[#6e6e73]",
};

const when = (iso: string, lang: Lang, time = true) =>
  new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "short", ...(time ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }) });

export function LeadBoard({ leads, lang = "da", as, sites }: { leads: LeadView[]; lang?: Lang; as: "customer" | "team" | "view"; sites?: Record<string, string> }) {
  const t = WORDS[lang];
  const [filter, setFilter] = useState<LeadStatus | "ALL">("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(30);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of leads) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [leads]);
  const needle = q.trim().toLowerCase();
  const list = leads.filter((l) => (filter === "ALL" || l.status === filter) && (!needle || [l.name, l.email, l.company ?? "", l.phone ?? ""].some((x) => x.toLowerCase().includes(needle))));

  if (!leads.length) return <p className="text-[14px] text-[#6e6e73]">{t.none}</p>;
  return (
    <div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {(["ALL", ...LEAD_STATUSES] as const).map((s) => {
          const n = s === "ALL" ? leads.length : (counts[s] ?? 0);
          const on = filter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition ${on ? "bg-[#1d1d1f] text-white" : "bg-[#f2f2f4] text-[#1d1d1f] hover:bg-[#e8e8ed]"}`}
            >
              {s === "ALL" ? t.all : LEAD_STATUS_NAMES[lang][s]} <span className={`tabular-nums ${on ? "text-white/70" : "text-[#8e8e93]"}`}>{n}</span>
            </button>
          );
        })}
      </div>
      {leads.length > 6 && (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} className="mt-2 w-full rounded-xl bg-[#f2f2f4] px-3.5 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#0071e3]/40" />
      )}
      {list.length === 0 ? (
        <p className="mt-3 text-[14px] text-[#6e6e73]">{t.noneHere}</p>
      ) : (
        <ul className="mt-2 divide-y divide-black/[.06]">
          {list.slice(0, shown).map((l) => (
            <LeadRow key={l.id} l={l} lang={lang} as={as} site={sites && Object.keys(sites).length > 1 ? sites[l.siteId] : undefined} open={open === l.id} toggle={() => setOpen(open === l.id ? null : l.id)} />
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

function LeadRow({ l, lang, as, site, open, toggle }: { l: LeadView; lang: Lang; as: "customer" | "team" | "view"; site?: string; open: boolean; toggle: () => void }) {
  const t = WORDS[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<LeadStatus>(l.status);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const line = sourceLine(l.source, lang);
  const details = sourceDetails(l.source, lang);
  const can = as !== "view";

  const save = (change: { status?: LeadStatus; note?: string }) =>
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
            {[when(l.at, lang), line, site].filter(Boolean).join(", ")}
          </p>
          {!open && l.message && <p className="mt-0.5 line-clamp-1 text-[14px] text-[#3a3a3c]">{l.message}</p>}
        </div>
        <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${PILL[status]}`}>{LEAD_STATUS_NAMES[lang][status]}</span>
      </button>
      {open && (
        <div className="space-y-4 px-1 pb-3 pt-1">
          <div className="text-[14px]">
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              <a href={`mailto:${l.email}`} className="font-medium text-[#0071e3]">
                {l.email}
              </a>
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
              {LEAD_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!can || pending || s === status}
                  onClick={() => save({ status: s })}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition disabled:cursor-default ${s === status ? PILL[s] + " ring-1 ring-inset ring-black/10" : can ? "bg-[#f2f2f4] text-[#1d1d1f] hover:bg-[#e8e8ed]" : "bg-[#f2f2f4] text-[#aeaeb2]"}`}
                >
                  {LEAD_STATUS_NAMES[lang][s]}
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
                  <li key={n.id} className={n.kind === "status" ? "text-[13px] text-[#6e6e73]" : "rounded-2xl bg-[#f7f7f9] px-3 py-2 text-[14px]"}>
                    {n.kind === "status" ? t.changed(LEAD_STATUS_NAMES[lang][n.text as LeadStatus] ?? n.text) : <p className="whitespace-pre-line">{n.text}</p>}
                    <span className={`${n.kind === "status" ? "" : "mt-0.5 block"} text-[12px] text-[#8e8e93]`}>
                      {n.kind === "status" ? ", " : ""}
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
