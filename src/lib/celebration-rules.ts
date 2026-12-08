/*
 * When Arpo celebrates (lib/celebrations.ts draws it, the team sees it in Arpo):
 * - a seller passing each whole million sold ("Solgt for": establishment + the monthly price over the binding, by the
 *   day it was sold - tillægskontrakter on the one who sent them),
 * - the whole team passing 2 million, and each million after,
 * - Christmas 20-24 December and New Year's Eve 31 December (Danish time).
 * Kept free of the database, so it can be tested on its own.
 */

export const MILLION = 1_000_000;
/** The team's first celebration: 2 million (the owner's wish), then each million after. */
export const TEAM_FROM = 2 * MILLION;
/** How long a milestone is celebrated. */
export const CELEBRATE_DAYS = 7;

export type SaleEvent = { sellerId: string; at: Date; value: number };
export type Milestone = { who: string; amount: number; at: Date };

/** Every whole million passed, per seller (`who` = their id) and for the team (`who` = "team", from 2 million), with when. */
export function milestones(events: SaleEvent[]): Milestone[] {
  const out: Milestone[] = [];
  const per = new Map<string, number>();
  let team = 0;
  for (const e of [...events].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (!(e.value > 0)) continue;
    const before = per.get(e.sellerId) ?? 0;
    const after = before + e.value;
    per.set(e.sellerId, after);
    for (let m = Math.floor(before / MILLION) + 1; m <= Math.floor(after / MILLION); m++) out.push({ who: e.sellerId, amount: m * MILLION, at: e.at });
    const teamAfter = team + e.value;
    for (let m = Math.max(TEAM_FROM / MILLION, Math.floor(team / MILLION) + 1); m <= Math.floor(teamAfter / MILLION); m++) out.push({ who: "team", amount: m * MILLION, at: e.at });
    team = teamAfter;
  }
  return out;
}

/** The day in Denmark, as month (1-12) and day. */
export function danishDay(now: Date): { month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Copenhagen", month: "numeric", day: "numeric" }).formatToParts(now);
  return { month: Number(parts.find((p) => p.type === "month")?.value), day: Number(parts.find((p) => p.type === "day")?.value) };
}

/** Christmas (20-24 December), New Year's Eve (31 December) or nothing. */
export function season(now: Date): "jul" | "nytaar" | null {
  const { month, day } = danishDay(now);
  if (month === 12 && day >= 20 && day <= 24) return "jul";
  if (month === 12 && day === 31) return "nytaar";
  return null;
}

/** "1 million", "2 millioner". */
export const millions = (amount: number) => (amount === MILLION ? "1 million" : `${amount / MILLION} millioner`);
