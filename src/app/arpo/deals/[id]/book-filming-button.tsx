"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bookFilming, cancelFilming } from "@/lib/actions/filming";
import { crewDay } from "@/lib/actions/availability";
import { useToast } from "@/components/toast";

const HOUR_OPTIONS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
/** Today as YYYY-MM-DD (outside render's purity rule). */
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

/**
 * "Book filming" next to "Book møde": picks when we come out to film, who
 * from Nextview360 films (Lasse, Victor or both - any user can be ticked)
 * and roughly how many hours it takes, then sends a calendar invite to the
 * contract e-mail plus an optional "Send også til" address.
 */
export function BookFilmingButton({
  dealId,
  currentFilmingAtIso,
  currentHours,
  currentCrewIds,
  contactEmail,
  crewOptions,
  defaultCrewIds,
}: {
  dealId: string;
  currentFilmingAtIso: string | null;
  currentHours: number | null;
  currentCrewIds: string[];
  contactEmail: string | null;
  crewOptions: { id: string; name: string }[];
  defaultCrewIds: string[];
}) {
  const [open, setOpen] = useState(false);
  // The filming's day is over: a new booking sends a new invitation and leaves the old one as it was.
  const [past] = useState(() => Boolean(currentFilmingAtIso && currentFilmingAtIso.slice(0, 10) < today()));
  const booked = Boolean(currentFilmingAtIso && !past);
  const [startLocal, setStartLocal] = useState(currentFilmingAtIso && !past ? currentFilmingAtIso.slice(0, 16) : "");
  const [hours, setHours] = useState(currentHours ?? 2);
  const [crew, setCrew] = useState<string[]>(currentCrewIds.length ? currentCrewIds : defaultCrewIds);
  const [email, setEmail] = useState(contactEmail ?? "");
  const [extra, setExtra] = useState("");
  const [pending, startTransition] = useTransition();
  // Who is free on the chosen day (their own "tilgængelighed") and who is already out filming then.
  const [day, setDay] = useState<{ date: string; info: Awaited<ReturnType<typeof crewDay>> } | null>(null);
  const chosenDate = startLocal.slice(0, 10);
  useEffect(() => {
    if (!open || !/^\d{4}-\d{2}-\d{2}$/.test(chosenDate)) return;
    let live = true;
    crewDay(chosenDate, dealId).then((info) => live && setDay({ date: chosenDate, info }));
    return () => {
      live = false;
    };
  }, [open, chosenDate, dealId]);
  const dayInfo = day?.date === chosenDate ? day.info : null;
  const router = useRouter();
  const showToast = useToast();

  function toggle(id: string) {
    setCrew((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function submit() {
    startTransition(async () => {
      const result = await bookFilming(dealId, {
        startLocal,
        hours,
        crewUserIds: crew,
        contactEmail: email,
        extraEmails: extra,
      });
      if (result.ok) {
        showToast(booked ? `Filming rettet - opdatering sendt til ${result.sentTo.join(", ")}.` : `Optagelse booket - invitation sendt til ${result.sentTo.join(", ")}.`);
        setOpen(false);
        router.refresh();
      } else {
        showToast(result.error);
      }
    });
  }

  function cancel() {
    if (!confirm("Afmeld filmingen? Invitationen aflyses, så kunden og dem der skulle filme får besked fra Google Kalender.")) return;
    startTransition(async () => {
      const r = await cancelFilming(dealId);
      if (r.ok) {
        showToast(r.calendar ? "Filmingen er afmeldt, og invitationen er aflyst." : "Filmingen er afmeldt i Arpo - aflys invitationen i Google Kalender.");
        setOpen(false);
        router.refresh();
      } else {
        showToast(r.error);
      }
    });
  }

  const label = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500";
  // min-w-0 + appearance-none: iOS gives a date field its own width, which otherwise runs out of the box.
  const input = "mt-1.5 block w-full min-w-0 max-w-full appearance-none rounded-md border border-slate-300 px-3 py-2.5 text-base";

  return (
    <div className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg bg-rose-600 px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-rose-700"
      >
        🎬 {currentFilmingAtIso && !past ? "Ret filming" : past ? "Book ny filming" : "Book filming"}
      </button>
      {open && (
        <div className="fixed inset-x-4 top-20 z-30 max-h-[80vh] overflow-y-auto overflow-x-hidden rounded-lg border border-rose-200 bg-white p-4 shadow-lg sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:max-h-none sm:w-80 sm:overflow-visible">
          {booked && (
            <div className="mb-3 flex items-center gap-3 rounded-md bg-rose-50 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">Booket</p>
                <p className="text-sm text-slate-800">
                  {new Date(currentFilmingAtIso!).toLocaleString("da-DK", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
              <button
                type="button"
                onClick={cancel}
                disabled={pending}
                className="shrink-0 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                Afmeld filming
              </button>
            </div>
          )}
          <label className={label}>Starttidspunkt</label>
          <input
            type="datetime-local"
            value={startLocal}
            onChange={(e) => setStartLocal(e.target.value)}
            autoFocus
            className={input}
          />
          <label className={`${label} mt-3`}>Forventet varighed</label>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={`${input} bg-white`}>
            {HOUR_OPTIONS.map((h) => (
              <option key={h} value={h}>
                {String(h).replace(".", ",")} {h === 1 ? "time" : "timer"}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Kun starttidspunktet er bindende - invitationen skriver, at sluttiden er et estimat.
          </p>

          <p className={`${label} mt-3`}>Hvem filmer?</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {crewOptions.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={crew.includes(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4" />
                {c.name}
                {dayInfo?.[c.id] && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${dayInfo[c.id].busy.length ? "bg-amber-50 text-amber-800" : dayInfo[c.id].free ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                    {dayInfo[c.id].busy.length ? `filmer allerede ${dayInfo[c.id].busy.join(", ")}` : dayInfo[c.id].free ? `ledig ${dayInfo[c.id].free}` : "ikke sat som ledig"}
                  </span>
                )}
              </label>
            ))}
          </div>

          <label className={`${label} mt-3`}>Kundens e-mail (fra kontrakten)</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
          <label className={`${label} mt-3`}>Send også til</label>
          <input
            type="text"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="fx pedel@skole.dk"
            className={input}
          />

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={pending}
              className="flex-1 rounded-md bg-rose-600 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {pending ? "Sender…" : booked ? "Gem og send opdatering" : "Book og send invitation"}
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
