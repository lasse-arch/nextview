"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { saveMyAvailability } from "@/lib/actions/availability";
import { parseAvailability } from "@/lib/availability-parse";

type Span = { fromMin: number; toMin: number; note: string | null };
const DAYS = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];
const MONTHS = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];
const add = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const clock = (m: number) => `${Math.floor(m / 60)}${m % 60 ? `.${String(m % 60).padStart(2, "0")}` : ""}`;
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};
function weekNo(s: string) {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - first.getTime()) / 86_400_000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
}

/**
 * The filmer's 14 weeks: tap days, drag over them with the mouse, pick a week (its number), a weekday's heading or
 * "Alle / Hverdage / Weekender" - then say when you can: all day, morning, afternoon, your own hours, or not. Or write
 * it in one line ("uge 44 kun 11-20, ikke lørdag og søndag") and it's worked out (lib/availability-parse.ts). Days
 * you're booked show the filming. Every open day says Ledig (with its hours) or Ikke ledig. The columns are
 * minmax(0,1fr): with plain 1fr a long filming name widened its column and pushed days out of line on phones.
 */
export function AvailabilityCalendar({ start, today, last, saved: initial, booked }: { start: string; today: string; last: string; saved: Record<string, Span>; booked: Record<string, string[]> }) {
  const [saved, setSaved] = useState(initial);
  const [picked, setPicked] = useState<string[]>([]);
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("16:00");
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  // The days just saved: they flash green with a tick for a moment, so you see it took.
  const [justSaved, setJustSaved] = useState<string[]>([]);
  useEffect(() => {
    if (!justSaved.length) return;
    const t = setTimeout(() => setJustSaved([]), 2500);
    return () => clearTimeout(t);
  }, [justSaved]);
  const [pending, startTransition] = useTransition();
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (let d = start; d <= last; d = add(d, 7)) out.push(Array.from({ length: 7 }, (_, i) => add(d, i)));
    return out;
  }, [start, last]);
  const open = (d: string) => d >= today && d <= last;
  const toggle = (d: string) => open(d) && setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
  const pickWeekday = (i: number) => {
    const all = weeks.map((w) => w[i]).filter(open);
    setPicked((p) => (all.every((d) => p.includes(d)) ? p.filter((d) => !all.includes(d)) : [...new Set([...p, ...all])]));
  };
  const pickWeek = (w: string[]) => {
    const days = w.filter(open);
    setPicked((p) => (days.every((d) => p.includes(d)) ? p.filter((d) => !days.includes(d)) : [...new Set([...p, ...days])]));
  };
  const allOpen = useMemo(() => weeks.flat().filter(open), [weeks, today, last]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickWhere = (keep: (weekday: number) => boolean) => setPicked(allOpen.filter((d) => keep((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7)));
  const freeDays = Object.keys(saved).filter((d) => d >= today).length;

  // Dragging with the mouse: the first day says whether it adds or takes away, every day passed over follows.
  const drag = useRef<"add" | "remove" | null>(null);
  const pressed = useRef<string | null>(null); // the day a mouse press already toggled - its click is skipped
  useEffect(() => {
    const stop = () => (drag.current = null);
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, []);
  const dragTo = (d: string) => {
    if (!drag.current || !open(d)) return;
    const mode = drag.current;
    setPicked((p) => (mode === "add" ? (p.includes(d) ? p : [...p, d]) : p.filter((x) => x !== d)));
  };

  // "Skriv det": one line, worked out here - shown first, saved on "Gem".
  const [line, setLine] = useState("");
  const parsed = useMemo(() => (line.trim().length > 2 ? parseAvailability(line, { today, last }) : null), [line, today, last]);

  useEffect(() => {
    if (!note || note.error) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);

  function apply(span: { fromMin: number; toMin: number } | null, only?: string[]) {
    const dates = only ?? picked;
    if (!dates.length) return setNote({ text: "Vælg først de dage, det gælder.", error: true });
    startTransition(async () => {
      const r = await saveMyAvailability({ dates, fromMin: span?.fromMin ?? null, toMin: span?.toMin ?? null });
      if (!r.ok) return setNote({ text: r.error, error: true });
      setSaved((s) => {
        const n = { ...s };
        for (const d of dates) {
          if (span) n[d] = { ...span, note: null };
          else delete n[d];
        }
        return n;
      });
      setPicked([]);
      if (only) setLine("");
      setJustSaved(dates);
      setNote({ text: span ? `✓ Gemt: ${r.saved} ${r.saved === 1 ? "dag" : "dage"} sat som ledig ${clock(span.fromMin)}-${clock(span.toMin)}.` : `✓ Gemt: ${r.saved} ${r.saved === 1 ? "dag" : "dage"} sat som ikke ledig.` });
    });
  }

  const btn = "rounded-full px-3.5 py-2 text-[13.5px] font-medium disabled:opacity-50";
  return (
    <div>
      <p className="mb-4 text-[14px] leading-relaxed text-[#6e6e73]">
        Sæt de dage, du kan filme de næste 3 måneder. Vi booker dig kun på dage, hvor du er ledig, og du får en kalenderinvitation, når du er sat på en opgave. Lige nu er du ledig {freeDays} {freeDays === 1 ? "dag" : "dage"}.
      </p>

      {/* On a phone the box isn't kept on top (it would cover the calendar) - the bar at the bottom takes over there. */}
      <div className="z-10 mb-4 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-black/[.06] md:sticky md:top-2">
        <form
          className="mb-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (parsed && !("error" in parsed)) apply(parsed.span, parsed.dates);
          }}
        >
          <input
            value={line}
            onChange={(e) => setLine(e.target.value)}
            placeholder='Skriv det, fx "uge 44 kun 11-20, ikke lørdag og søndag"'
            className="min-w-0 flex-1 rounded-full bg-[#f2f2f7] px-4 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#0071e3]/40"
            aria-label="Skriv hvornår du er ledig"
          />
          <button type="submit" disabled={pending || !parsed || "error" in parsed} className={`${btn} bg-[#0071e3] text-white`}>
            Gem
          </button>
          {parsed && <p className={`w-full px-2 text-[13px] ${"error" in parsed ? "text-[#ff3b30]" : "text-[#1d1d1f]"}`}>{"error" in parsed ? parsed.error : parsed.summary}</p>}
        </form>
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[13px] text-[#6e6e73]">
          <span className="mr-1">{picked.length ? `${picked.length} ${picked.length === 1 ? "dag valgt" : "dage valgt"} - hvornår kan du?` : <>Eller vælg dage: tryk{" "}<span className="hidden md:inline">eller træk med musen{" "}</span>- eller</>}</span>
          <button type="button" onClick={() => pickWhere(() => true)} className="rounded-full bg-[#f2f2f7] px-2.5 py-1 font-medium text-[#1d1d1f] hover:bg-[#e5e5ea]">Alle</button>
          <button type="button" onClick={() => pickWhere((k) => k < 5)} className="rounded-full bg-[#f2f2f7] px-2.5 py-1 font-medium text-[#1d1d1f] hover:bg-[#e5e5ea]">Hverdage</button>
          <button type="button" onClick={() => pickWhere((k) => k >= 5)} className="rounded-full bg-[#f2f2f7] px-2.5 py-1 font-medium text-[#1d1d1f] hover:bg-[#e5e5ea]">Weekender</button>
          <span className="ml-1">- eller en uge eller en ugedag i kalenderen.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={pending} onClick={() => apply({ fromMin: 480, toMin: 1020 })} className={`${btn} bg-[#34c759] text-white`}>
            Hele dagen (8-17)
          </button>
          <button type="button" disabled={pending} onClick={() => apply({ fromMin: 480, toMin: 720 })} className={`${btn} bg-[#e8f8ec] text-[#1b7a35]`}>
            Formiddag (8-12)
          </button>
          <button type="button" disabled={pending} onClick={() => apply({ fromMin: 720, toMin: 1020 })} className={`${btn} bg-[#e8f8ec] text-[#1b7a35]`}>
            Eftermiddag (12-17)
          </button>
          <span className="flex items-center gap-1 rounded-full bg-[#f2f2f7] py-1 pl-3 pr-1 text-[13px]">
            <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="bg-transparent" aria-label="Fra" />
            -
            <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="bg-transparent" aria-label="Til" />
            <button type="button" disabled={pending} onClick={() => apply({ fromMin: toMin(from), toMin: toMin(to) })} className={`${btn} bg-white py-1 text-[#0071e3]`}>
              Sæt
            </button>
          </span>
          <button type="button" disabled={pending} onClick={() => apply(null)} className={`${btn} bg-[#f2f2f7] text-[#ff3b30]`}>
            Ikke ledig
          </button>
          {picked.length > 0 && (
            <button type="button" onClick={() => setPicked([])} className={`${btn} text-[#6e6e73]`}>
              Ryd valg
            </button>
          )}
        </div>
        {pending ? (
          <p className="mt-2 flex items-center gap-2 text-[13px] font-medium text-[#0071e3]"><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#0071e3]/30 border-t-[#0071e3]" aria-hidden />Gemmer …</p>
        ) : note && <p className={`mt-2 text-[13px] ${note.error ? "text-[#ff3b30]" : "rounded-lg bg-[#e8f8ec] px-2.5 py-1.5 font-semibold text-[#1b7a35]"}`}>{note.text}</p>}
      </div>

      {(picked.length > 0 || note || pending) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[.08] bg-white/95 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-4px_16px_rgba(0,0,0,.06)] backdrop-blur md:hidden">
          {pending ? (
            <p className="mb-1.5 flex items-center gap-2 text-[14px] font-medium text-[#0071e3]"><span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0071e3]/30 border-t-[#0071e3]" aria-hidden />Gemmer …</p>
          ) : note && <p className={`mb-1.5 text-[14px] ${note.error ? "text-[#ff3b30]" : "rounded-lg bg-[#e8f8ec] px-2.5 py-1.5 font-semibold text-[#1b7a35]"}`}>{note.text}</p>}
          {picked.length > 0 && (
            <>
              <p className="mb-1.5 text-[13px] text-[#6e6e73]">{`${picked.length} ${picked.length === 1 ? "dag valgt" : "dage valgt"} - hvornår kan du?`}</p>
              <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5">
                <button type="button" disabled={pending} onClick={() => apply({ fromMin: 480, toMin: 1020 })} className={`${btn} flex-none bg-[#34c759] text-white`}>Hele dagen</button>
                <button type="button" disabled={pending} onClick={() => apply({ fromMin: 480, toMin: 720 })} className={`${btn} flex-none bg-[#e8f8ec] text-[#1b7a35]`}>Formiddag</button>
                <button type="button" disabled={pending} onClick={() => apply({ fromMin: 720, toMin: 1020 })} className={`${btn} flex-none bg-[#e8f8ec] text-[#1b7a35]`}>Eftermiddag</button>
                <button type="button" disabled={pending} onClick={() => apply({ fromMin: toMin(from), toMin: toMin(to) })} className={`${btn} flex-none bg-[#f2f2f7] text-[#0071e3]`}>{`${from}-${to}`}</button>
                <button type="button" disabled={pending} onClick={() => apply(null)} className={`${btn} flex-none bg-[#f2f2f7] text-[#ff3b30]`}>Ikke ledig</button>
                <button type="button" onClick={() => setPicked([])} className={`${btn} flex-none text-[#6e6e73]`}>Ryd</button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[12px] text-[#6e6e73]">
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded bg-[#c9f0d3] ring-1 ring-[#34c759]/60" /> Ledig (med tid)</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded bg-[#f2f2f7] ring-1 ring-black/10" /> Ikke ledig</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded bg-[#0071e3]" /> Filmning du er sat på</span>
      </div>
      <style>{`@keyframes savedFlash{0%{background:#34c759;transform:scale(.96)}60%{background:#bdf0c9;transform:scale(1.02)}100%{background:#c9f0d3;transform:scale(1)}}.saved-flash{animation:savedFlash 1.2s ease-out}`}</style>
      <div className={`overflow-hidden rounded-2xl bg-white ring-1 ring-black/[.06] ${picked.length > 0 || note ? "mb-36 md:mb-0" : ""}`}>
        <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] md:grid-cols-[52px_repeat(7,minmax(0,1fr))] border-b border-black/[.06] bg-[#f9f9fb]">
          <span />
          {DAYS.map((d, i) => (
            <button key={d} type="button" onClick={() => pickWeekday(i)} className="py-2 text-center text-[12px] font-semibold text-[#6e6e73] hover:text-[#0071e3]" title={`Vælg alle ${d.toLowerCase()}dage`}>
              {d}
            </button>
          ))}
        </div>
        {weeks.map((w) => (
          <div key={w[0]} className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] md:grid-cols-[52px_repeat(7,minmax(0,1fr))] border-b border-black/[.04] last:border-0">
            <button type="button" onClick={() => pickWeek(w)} className="flex flex-col items-center justify-center text-[11px] leading-tight text-[#8e8e93] hover:text-[#0071e3]" title={`Vælg uge ${weekNo(w[0])}`}>
              <span>uge</span>
              <span className="font-semibold">{weekNo(w[0])}</span>
            </button>
            {w.map((d) => {
              const s = saved[d];
              const b = booked[d];
              const sel = picked.includes(d);
              const flash = justSaved.includes(d);
              const n = Number(d.slice(8));
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!open(d)}
                  // Mouse: press and drag over days. Touch keeps the tap (dragging there scrolls the page).
                  onPointerDown={(e) => {
                    if (e.pointerType !== "mouse" || e.button !== 0 || !open(d)) return;
                    e.preventDefault();
                    drag.current = picked.includes(d) ? "remove" : "add";
                    pressed.current = d;
                    dragTo(d);
                  }}
                  onPointerEnter={() => dragTo(d)}
                  onClick={() => {
                    // A mouse press already did it (pointerdown); a tap or the keyboard toggles here.
                    if (pressed.current === d) return void (pressed.current = null);
                    pressed.current = null;
                    toggle(d);
                  }}
                  className={`relative m-0.5 flex min-h-[64px] min-w-0 select-none flex-col items-start overflow-hidden rounded-lg p-1 text-left transition md:p-1.5 ${!open(d) ? "opacity-35" : "hover:ring-1 hover:ring-[#0071e3]/40"} ${s ? "bg-[#c9f0d3] ring-1 ring-inset ring-[#34c759]/50" : open(d) ? "bg-[#f7f7f9]" : "bg-transparent"} ${sel ? "ring-2 ring-[#0071e3]" : ""} ${sel && pending ? "animate-pulse" : ""} ${flash ? "saved-flash" : ""}`}
                >
                  <span className={`text-[12px] font-semibold ${d === today ? "text-[#0071e3]" : "text-[#1d1d1f]"}`}>
                    {n}
                    {n === 1 || d === w[0] ? <span className="ml-0.5 font-normal text-[#8e8e93]">{MONTHS[Number(d.slice(5, 7)) - 1]}</span> : null}
                  </span>
                  {flash && <span className="absolute bottom-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#34c759] text-[10px] font-bold text-white" aria-hidden>✓</span>}
                  {s ? (
                    <span className="mt-0.5 w-full text-[10.5px] font-semibold leading-tight text-[#1b7a35] md:text-[11px]">
                      <span className="hidden md:inline">Ledig </span>
                      {`${clock(s.fromMin)}-${clock(s.toMin)}`}
                    </span>
                  ) : (
                    open(d) && <span className="mt-0.5 w-full text-[10px] leading-tight text-[#8e8e93] md:text-[11px]">Ikke ledig</span>
                  )}
                  {b?.map((x) => (
                    <span key={x} className="mt-0.5 block w-full min-w-0 truncate rounded bg-[#0071e3] px-1 text-[10px] font-medium text-white md:text-[10.5px]" title={x}>
                      🎬 {x}
                    </span>
                  ))}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
