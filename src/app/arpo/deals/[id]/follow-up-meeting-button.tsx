"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bookFollowUpMeeting, cancelFollowUpMeeting } from "@/lib/actions/follow-ups";
import { useToast } from "@/components/toast";

const when = (iso: string) => new Intl.DateTimeFormat("da-DK", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(iso));

/**
 * "Book opfølgningsmøde": a meeting no. 2 (or 3 …) once the first meeting's day is over - with the same panel as
 * "Book møde". It counts as a booked meeting - meeting no. 2, 3 … with the customer. The coming ones are listed under
 * the button, each cancellable.
 */
export function FollowUpMeetingButton({ dealId, colleagues, upcoming, held }: { dealId: string; colleagues: { id: string; name: string }[]; upcoming: { id: string; atIso: string; online: boolean }[]; /** Follow-ups already held - the next one's number follows them. */ held: number }) {
  // The first meeting is no. 1; the follow-ups go on from there.
  const firstNumber = 2 + held + upcoming.length;
  const [open, setOpen] = useState(false);
  const [dateInput, setDateInput] = useState("");
  const [duration, setDuration] = useState(30);
  const [sendInvite, setSendInvite] = useState(true);
  const [online, setOnline] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const showToast = useToast();

  function book() {
    if (!dateInput) return showToast("Vælg en dato/tid for mødet.");
    startTransition(async () => {
      const r = await bookFollowUpMeeting(dealId, { startLocal: dateInput, durationMinutes: duration, online, colleagueIds: picked, sendInvite });
      if (!r.ok) return showToast(r.error);
      showToast(r.invite ? (r.invite.synced ? "Opfølgningsmøde booket og kalenderinvitation sendt." : `Opfølgningsmøde booket. ${r.invite.reason ?? "Invitationen kunne ikke sendes."}`) : "Opfølgningsmøde booket.");
      setOpen(false);
      setDateInput("");
      router.refresh();
    });
  }

  return (
    <div className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg border border-indigo-300 bg-white px-4 py-2 text-[13px] font-semibold text-indigo-700 shadow-sm transition-colors hover:bg-indigo-50"
      >
        🔁 Book opfølgningsmøde{upcoming.length ? ` (${upcoming.length})` : ""}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-20 mt-2 w-80 rounded-lg border border-indigo-200 bg-white p-4 shadow-lg">
          <p className="text-xs text-slate-500">Til kunder, der tager længere tid at lukke. Tæller med i møder booket som {firstNumber}. møde.</p>
          {upcoming.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-b border-slate-100 pb-3">
              {upcoming.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                  <span>
                    <b className="font-semibold">{2 + held + upcoming.indexOf(m)}. møde:</b> {when(m.atIso)}
                    {m.online ? " (online)" : ""}
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    className="text-xs font-medium text-rose-700 hover:underline"
                    onClick={() =>
                      startTransition(async () => {
                        const r = await cancelFollowUpMeeting(m.id);
                        showToast(r.ok ? "Mødet er aflyst i Arpo - husk at aflyse det i Google Kalender." : r.error);
                        router.refresh();
                      })
                    }
                  >
                    Aflys
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Mødetidspunkt</label>
          <input type="datetime-local" value={dateInput} onChange={(e) => setDateInput(e.target.value)} autoFocus className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-base" />
          <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Varighed</label>
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base">
            {[15, 30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>
                {m} minutter
              </option>
            ))}
          </select>
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={sendInvite} onChange={(e) => setSendInvite(e.target.checked)} className="h-4 w-4" />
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
                    <input type="checkbox" checked={picked.includes(c.id)} onChange={() => setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))} className="h-4 w-4" />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pending} onClick={book} className="flex-1 rounded-md bg-indigo-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
              {pending ? "Booker …" : "Book opfølgningsmøde"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-slate-300 px-3 py-2.5 text-sm text-slate-700">
              Annullér
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
