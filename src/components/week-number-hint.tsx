"use client";

import { useEffect, useState } from "react";

/*
 * "Uge 1" by the date field you're in - every date (and date + time) field in Arpo. The browser's own calendar can't
 * show week numbers, so the week of the chosen date is shown just above the field, while it has focus.
 * Only shown on top (fixed, no clicks) - never put into the page itself, so no form changes.
 */

/** ISO week (Monday first, week 1 holds 4 January). */
export function isoWeekOf(ymd: string): number | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() + 3 - day);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

const isDateField = (el: EventTarget | null): el is HTMLInputElement => el instanceof HTMLInputElement && (el.type === "date" || el.type === "datetime-local");

export function WeekNumberHint() {
  const [hint, setHint] = useState<{ week: number; top: number; left: number } | null>(null);
  useEffect(() => {
    let field: HTMLInputElement | null = null;
    const show = () => {
      if (!field || !field.isConnected) return setHint(null);
      const week = isoWeekOf(field.value);
      if (!week) return setHint(null);
      const r = field.getBoundingClientRect();
      setHint({ week, top: Math.max(4, r.top - 22), left: Math.max(4, r.right - 64) });
    };
    const focus = (e: Event) => {
      if (!isDateField(e.target)) return;
      field = e.target;
      show();
    };
    const change = (e: Event) => {
      if (e.target === field) show();
    };
    const blur = (e: Event) => {
      if (e.target === field) {
        field = null;
        setHint(null);
      }
    };
    const move = () => field && show();
    document.addEventListener("focusin", focus);
    document.addEventListener("input", change);
    document.addEventListener("change", change);
    document.addEventListener("focusout", blur);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", move);
    return () => {
      document.removeEventListener("focusin", focus);
      document.removeEventListener("input", change);
      document.removeEventListener("change", change);
      document.removeEventListener("focusout", blur);
      window.removeEventListener("scroll", move, true);
      window.removeEventListener("resize", move);
    };
  }, []);
  if (!hint) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed z-[100] rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white shadow" style={{ top: hint.top, left: hint.left }}>
      Uge {hint.week}
    </div>
  );
}
