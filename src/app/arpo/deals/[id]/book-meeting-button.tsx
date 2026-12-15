"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setMeetingDateAndStage, sendCalendarInvite } from "@/lib/actions/deals";
import { bookFollowUpMeeting, cancelFirstMeeting, cancelFollowUpMeeting, updateFollowUpMeeting } from "@/lib/actions/follow-ups";

/** One meeting with the customer, as the panel lists it. */
export type MeetingRow = { key: string; n: number; atIso: string; status: "kommende" | "afholdt" | "aflyst"; via?: "google" | "arpo" | null; /** A follow-up meeting's id, or "first" for the deal's first meeting - set while it can be cancelled. */ cancelId?: string };
/** "ons. 25. nov. 14.00" - the year only when it isn't this year. */
const when = (iso: string) => {
  const d = new Date(iso);
  const thisYear = d.getUTCFullYear() === new Date().getUTCFullYear();
  return new Intl.DateTimeFormat("da-DK", { weekday: "short", day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }), hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(d).replace(",", "");
};
const STATUS: Record<MeetingRow["status"], { label: string; cls: string }> = {
  kommende: { label: "Kommende", cls: "bg-indigo-50 text-indigo-700" },
  afholdt: { label: "Afholdt", cls: "bg-emerald-50 text-emerald-700" },
  aflyst: { label: "Aflyst", cls: "bg-rose-50 text-rose-700" },
};
import { useToast } from "@/components/toast";

/**
 * A dedicated, always-clickable "Book møde" action on the deal page itself -
 * previously booking a meeting meant opening the "Stadie" dropdown deep in
 * the edit form, filling in a date field that only then appeared, saving
 * the whole form, and THEN separately opening "Send kalender invitation" to
 * actually notify anyone - three steps, awkward on a phone mid-call. One
 * pick-a-time-and-tap panel now does the whole job: moves the deal to
 * "Møde booket" and (checkbox, on by default) sends the calendar invite in
 * the same action, using sensible defaults - no extra colleagues, no custom
 * message, 30 minutes unless another length is picked. The separate "Send kalender invitation" button
 * further down the page still exists for adding a custom message
 * afterwards; this is just the fast path for the common case - including
 * picking which colleagues (if any) should be invited along with the
 * customer.
 */
export function BookMeetingButton({
  dealId,
  currentMeetingDateIso,
  colleagues,
  history = [],
  nextIsNew = false,
  nextNumber = 1,
  upcoming = null,
  firstHasInvite = false,
}: {
  /** The first meeting's invitation is already sent: moving the meeting always updates it. */
  firstHasInvite?: boolean;
  /** The customer's coming follow-up meeting: booking now moves it (and updates its invitation) instead of booking another. */
  upcoming?: { id: string; n: number; atIso: string; minutes: number; online: boolean } | null;
  dealId: string;
  currentMeetingDateIso: string | null;
  colleagues: { id: string; name: string }[];
  /** Every meeting with the customer and its status (kommende, afholdt, aflyst). */
  history?: MeetingRow[];
  /** The first meeting's day is over: booking now makes the customer's next meeting (no. 2, 3 …), the first one stays. */
  nextIsNew?: boolean;
  nextNumber?: number;
}) {
  const [open, setOpen] = useState(false);
  const [dateInput, setDateInput] = useState(upcoming ? upcoming.atIso.slice(0, 16) : currentMeetingDateIso && !nextIsNew ? currentMeetingDateIso.slice(0, 16) : "");
  const [duration, setDuration] = useState(upcoming?.minutes ?? 30);
  const [sendInvite, setSendInvite] = useState(true);
  const [online, setOnline] = useState(upcoming?.online ?? false);
  const [selectedColleagues, setSelectedColleagues] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const showToast = useToast();

  function toggleColleague(id: string) {
    setSelectedColleagues((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function book() {
    if (!dateInput) {
      showToast("Vælg en dato/tid for mødet.");
      return;
    }
    startTransition(async () => {
      try {
        const iso = dateInput;
        if (upcoming) {
          // The coming meeting is moved - the same meeting and the same invitation (Google says "opdateret" to the customer).
          const r = await updateFollowUpMeeting(upcoming.id, { startLocal: iso, durationMinutes: duration, online, colleagueIds: selectedColleagues, sendInvite });
          if (!r.ok) return showToast(r.error);
          showToast(r.invite ? (r.invite.synced ? "Mødet er flyttet, og invitationen er opdateret." : `Mødet er flyttet. ${r.invite.reason ?? "Invitationen kunne ikke opdateres."}`) : "Mødet er flyttet.");
          setOpen(false);
          return router.refresh();
        }
        if (nextIsNew) {
          // A new meeting with the same customer: its own record and invitation - the first meeting stays as it was.
          const r = await bookFollowUpMeeting(dealId, { startLocal: iso, durationMinutes: duration, online, colleagueIds: selectedColleagues, sendInvite });
          if (!r.ok) return showToast(r.error);
          showToast(r.invite ? (r.invite.synced ? "Møde booket og kalenderinvitation sendt." : `Møde booket. ${r.invite.reason ?? "Kalenderinvitation kunne ikke sendes."}`) : "Møde booket");
          setOpen(false);
          setDateInput("");
          return router.refresh();
        }
        await setMeetingDateAndStage(dealId, iso);

        // An invitation already sent for a coming first meeting is moved with it - the customer gets "opdateret".
        if (sendInvite || (firstHasInvite && currentMeetingDateIso)) {
          const result = await sendCalendarInvite(dealId, selectedColleagues, iso, undefined, duration, undefined, online);
          showToast(result.synced ? "Møde booket og kalenderinvitation sendt." : `Møde booket. ${result.reason ?? "Kalenderinvitation kunne ikke sendes."}`);
        } else {
          showToast("Møde booket");
        }
        setOpen(false);
        router.refresh();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke booke mødet.");
      }
    });
  }

  return (
    <div className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
      >
        📅 Book møde
      </button>
      {open && (
        <div className="absolute left-0 top-full z-20 mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-indigo-200 bg-white p-4 shadow-lg">
          {history.length > 0 && (
            <div className="mb-3 border-b border-slate-100 pb-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Møder med kunden</p>
              <ul className="mt-1.5 space-y-1.5">
                {history.map((m) => (
                  <li key={m.key} className="flex items-center gap-2 text-sm text-slate-700">
                    <span className="w-14 shrink-0 font-semibold">{m.n ? `${m.n}. møde` : "Møde"}</span>
                    <span className={`min-w-0 flex-1 truncate ${m.status === "aflyst" ? "text-slate-400 line-through" : ""}`}>{when(m.atIso)}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS[m.status].cls}`} title={m.via === "google" ? "Slettet i Google Kalender" : undefined}>
                      {STATUS[m.status].label}
                      {m.via === "google" ? " i Google" : ""}
                    </span>
                    {m.cancelId && (
                      <button
                        type="button"
                        disabled={pending}
                        className="shrink-0 text-xs font-medium text-rose-700 hover:underline"
                        onClick={() =>
                          startTransition(async () => {
                            if (!confirm(`Aflys ${m.n ? `${m.n}. møde` : "mødet"} ${when(m.atIso)}?`)) return;
                            const r = m.cancelId === "first" ? await cancelFirstMeeting(dealId) : await cancelFollowUpMeeting(m.cancelId!);
                            showToast(!r.ok ? r.error : m.status !== "kommende" ? "Mødet står nu som aflyst." : r.calendar ? "Mødet er aflyst - også i Google Kalender, og kunden får besked." : "Mødet er aflyst i Arpo, men Google Kalender svarede ikke - aflys invitationen dér.");
                            router.refresh();
                          })
                        }
                      >
                        Aflys
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {upcoming ? (
            <p className="mb-2 text-sm font-semibold text-slate-900">Ret {upcoming.n ? `${upcoming.n}. møde` : "det kommende møde"}</p>
          ) : (
            nextIsNew && <p className="mb-2 text-sm font-semibold text-slate-900">Book {nextNumber}. møde</p>
          )}
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Mødetidspunkt
          </label>
          <input
            type="datetime-local"
            value={dateInput}
            onChange={(e) => setDateInput(e.target.value)}
            autoFocus
            className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-base"
          />
          <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Varighed
          </label>
          <select
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base"
          >
            <option value={15}>15 minutter</option>
            <option value={30}>30 minutter</option>
            <option value={45}>45 minutter</option>
            <option value={60}>60 minutter</option>
            <option value={90}>90 minutter</option>
          </select>
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={sendInvite}
              onChange={(e) => setSendInvite(e.target.checked)}
              className="h-4 w-4"
            />
            Send kalenderinvitation med det samme
          </label>
          {sendInvite && (
            <label className="mt-2 flex items-center gap-2 pl-6 text-sm text-slate-700">
            <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} className="h-4 w-4" />
            Online møde (Google Meet)
          </label>
          )}
          {sendInvite && colleagues.length > 0 && (
            <div className="mt-2 pl-6">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Inviter også</p>
              <div className="mt-1 space-y-1">
                {colleagues.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={selectedColleagues.includes(c.id)}
                      onChange={() => toggleColleague(c.id)}
                      className="h-4 w-4"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={book}
              disabled={pending}
              className="flex-1 rounded-md bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {pending ? "Gemmer…" : upcoming ? "Flyt mødet" : nextIsNew ? `Book ${nextNumber}. møde` : currentMeetingDateIso ? "Gem mødet" : "Book møde"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md border border-slate-300 px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              Annullér
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
