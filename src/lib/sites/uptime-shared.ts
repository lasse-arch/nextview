/*
 * The uptime check's rule, pure (lib/sites/uptime.ts): DOWN_AFTER failed checks in a row = down (one outage, one
 * bell), the first good check after that = up again.
 */

export const DOWN_AFTER = 2;

export type UptimeState = { fails: number; checkedAt?: string; okAt?: string; ms?: number; firstAt?: string; since?: string };

export function uptimeStep(prev: UptimeState | undefined, seen: { ok: boolean; ms: number }, now: Date): { state: UptimeState; open: boolean; close: boolean; since?: Date } {
  const p: UptimeState = prev ?? { fails: 0 };
  const at = now.toISOString();
  const base = { checkedAt: at, ms: seen.ms, firstAt: p.firstAt ?? at };
  if (seen.ok) return { state: { ...base, fails: 0, okAt: at }, open: false, close: p.fails >= DOWN_AFTER };
  const fails = p.fails + 1;
  // The outage starts at the first failed check of the row.
  const since = p.fails === 0 ? at : (p.since ?? at);
  const state = { ...base, fails, okAt: p.okAt, since };
  return fails === DOWN_AFTER ? { state, open: true, close: false, since: new Date(since) } : { state, open: false, close: false };
}
