import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { dealName } from "@/lib/labels";

/** Now as Danish wall-clock digits stored as UTC - how filming and meeting times are kept. */
export function danishWallNow(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")));
}

/**
 * A deal on "Booket filmning dag" whose filming is over (its start plus the expected length has passed) moves on to
 * "Filmet" by itself, with a note and a line in the activity log. Only from "Booket filmning dag" - never back from a
 * later stage. `dealId` limits it to one deal (the deal page); without it, every such deal (the daily cron and while
 * the team uses Arpo).
 */
export async function advanceFilmedDeals(dealId?: string): Promise<number> {
  const now = danishWallNow();
  const due = await prisma.deal.findMany({
    where: { stage: "FILMING_BOOKED", filmingAt: { not: null, lte: now }, ...(dealId ? { id: dealId } : {}) },
    select: { id: true, companyName: true, displayName: true, filmingAt: true, filmingDurationMinutes: true, filmedAt: true, ownerId: true },
  });
  let moved = 0;
  for (const d of due) {
    if (d.filmingAt!.getTime() + (d.filmingDurationMinutes ?? 0) * 60_000 > now.getTime()) continue;
    // Claimed by the stage itself, so two runs at once move it only once.
    const r = await prisma.deal.updateMany({ where: { id: d.id, stage: "FILMING_BOOKED" }, data: { stage: "FILMED", ...(d.filmedAt ? {} : { filmedAt: new Date() }) } });
    if (r.count !== 1) continue;
    moved++;
    await prisma.note.create({ data: { dealId: d.id, authorId: d.ownerId, kind: "MANUAL", body: "Optagelsen er overstået - dealen er sat til \"Filmet\" automatisk." } }).catch(() => {});
    await logActivity({ type: "DEAL_STAGE_FILMED", message: `${dealName(d)} er filmet (sat automatisk, da optagelsen var overstået)`, dealId: d.id }).catch(() => {});
  }
  return moved;
}

/** advanceFilmedDeals for all deals at most every 15 minutes while the team is in Arpo (after the page). */
export async function advanceFilmedDealsIfDue(): Promise<void> {
  try {
    const key = "FILMED_ADVANCE_AT";
    await prisma.integrationSetting.upsert({ where: { key }, create: { key, value: "0", updatedAt: new Date(0) }, update: {} });
    const claimed = await prisma.integrationSetting.updateMany({ where: { key, updatedAt: { lt: new Date(Date.now() - 15 * 60_000) } }, data: { value: new Date().toISOString() } });
    if (claimed.count !== 1) return;
    await advanceFilmedDeals();
  } catch (err) {
    console.error("Filmet-stadie:", err);
  }
}
