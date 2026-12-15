"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { cancelMeetingInvite, sendFollowUpInvite, type CalendarSyncResult } from "@/lib/calendar-service";
import { dealName } from "@/lib/labels";
import { todayDk } from "@/lib/hr";
import { canCancelMeeting, danishWallNow, SELLER_CANCEL_DAYS } from "@/lib/meeting-cancel";
import { releaseCancelledMeetings } from "@/lib/meeting-stage";

/*
 * "Book nyt møde": a customer's next meeting (no. 2, 3 …) when it takes longer to close. Its own record
 * (FollowUpMeeting) - counted as a booked meeting like any other, and the first meeting stays as it was. Bookable once
 * the first meeting's day is over. "Møder pr. lukket aftale" counts them per signed deal.
 */

const wallClock = (raw: string) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(raw.trim()) ? raw.trim() : `${raw.trim()}Z`);
const DURATIONS = [15, 30, 45, 60, 90, 120];

export async function bookFollowUpMeeting(
  dealId: string,
  input: { startLocal: string; durationMinutes: number; online: boolean; colleagueIds: string[]; sendInvite: boolean }
): Promise<{ ok: true; invite: CalendarSyncResult | null } | { ok: false; error: string }> {
  const user = await requireUser();
  const deal = await prisma.deal.findUnique({ where: { id: String(dealId) } });
  if (!deal) return { ok: false, error: "Dealen findes ikke." };
  if (!deal.meetingDate) return { ok: false, error: "Book det første møde med Book møde." };
  if (deal.meetingDate.toISOString().slice(0, 10) >= todayDk()) return { ok: false, error: "Et nyt møde kan bookes, når dagen for det første møde er ovre." };
  const at = wallClock(String(input.startLocal ?? ""));
  if (isNaN(at.getTime())) return { ok: false, error: "Vælg dato og tidspunkt for mødet." };
  if (at.toISOString().slice(0, 10) < todayDk()) return { ok: false, error: "Mødet kan ikke ligge før i dag." };
  const durationMinutes = DURATIONS.includes(Number(input.durationMinutes)) ? Number(input.durationMinutes) : 30;
  const f = await prisma.followUpMeeting.create({ data: { dealId: deal.id, at, durationMinutes, online: Boolean(input.online), createdById: user.id } });

  const when = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(at);
  await prisma.note.create({ data: { dealId: deal.id, authorId: user.id, kind: "MANUAL", body: `Nyt møde booket ${when}${input.online ? " (online)" : ""}.` } });
  // Its own activity type - counted in "møder booket" with DEAL_STAGE_MEETING_BOOKED.
  await logActivity({ type: "DEAL_FOLLOW_UP_MEETING_BOOKED", message: `${user.name} bookede møde med ${dealName(deal)}`, actorId: user.id, dealId: deal.id });

  let invite: CalendarSyncResult | null = null;
  if (input.sendInvite) {
    const ids = (Array.isArray(input.colleagueIds) ? input.colleagueIds : []).map(String).slice(0, 10);
    const colleagues = ids.length ? await prisma.user.findMany({ where: { id: { in: ids }, disabledAt: null }, select: { email: true } }) : [];
    invite = await sendFollowUpInvite(f.id, user.id, colleagues.map((c) => c.email));
  }
  revalidatePath(`/arpo/deals/${deal.id}`);
  return { ok: true, invite };
}

/**
 * "Book møde" while the customer has a coming follow-up meeting: that meeting is moved (time, length, online) - not a
 * new one booked beside it - and its invitation is updated in the same Google event, so the customer gets "opdateret".
 */
export async function updateFollowUpMeeting(
  id: string,
  input: { startLocal: string; durationMinutes: number; online: boolean; colleagueIds: string[]; sendInvite: boolean }
): Promise<{ ok: true; invite: CalendarSyncResult | null } | { ok: false; error: string }> {
  const user = await requireUser();
  const f = await prisma.followUpMeeting.findUnique({ where: { id: String(id) }, include: { deal: true } });
  if (!f || f.cancelledAt) return { ok: false, error: "Mødet findes ikke." };
  if (f.at.getTime() + f.durationMinutes * 60_000 <= danishWallNow().getTime()) return { ok: false, error: "Mødet er afholdt - book et nyt i stedet." };
  const at = wallClock(String(input.startLocal ?? ""));
  if (isNaN(at.getTime())) return { ok: false, error: "Vælg dato og tidspunkt for mødet." };
  if (at.toISOString().slice(0, 10) < todayDk()) return { ok: false, error: "Mødet kan ikke ligge før i dag." };
  const durationMinutes = DURATIONS.includes(Number(input.durationMinutes)) ? Number(input.durationMinutes) : f.durationMinutes;
  await prisma.followUpMeeting.update({ where: { id: f.id }, data: { at, durationMinutes, online: Boolean(input.online) } });
  const fmt = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  await prisma.note.create({ data: { dealId: f.dealId, authorId: user.id, kind: "MANUAL", body: `Mødet ${fmt.format(f.at)} er flyttet til ${fmt.format(at)}${input.online ? " (online)" : ""} af ${user.name}.` } });

  // An invitation already sent is always updated (from the calendar it was sent from); none yet = sent when asked.
  let invite: CalendarSyncResult | null = null;
  if (f.googleEventId || input.sendInvite) {
    const ids = (Array.isArray(input.colleagueIds) ? input.colleagueIds : []).map(String).slice(0, 10);
    const colleagues = ids.length ? await prisma.user.findMany({ where: { id: { in: ids }, disabledAt: null }, select: { email: true } }) : [];
    invite = await sendFollowUpInvite(f.id, f.googleEventId && f.organizerId ? f.organizerId : user.id, colleagues.map((c) => c.email));
  }
  revalidatePath(`/arpo/deals/${f.dealId}`);
  return { ok: true, invite };
}

/**
 * Cancels a follow-up meeting in Arpo. A coming one is cancelled in Google Calendar too (Google tells the customer); one
 * already held (cancelled afterwards - registered by mistake, the customer didn't show) only in Arpo.
 */
export async function cancelFollowUpMeeting(id: string): Promise<{ ok: true; calendar: boolean } | { ok: false; error: string }> {
  const user = await requireUser();
  const f = await prisma.followUpMeeting.findUnique({ where: { id: String(id) } });
  if (!f || f.cancelledAt) return { ok: false, error: "Mødet findes ikke." };
  if (!canCancelMeeting(f.at, user.role)) return { ok: false, error: `Møder kan aflyses op til ${SELLER_CANCEL_DAYS} dage efter. Spørg en admin.` };
  const coming = f.at.getTime() >= danishWallNow().getTime();
  const calendar = coming ? await cancelMeetingInvite(f.organizerId, f.googleEventId) : true;
  await prisma.followUpMeeting.update({ where: { id: f.id }, data: { cancelledAt: new Date(), cancelledVia: "arpo" } });
  const when = new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "long", timeZone: "UTC" }).format(f.at);
  await prisma.note.create({ data: { dealId: f.dealId, authorId: user.id, kind: "MANUAL", body: `Mødet ${when} aflyst af ${user.name}.${calendarNote(coming, f.googleEventId, calendar)}` } });
  revalidatePath(`/arpo/deals/${f.dealId}`);
  return { ok: true, calendar };
}

/** What the note says about the invitation. */
function calendarNote(coming: boolean, eventId: string | null, cancelled: boolean): string {
  if (!coming || !eventId) return "";
  return cancelled ? " Invitationen er aflyst i Google Kalender." : " Invitationen kunne ikke aflyses automatisk - aflys den i Google Kalender.";
}

/**
 * Cancels the customer's first meeting in Arpo (also afterwards: see lib/meeting-cancel.ts), the same way as when it is
 * deleted in Google Calendar: the deal no longer has a meeting date, and the meeting stays in the history as cancelled.
 * A coming one is cancelled in Google Calendar too (Google tells the customer).
 */
export async function cancelFirstMeeting(dealId: string): Promise<{ ok: true; calendar: boolean } | { ok: false; error: string }> {
  const user = await requireUser();
  const d = await prisma.deal.findUnique({ where: { id: String(dealId) }, select: { id: true, ownerId: true, meetingDate: true, meetingDurationMinutes: true, googleCalendarEventId: true, meetingInviterId: true } });
  if (!d?.meetingDate) return { ok: false, error: "Mødet findes ikke." };
  if (!canCancelMeeting(d.meetingDate, user.role)) return { ok: false, error: `Møder kan aflyses op til ${SELLER_CANCEL_DAYS} dage efter. Spørg en admin.` };
  const coming = d.meetingDate.getTime() >= danishWallNow().getTime();
  const calendar = coming ? await cancelMeetingInvite(d.meetingInviterId ?? d.ownerId, d.googleCalendarEventId) : true;
  const when = new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(d.meetingDate);
  await prisma.$transaction([
    prisma.deal.update({ where: { id: d.id }, data: { meetingDate: null, googleCalendarEventId: null } }),
    prisma.followUpMeeting.create({ data: { dealId: d.id, at: d.meetingDate, durationMinutes: d.meetingDurationMinutes, googleEventId: d.googleCalendarEventId, organizerId: d.meetingInviterId, createdById: user.id, cancelledAt: new Date(), cancelledVia: "arpo", wasFirst: true } }),
    prisma.note.create({ data: { dealId: d.id, authorId: user.id, kind: "MANUAL", body: `Mødet ${when} aflyst af ${user.name}.${calendarNote(coming, d.googleCalendarEventId, calendar)}` } }),
  ]);
  await releaseCancelledMeetings([d.id]);
  revalidatePath(`/arpo/deals/${d.id}`);
  revalidatePath("/arpo/deals");
  return { ok: true, calendar };
}
