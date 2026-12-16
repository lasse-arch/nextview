/** How long an extended analysis may run before it counts as failed (the function was stopped). */
export const DEEP_STALE_MS = 10 * 60_000;

/** Running, done, failed or not started - a run that never finished counts as failed. */
export function deepState(a: { deepStatus: string | null; deepStartedAt: Date | null }): "NONE" | "RUNNING" | "DONE" | "FAILED" {
  if (!a.deepStatus) return "NONE";
  if (a.deepStatus === "RUNNING" && (!a.deepStartedAt || Date.now() - a.deepStartedAt.getTime() > DEEP_STALE_MS)) return "FAILED";
  return a.deepStatus === "DONE" ? "DONE" : a.deepStatus === "FAILED" ? "FAILED" : "RUNNING";
}

/** The extended analysis starts by itself on analyses finished within this time, so every new analysis gets it (older ones keep the button). */
const AUTO_DEEP_MS = 7 * 24 * 3_600_000;
export const autoDeep = (a: { finishedAt: Date | null }) => Boolean(a.finishedAt && Date.now() - a.finishedAt.getTime() < AUTO_DEEP_MS);
