/*
 * Who may cancel a meeting with a customer in Arpo, and how far back: a coming meeting anyone on the team; one that
 * has been held, admins always and sellers up to 14 days after it (registered by mistake, the customer didn't show).
 * Meeting times are Danish wall-clock digits stored as UTC.
 */

export const SELLER_CANCEL_DAYS = 14;

/** Now as Danish wall-clock digits stored as UTC - how meeting times are kept. */
export function danishWallNow(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")));
}

export function canCancelMeeting(at: Date, role: string | null | undefined, now: Date = danishWallNow()): boolean {
  if (role === "ADMIN") return true;
  return at.getTime() >= now.getTime() - SELLER_CANCEL_DAYS * 864e5;
}
