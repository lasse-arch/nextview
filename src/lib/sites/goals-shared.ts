/*
 * A customer site's goals (SiteGoal, lib/sites/goals.ts), shared by Arpo's editor and /kunde: the kinds, the words
 * in Danish and English, and how far a goal has come. A goal is either a place on Google for a search word (from the
 * daily DataForSEO measurement) or a number in the last 30 days (henvendelser, handlinger, besøg - the site's own
 * cookie-free counts). The team writes what we are doing about it now; the customer reads that as it stands.
 */

export const GOAL_KINDS = [
  ["placering", "Placering på Google"],
  ["henvendelser", "Henvendelser om måneden"],
  ["handlinger", "Opkald, mails og formularer om måneden"],
  ["besoeg", "Besøg om måneden"],
] as const;
export type GoalKind = (typeof GOAL_KINDS)[number][0];
export const isGoalKind = (k: unknown): k is GoalKind => GOAL_KINDS.some(([x]) => x === k);

export const MAX_GOALS = 5;
export const MAX_GOAL_NOTE = 400;
/** A place outside the measured 30 counts as 31. */
export const NOT_PLACED = 31;

export type GoalView = {
  id: string;
  kind: GoalKind;
  query: string | null;
  target: number;
  start: number | null;
  /** Now: the place (null = not in the first 30, or not measured) or the number in the last 30 days. */
  current: number | null;
  note: string;
  status: "aktiv" | "naaet" | "stoppet";
  reachedAt: string | null;
  createdAt: string;
};

/** 0-100: how far from the start towards the target. */
export function goalProgress(g: Pick<GoalView, "kind" | "target" | "start" | "current">): number {
  if (g.kind === "placering") {
    const now = g.current ?? NOT_PLACED;
    if (now <= g.target) return 100;
    const from = Math.max(g.start ?? NOT_PLACED, now);
    if (from <= g.target) return 0;
    return Math.max(0, Math.min(100, Math.round(((from - now) / (from - g.target)) * 100)));
  }
  if (g.target <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round(((g.current ?? 0) / g.target) * 100)));
}

export const goalReached = (g: Pick<GoalView, "kind" | "target" | "current">) => (g.kind === "placering" ? g.current != null && g.current <= g.target : (g.current ?? 0) >= g.target);

type Lang = "da" | "en";

export function goalTitle(g: Pick<GoalView, "kind" | "query" | "target">, lang: Lang = "da"): string {
  const n = g.target.toLocaleString(lang === "en" ? "en-GB" : "da-DK");
  if (g.kind === "placering") {
    const top = g.target === 1 ? (lang === "en" ? "Number 1" : "Nr. 1") : `Top ${g.target}`;
    return lang === "en" ? `${top} on Google for "${g.query}"` : `${top} på Google for "${g.query}"`;
  }
  if (g.kind === "henvendelser") return lang === "en" ? `${n} enquiries a month` : `${n} henvendelser om måneden`;
  if (g.kind === "handlinger") return lang === "en" ? `${n} calls, e-mails and forms a month` : `${n} opkald, mails og formularer om måneden`;
  return lang === "en" ? `${n} visits a month` : `${n} besøg om måneden`;
}

/** Where the goal stands, in a few words. */
export function goalNow(g: Pick<GoalView, "kind" | "current" | "start">, lang: Lang = "da"): string {
  if (g.kind === "placering") {
    const now = g.current == null ? (lang === "en" ? "not in the top 30" : "ikke i top 30") : lang === "en" ? `place ${g.current}` : `plads ${g.current}`;
    const from = g.start == null ? (lang === "en" ? "not in the top 30" : "ikke i top 30") : lang === "en" ? `place ${g.start}` : `plads ${g.start}`;
    return lang === "en" ? `Now ${now}, from ${from}` : `Nu ${now}, fra ${from}`;
  }
  const n = (g.current ?? 0).toLocaleString(lang === "en" ? "en-GB" : "da-DK");
  return lang === "en" ? `${n} in the last 30 days` : `${n} de sidste 30 dage`;
}
