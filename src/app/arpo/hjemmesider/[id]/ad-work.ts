"use client";

import type { Strategy } from "@/lib/sites/strategy";
import type { EditStrategy } from "./stages";

/*
 * Annoncer remembers what the team is in the middle of: it lives in Strategy.adWork, so it is saved with the rest of
 * the strategy (this computer at once, Arpo a moment later) and is there again when the studio is opened on any
 * computer. A value that doesn't look right (an older shape) falls back to the empty one.
 */
export function useWork<T>(s: Strategy, set: EditStrategy, key: string, empty: T, ok: (v: unknown) => boolean): [T, (v: T | ((prev: T) => T)) => void] {
  const raw = s.adWork?.[key];
  const value = raw !== undefined && ok(raw) ? (raw as T) : empty;
  const put = (v: T | ((prev: T) => T)) =>
    set((d) => {
      const before = d.adWork?.[key];
      const prev = before !== undefined && ok(before) ? (before as T) : empty;
      const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
      d.adWork = { ...(d.adWork ?? {}) };
      if (next === null || next === undefined || next === empty) delete d.adWork[key];
      else d.adWork[key] = JSON.parse(JSON.stringify(next));
    });
  return [value, put];
}

export const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
