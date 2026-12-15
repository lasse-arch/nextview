import { prisma } from "@/lib/db";
import { cancelCalendarEvent, getCalendarEventState, upsertCalendarEvent } from "@/lib/google-calendar";
import { dealName } from "@/lib/labels";

export const MEETING_TIME_ZONE = "Europe/Copenhagen";

export type CalendarSyncResult = { synced: boolean; reason?: string };

/**
 * meetingDate is parsed from a plain "datetime-local" form field with no
 * timezone info, so its stored instant's UTC digits are actually the
 * intended Europe/Copenhagen wall-clock digits (e.g. a form value of
 * "20:00" round-trips as 20:00 UTC, not 20:00 Copenhagen time). Google
 * Calendar must therefore receive those literal digits with an explicit
 * timeZone rather than a real UTC instant, or it double-converts and shows
 * the wrong local time (e.g. 22:00 in summer, when DST adds two hours).
 */
export function toWallClockDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(
    date.getUTCHours()
  )}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/**
 * Creates or updates a Google Calendar event for a deal's booked meeting,
 * on the deal owner's connected Google account, inviting both the deal's
 * contact person and the owner (seller) themselves - being the calendar
 * it's created on doesn't automatically add them as a guest with an RSVP,
 * so they'd otherwise be missing from the invite's guest list. Never
 * throws - integration is best-effort and must not block saving the deal
 * itself if Google isn't connected or errors out.
 *
 * `extraAttendeeEmails` lets whoever sends the invite pull in colleagues too
 * (e.g. Gustav inviting Victor along), on top of the owner and the contact.
 * `customBody`, if given, is inserted as an extra paragraph into the
 * standard invite text, for anything specific to this particular meeting.
 */
/** The invitation's words for a meeting (the first one and a follow-up alike). */
function meetingDescription(organizer: { name: string; lastName: string | null; email: string; phone: string | null }, isOnline: boolean, customBody?: string): string {
  const sellerFullName = [organizer.name, organizer.lastName].filter(Boolean).join(" ");
  return [
    "Hej,",
    "",
    "Tak for at du har sat tid af til at mødes med os.",
    "",
    "Vi glæder os til at snakke med dig og fortælle mere om, hvad vi kan hjælpe med.",
    ...(isOnline ? ["", "Mødet foregår online - linket til Google Meet står i invitationen."] : []),
    ...(customBody?.trim() ? ["", customBody.trim()] : []),
    "",
    "Har du lyst til at kigge lidt nærmere på os inden mødet, er du velkommen til at besøge www.nextview360.dk",
    "",
    "Med venlig hilsen",
    sellerFullName,
    organizer.email,
    organizer.phone ?? "",
  ].join("\n");
}

/**
 * Cancels a meeting's invitation in its organizer's Google Calendar - Google sends the customer and the colleagues its
 * usual cancellation (like "Afmeld filming"). True when it's gone; false when it couldn't be done (no Google account,
 * Google not answering) - then it's cancelled by hand. Never throws.
 */
export async function cancelMeetingInvite(organizerId: string | null, eventId: string | null): Promise<boolean> {
  if (!eventId) return true;
  if (!organizerId) return false;
  const account = await prisma.emailAccount.findUnique({ where: { userId_provider: { userId: organizerId, provider: "GOOGLE" } } });
  if (!account) return false;
  return cancelCalendarEvent(account, eventId).then(
    () => true,
    (err: unknown) => (console.error("[møde] aflysning i Google fejlede", err instanceof Error ? err.message : err), false)
  );
}

/**
 * The calendar invitation for a customer's next meeting ("Book nyt møde"): its own event (the first meeting's stays as it was), from the
 * calendar of whoever books it, to them, the customer and any colleagues. Never throws.
 */
export async function sendFollowUpInvite(followUpId: string, organizerUserId: string, extraAttendeeEmails: string[] = [], customBody?: string): Promise<CalendarSyncResult> {
  const f = await prisma.followUpMeeting.findUnique({ where: { id: followUpId }, include: { deal: true } });
  if (!f) return { synced: false, reason: "Mødet findes ikke." };
  const organizer = await prisma.user.findUniqueOrThrow({ where: { id: organizerUserId } });
  const account = await prisma.emailAccount.findUnique({ where: { userId_provider: { userId: organizer.id, provider: "GOOGLE" } } });
  if (!account) return { synced: false, reason: "Du har ikke forbundet din Google-konto under Indstillinger → E-mail - så kan invitationen ikke sendes fra dig. Mødet er booket." };
  const end = new Date(f.at.getTime() + f.durationMinutes * 60_000);
  try {
    const eventId = await upsertCalendarEvent(account, {
      eventId: f.organizerId === organizer.id ? f.googleEventId : null,
      summary: `${dealName(f.deal)} x Nextview360`,
      description: meetingDescription(organizer, f.online, customBody),
      startIso: toWallClockDateTime(f.at),
      endIso: toWallClockDateTime(end),
      timeZone: MEETING_TIME_ZONE,
      attendeeEmails: [organizer.email, f.deal.contactEmail, ...extraAttendeeEmails],
      acceptedEmails: [organizer.email],
      online: f.online,
    });
    await prisma.followUpMeeting.update({ where: { id: f.id }, data: { googleEventId: eventId, organizerId: organizer.id } });
    return { synced: true };
  } catch (err) {
    console.error("Follow-up invite failed", err);
    return { synced: false, reason: err instanceof Error ? err.message : "Ukendt fejl" };
  }
}

export async function syncDealMeetingToCalendar(
  dealId: string,
  extraAttendeeEmails: string[] = [],
  customBody?: string,
  durationMinutes?: number,
  /** Who sends the invite (from their own Google calendar, signed with
   * their name) - the deal's owner unless given, e.g. whoever booked the
   * meeting from the ringeliste. */
  organizerUserId?: string,
  /** Online (a Google Meet link) - saved on the deal; left out = what the deal already says (in person by default). */
  online?: boolean
): Promise<CalendarSyncResult> {
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, include: { owner: true } });
  if (!deal || !deal.meetingDate) {
    return { synced: false, reason: "Ingen mødedato sat." };
  }
  let organizer =
    organizerUserId && organizerUserId !== deal.ownerId
      ? await prisma.user.findUniqueOrThrow({ where: { id: organizerUserId } })
      : deal.owner;

  let account = await prisma.emailAccount.findUnique({
    where: { userId_provider: { userId: organizer.id, provider: "GOOGLE" } },
  });
  // A coming meeting already sent from a colleague's calendar: that invitation is moved (the customer gets "opdateret",
  // not a second invitation) - an event can only be changed from its organizer's calendar.
  const sentBy = deal.meetingInviterId ?? deal.ownerId;
  if (deal.googleCalendarEventId && sentBy !== organizer.id) {
    const theirs = await prisma.emailAccount.findUnique({ where: { userId_provider: { userId: sentBy, provider: "GOOGLE" } } });
    const state = theirs ? await getCalendarEventState(theirs, deal.googleCalendarEventId).catch(() => null) : null;
    if (theirs && state?.state === "alive" && new Date(state.endIso).getTime() > Date.now()) {
      organizer = await prisma.user.findUniqueOrThrow({ where: { id: sentBy } });
      account = theirs;
    }
  }
  // The invitation always comes from one of us - the one who books - never from someone else's calendar in their place.
  if (!account) {
    return { synced: false, reason: "Du har ikke forbundet din Google-konto under Indstillinger → E-mail - så kan invitationen ikke sendes fra dig. Mødet er booket." };
  }

  if (durationMinutes && durationMinutes !== deal.meetingDurationMinutes) {
    await prisma.deal.update({ where: { id: deal.id }, data: { meetingDurationMinutes: durationMinutes } });
  }
  const isOnline = online ?? deal.meetingOnline;
  if (isOnline !== deal.meetingOnline) await prisma.deal.update({ where: { id: deal.id }, data: { meetingOnline: isOnline } });

  const start = deal.meetingDate;
  const end = new Date(start.getTime() + (durationMinutes ?? deal.meetingDurationMinutes) * 60_000);

  const description = meetingDescription(organizer, isOnline, customBody);

  try {
    const eventId = await upsertCalendarEvent(account, {
      // An event lives in its organizer's calendar - updated only from there; from someone else's it's a new one.
      eventId: organizer.id === (deal.meetingInviterId ?? deal.ownerId) ? deal.googleCalendarEventId : null,
      summary: `${dealName(deal)} x Nextview360`,
      description,
      startIso: toWallClockDateTime(start),
      endIso: toWallClockDateTime(end),
      timeZone: MEETING_TIME_ZONE,
      attendeeEmails: [organizer.email, deal.contactEmail, ...extraAttendeeEmails],
      acceptedEmails: [organizer.email],
      online: isOnline,
    });

    if (eventId !== deal.googleCalendarEventId || organizer.id !== deal.meetingInviterId) {
      await prisma.deal.update({ where: { id: deal.id }, data: { googleCalendarEventId: eventId, meetingInviterId: organizer.id } });
    }

    return { synced: true };
  } catch (err) {
    console.error("Google Calendar sync failed", err);
    return { synced: false, reason: err instanceof Error ? err.message : "Ukendt fejl" };
  }
}
