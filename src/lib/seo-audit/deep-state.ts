/** How long an extended analysis may run before it counts as failed (the function was stopped). */
export const DEEP_STALE_MS = 10 * 60_000;

/** Running, done, failed or not started - a run that never finished counts as failed. */
export function deepState(a: { deepStatus: string | null; deepStartedAt: Date | null }): "NONE" | "RUNNING" | "DONE" | "FAILED" {
  if (!a.deepStatus) return "NONE";
  if (a.deepStatus === "RUNNING" && (!a.deepStartedAt || Date.now() - a.deepStartedAt.getTime() > DEEP_STALE_MS)) return "FAILED";
  return a.deepStatus === "DONE" ? "DONE" : a.deepStatus === "FAILED" ? "FAILED" : "RUNNING";
}
