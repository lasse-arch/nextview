import { releaseCancelledMeetings } from "@/lib/meeting-stage";
import { prisma } from "@/lib/db";
import { getCalendarEventState, listCalendarEvents, type GoogleCalendarEvent } from "@/lib/google-calendar";
import { dealName } from "@/lib/labels";

const CPH_TZ = "Europe/Copenhagen";

/** "Out of Office" (Calendar's own block type, or someone manually titling a
 * block "OOO"/"Out of office") isn't a meeting and must not count as one -
 * neither shown on the grid nor counted in the meeting-hours stats. */
function isOutOfOffice(event: Pick<GoogleCalendarEvent, "eventType" | "summary">): boolean {
  if (event.eventType === "outOfOffice") return true;
  return /\bout[\s-]?of[\s-]?office\b|\bo\.?o\.?o\.?\b/i.test(event.summary);
}

/**
 * Whether a Google-only event is an internal team thing rather than a
 * customer meeting - explicitly marked by whoever wrote the title, the same
 * way OOO is detected, rather than guessed. An earlier version guessed this
 * from "every attendee is one of our own users", which false-positived on
 * things like a personal reminder ("Ring til Lars") that happened to have a
 * colleague along - titling isn't a guess, it's what the person meant.
 * Recognizes "internt" as a whole word anywhere in the title, so "[internt]",
 * "(internt)" or just "internt mandagsmøde" all work.
 */
function isMarkedInternal(summary: string): boolean {
  return /\binternt\b/i.test(summary);
}

/**
 * Whether a Google-only event is a filming/recording job ("Filme hos ...",
 * "Film", "Optagelse", "Drone-optagelse", ...) rather than a sales meeting -
 * detected from the title the same way as "internt". Shown on the grid but
 * not counted in the meeting stats.
 */
function isMarkedFilming(summary: string): boolean {
  return /(^|[^a-zæøå])(film|optag)/i.test(summary);
}

/** Adds `days` via pure UTC date math - avoids any ambiguity from the
 * server's local timezone setting, unlike date-fns' local-getter-based helpers. */
function addUtcDays(date: Date, days: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

/**
 * Monday-anchored UTC-midnight date for the week containing `date`. Uses
 * `date`'s own UTC digits as the "day" - consistent with how a Deal's
 * meetingDate is stored (its UTC digits are the *intended* Europe/Copenhagen
 * wall-clock digits, not a real UTC instant - see calendar-service.ts), so
 * this lines up correctly against that field without any conversion.
 */
function utcWeekStart(date: Date): Date {
  const dow = date.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (dow + 6) % 7;
  return addUtcDays(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())), -daysSinceMonday);
}

function dayKeyOf(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" sorts lexicographically the same as chronologically, so a
 * plain string comparison against the range's own day keys is enough to
 * check membership - no need to materialize every day in between. */
function dayKeyInRange(dKey: string, rangeStart: Date, rangeEnd: Date): boolean {
  const startKey = dayKeyOf(rangeStart.getUTCFullYear(), rangeStart.getUTCMonth(), rangeStart.getUTCDate());
  const endKey = dayKeyOf(rangeEnd.getUTCFullYear(), rangeEnd.getUTCMonth(), rangeEnd.getUTCDate());
  return dKey >= startKey && dKey < endKey;
}

export type CalendarMeeting = {
  id: string;
  dayKey: string;
  /** -1 for an all-day event. */
  hour: number;
  minute: number;
  label: string;
  /** Deal link, or null for a meeting only found in Google Calendar. */
  href: string | null;
  ownerName: string;
  /** Matched User id for whoever booked/organized it - null when the
   * organizer isn't one of our own sellers (e.g. an external organizer), in
   * which case it can't be attributed to anyone for the per-seller stats. */
  ownerUserId: string | null;
  source: "crm" | "google";
  /** 0 for an all-day event - not meaningful in minutes. */
  durationMinutes: number;
  /** True when the event's own title is marked "internt" (see
   * isMarkedInternal) - an internal team thing, not a customer meeting, so
   * it's excluded from the meeting stats even though it still shows on the
   * grid. Always false for a CRM-sourced meeting. */
  isInternal: boolean;
  /** True when the title is a filming/recording job (see isMarkedFilming) -
   * shown on the grid but excluded from the meeting stats like isInternal.
   * Always false for a CRM-sourced meeting. */
  isFilming: boolean;
  /** Other sellers invited to this meeting (excluding the organizer shown as
   * ownerName) - shown as a hover tooltip rather than a separate card, since
   * Google gives every attendee's calendar its own copy of the same event. */
  invitedNames?: string[];
  /** Google only: the invited guests who aren't one of us (the customer) - used to find the deal behind a meeting booked straight in Google Calendar. */
  guestEmails?: string[];
};

/** Internal team things and filming jobs show on the grid but aren't meetings. */
function countsAsMeeting(m: CalendarMeeting): boolean {
  return !m.isInternal && !m.isFilming;
}

/** The meeting figures (week, month, per month, per seller) count only meetings booked in Arpo - Google Calendar
 * events still show on the grid but no longer count. */
function countsInStats(m: CalendarMeeting): boolean {
  return m.source === "crm" && countsAsMeeting(m);
}

function ownerNameOf(account: { user: { name: string; lastName: string | null } }): string {
  return [account.user.name, account.user.lastName].filter(Boolean).join(" ");
}

/** A real instant as Copenhagen wall-clock digits stored as UTC - how a deal's meetingDate is kept (see calendar-service.ts). */
function wallClock(instant: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: CPH_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")));
}

/** Event ids looked up lately - so a page shown again doesn't ask Google once more for each meeting. */
const checkedAt = new Map<string, number>();
const RECHECK_MS = 5 * 60_000;

type SyncDeal = { id: string; meetingDate: Date | null; meetingDurationMinutes: number; googleCalendarEventId: string | null; ownerId: string };
type GoogleAccount = Parameters<typeof listCalendarEvents>[0] & { userId: string };

/**
 * The invitations Arpo sent for coming meetings, checked against Google
 * Calendar: one deleted there (cancelled by its organizer) is taken off the
 * deal - with a note saying so - and one moved there gets its new time.
 * Only when Google says so for certain: a calendar that can't be asked, or
 * an event no calendar knows (e.g. its organizer disconnected Google),
 * leaves the meeting as it is. Returns the deals still booked, as they are now.
 */
async function syncWithGoogle<D extends SyncDeal>(deals: D[], accounts: GoogleAccount[]): Promise<D[]> {
  if (!accounts.length) return deals;
  const soon = Date.now() - 864e5;
  const toCheck = deals.filter((d) => d.googleCalendarEventId && d.meetingDate && d.meetingDate.getTime() >= soon && Date.now() - (checkedAt.get(d.googleCalendarEventId) ?? 0) > RECHECK_MS).slice(0, 40);
  const gone = new Set<string>();
  const moved = new Map<string, { at: Date; minutes: number }>();
  await Promise.all(
    toCheck.map(async (d) => {
      const id = d.googleCalendarEventId!;
      // The owner's calendar first (it's usually theirs), then the others' - the organizer's copy says best whether it still stands.
      const order = [...accounts.filter((a) => a.userId === d.ownerId), ...accounts.filter((a) => a.userId !== d.ownerId)];
      let cancelled = false;
      let failed = false;
      for (const account of order) {
        try {
          const st = await getCalendarEventState(account, id);
          if (st.state === "alive") {
            if (!st.isAllDay) {
              const at = wallClock(new Date(st.startIso));
              const minutes = Math.max(5, Math.round((new Date(st.endIso).getTime() - new Date(st.startIso).getTime()) / 60_000));
              if (Math.abs(at.getTime() - d.meetingDate!.getTime()) > 60_000 || minutes !== d.meetingDurationMinutes) moved.set(d.id, { at, minutes });
            }
            checkedAt.set(id, Date.now());
            return;
          }
          if (st.state === "cancelled") cancelled = true;
        } catch {
          failed = true;
        }
      }
      if (cancelled && !failed) gone.add(d.id);
      if (!failed) checkedAt.set(id, Date.now());
    }),
  );
  for (const d of deals) {
    if (gone.has(d.id)) {
      const when = `${d.meetingDate!.getUTCDate()}/${d.meetingDate!.getUTCMonth() + 1} kl. ${String(d.meetingDate!.getUTCHours()).padStart(2, "0")}:${String(d.meetingDate!.getUTCMinutes()).padStart(2, "0")}`;
      await prisma
        .$transaction([
          prisma.deal.update({ where: { id: d.id }, data: { meetingDate: null, googleCalendarEventId: null } }),
          // Kept in the deal's meeting history as cancelled - the deal itself has no meeting date any more.
          prisma.followUpMeeting.create({ data: { dealId: d.id, at: d.meetingDate!, durationMinutes: d.meetingDurationMinutes, googleEventId: d.googleCalendarEventId, createdById: d.ownerId, cancelledAt: new Date(), cancelledVia: "google", wasFirst: true } }),
          prisma.note.create({ data: { dealId: d.id, authorId: d.ownerId, body: `Mødet ${when} blev slettet i Google Kalender og står nu som aflyst.` } }),
        ])
        .catch((err) => console.error("Kunne ikke fjerne aflyst møde", d.id, err));
    } else if (moved.has(d.id)) {
      const m = moved.get(d.id)!;
      await prisma.deal.update({ where: { id: d.id }, data: { meetingDate: m.at, meetingDurationMinutes: m.minutes } }).catch((err) => console.error("Kunne ikke flytte møde", d.id, err));
    }
  }
  if (gone.size) await releaseCancelledMeetings([...gone]).catch((err) => console.error("Kunne ikke flytte aflyste møder tilbage", err));
  return deals.filter((d) => !gone.has(d.id)).map((d) => (moved.has(d.id) ? { ...d, meetingDate: moved.get(d.id)!.at, meetingDurationMinutes: moved.get(d.id)!.minutes } : d));
}

type SyncFollowUp = { id: string; dealId: string; at: Date; durationMinutes: number; googleEventId: string | null; organizerId: string | null; createdById: string };

/**
 * A customer's later meetings ("Book nyt møde") checked against Google Calendar like the first one: deleted there →
 * cancelled in Arpo ("Aflyst i Google Kalender"), moved there → the new time. Only when Google says so for certain.
 * Returns the ones still standing, as they are now.
 */
async function syncFollowUpsWithGoogle<F extends SyncFollowUp>(rows: F[], accounts: GoogleAccount[]): Promise<F[]> {
  if (!accounts.length) return rows;
  const soon = Date.now() - 864e5;
  const toCheck = rows.filter((f) => f.googleEventId && f.at.getTime() >= soon && Date.now() - (checkedAt.get(f.googleEventId) ?? 0) > RECHECK_MS).slice(0, 40);
  const gone = new Set<string>();
  const moved = new Map<string, { at: Date; minutes: number }>();
  await Promise.all(
    toCheck.map(async (f) => {
      const id = f.googleEventId!;
      const order = [...accounts.filter((a) => a.userId === f.organizerId), ...accounts.filter((a) => a.userId !== f.organizerId)];
      let cancelled = false;
      let failed = false;
      for (const account of order) {
        try {
          const st = await getCalendarEventState(account, id);
          if (st.state === "alive") {
            if (!st.isAllDay) {
              const at = wallClock(new Date(st.startIso));
              const minutes = Math.max(5, Math.round((new Date(st.endIso).getTime() - new Date(st.startIso).getTime()) / 60_000));
              if (Math.abs(at.getTime() - f.at.getTime()) > 60_000 || minutes !== f.durationMinutes) moved.set(f.id, { at, minutes });
            }
            checkedAt.set(id, Date.now());
            return;
          }
          if (st.state === "cancelled") cancelled = true;
        } catch {
          failed = true;
        }
      }
      if (cancelled && !failed) gone.add(f.id);
      if (!failed) checkedAt.set(id, Date.now());
    })
  );
  for (const f of rows) {
    if (gone.has(f.id)) {
      const when = `${f.at.getUTCDate()}/${f.at.getUTCMonth() + 1} kl. ${String(f.at.getUTCHours()).padStart(2, "0")}:${String(f.at.getUTCMinutes()).padStart(2, "0")}`;
      await prisma
        .$transaction([
          prisma.followUpMeeting.update({ where: { id: f.id }, data: { cancelledAt: new Date(), cancelledVia: "google" } }),
          prisma.note.create({ data: { dealId: f.dealId, authorId: f.organizerId ?? f.createdById, body: `Mødet ${when} blev slettet i Google Kalender og står nu som aflyst.` } }),
        ])
        .catch((err) => console.error("Kunne ikke aflyse møde", f.id, err));
    } else if (moved.has(f.id)) {
      const m = moved.get(f.id)!;
      await prisma.followUpMeeting.update({ where: { id: f.id }, data: { at: m.at, durationMinutes: m.minutes } }).catch((err) => console.error("Kunne ikke flytte møde", f.id, err));
    }
  }
  return rows.filter((f) => !gone.has(f.id)).map((f) => (moved.has(f.id) ? { ...f, at: moved.get(f.id)!.at, durationMinutes: moved.get(f.id)!.minutes } : f));
}

/** One deal's meetings checked against Google Calendar now (for the deal page) - the first one and the later ones. */
export async function syncDealMeetings(dealId: string): Promise<void> {
  const accounts = await prisma.emailAccount.findMany({ where: { provider: "GOOGLE" } });
  if (!accounts.length) return;
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, select: { id: true, meetingDate: true, meetingDurationMinutes: true, googleCalendarEventId: true, ownerId: true } });
  if (deal?.meetingDate) await syncWithGoogle([deal], accounts);
  const rows = await prisma.followUpMeeting.findMany({ where: { dealId, cancelledAt: null, at: { gte: new Date(Date.now() - 864e5) } } });
  await syncFollowUpsWithGoogle(rows, accounts);
}

/**
 * All CRM-booked meetings in [rangeStart, rangeEnd) plus any Google Calendar
 * events in that same window not already represented by a CRM deal (matched
 * via googleCalendarEventId, so a meeting synced out to Google via "Send
 * kalenderinvitation" doesn't show twice) - the single source both the week
 * grid and the week/month stats read from, so a meeting is counted exactly
 * the same way everywhere it's counted at all.
 */
async function fetchMergedMeetings(rangeStart: Date, rangeEnd: Date): Promise<CalendarMeeting[]> {
  const accounts = await prisma.emailAccount.findMany({
    where: { provider: "GOOGLE" },
    include: { user: { select: { name: true, lastName: true } } },
  });
  const found = await prisma.deal.findMany({
    where: { meetingDate: { gte: rangeStart, lt: rangeEnd } },
    select: {
      id: true,
      companyName: true,
      displayName: true,
      meetingDate: true,
      meetingDurationMinutes: true,
      googleCalendarEventId: true,
      ownerId: true,
      owner: { select: { name: true, lastName: true } },
    },
    orderBy: { meetingDate: "asc" },
  });
  // Deleted or moved in Google Calendar: so here too. A moved meeting may now be outside the range.
  const deals = (await syncWithGoogle(found, accounts)).filter((d) => d.meetingDate && d.meetingDate >= rangeStart && d.meetingDate < rangeEnd);

  const crmMeetings: CalendarMeeting[] = deals.map((d) => ({
    id: `deal-${d.id}`,
    dayKey: dayKeyOf(d.meetingDate!.getUTCFullYear(), d.meetingDate!.getUTCMonth(), d.meetingDate!.getUTCDate()),
    hour: d.meetingDate!.getUTCHours(),
    minute: d.meetingDate!.getUTCMinutes(),
    label: dealName(d),
    href: `/arpo/deals/${d.id}`,
    ownerName: [d.owner.name, d.owner.lastName].filter(Boolean).join(" "),
    ownerUserId: d.ownerId,
    durationMinutes: d.meetingDurationMinutes,
    isInternal: false,
    isFilming: false,
    source: "crm",
  }));

  // A customer's later meetings (booked with "Book nyt møde"): on the grid and counted like any meeting.
  const followUps = (
    await syncFollowUpsWithGoogle(
      await prisma.followUpMeeting.findMany({
        where: { at: { gte: rangeStart, lt: rangeEnd }, cancelledAt: null },
        select: { id: true, dealId: true, at: true, durationMinutes: true, googleEventId: true, organizerId: true, createdById: true, deal: { select: { id: true, companyName: true, displayName: true, ownerId: true, owner: { select: { name: true, lastName: true } } } } },
      }),
      accounts
    )
  ).filter((f) => f.at >= rangeStart && f.at < rangeEnd);
  crmMeetings.push(
    ...followUps.map((f) => ({
      id: `followup-${f.id}`,
      dayKey: dayKeyOf(f.at.getUTCFullYear(), f.at.getUTCMonth(), f.at.getUTCDate()),
      hour: f.at.getUTCHours(),
      minute: f.at.getUTCMinutes(),
      label: dealName(f.deal),
      href: `/arpo/deals/${f.deal.id}`,
      ownerName: [f.deal.owner.name, f.deal.owner.lastName].filter(Boolean).join(" "),
      ownerUserId: f.deal.ownerId,
      durationMinutes: f.durationMinutes,
      isInternal: false,
      isFilming: false,
      source: "crm" as const,
    }))
  );

  const knownGoogleEventIds = new Set([...deals.map((d) => d.googleCalendarEventId), ...followUps.map((f) => f.googleEventId)].filter((id): id is string => Boolean(id)));

  // Resolve organizer/attendee emails back to a seller's display name -
  // needed because Google gives every attendee's own calendar an identical
  // copy of the same event (same id, same organizer/attendees), which is
  // exactly what lets it be collapsed to one card instead of one per invitee.
  const allUsers = await prisma.user.findMany({ select: { id: true, email: true, name: true, lastName: true } });
  const userByEmail = new Map(
    allUsers.map((u) => [u.email.toLowerCase(), { id: u.id, name: [u.name, u.lastName].filter(Boolean).join(" ") }])
  );

  // Padded by a day on each side so no real event can be clipped by a DST
  // offset near the range boundary - events outside the real range are
  // filtered back out below via dayKeyInRange.
  const timeMinIso = addUtcDays(rangeStart, -1).toISOString();
  const timeMaxIso = addUtcDays(rangeEnd, 1).toISOString();

  const seenGoogleEventIds = new Set<string>();
  const googleMeetings: CalendarMeeting[] = [];
  for (const account of accounts) {
    try {
      const events = await listCalendarEvents(account, { timeMinIso, timeMaxIso });
      const fallbackOwnerName = [account.user.name, account.user.lastName].filter(Boolean).join(" ");

      for (const event of events) {
        if (knownGoogleEventIds.has(event.id) || seenGoogleEventIds.has(event.id)) continue;
        if (isOutOfOffice(event)) continue;
        seenGoogleEventIds.add(event.id);

        const start = new Date(event.startIso);
        if (Number.isNaN(start.getTime())) continue;

        const organizer = event.organizerEmail ? userByEmail.get(event.organizerEmail.toLowerCase()) : undefined;
        const invitedNames = event.attendeeEmails
          .map((email) => userByEmail.get(email.toLowerCase())?.name)
          .filter((name): name is string => Boolean(name) && name !== (organizer?.name ?? fallbackOwnerName));

        const durationMinutes = event.isAllDay
          ? 0
          : Math.max(0, Math.round((new Date(event.endIso).getTime() - start.getTime()) / 60_000));

        const isInternal = isMarkedInternal(event.summary);
        const isFilming = !isInternal && isMarkedFilming(event.summary);

        const base = {
          id: `google-${event.id}`,
          label: event.summary,
          href: null,
          ownerName: organizer?.name ?? fallbackOwnerName,
          ownerUserId: organizer?.id ?? null,
          durationMinutes,
          isInternal,
          isFilming,
          source: "google" as const,
          ...(invitedNames.length > 0 ? { invitedNames: [...new Set(invitedNames)] } : {}),
          guestEmails: [...new Set(event.attendeeEmails.map((e) => e.toLowerCase()).filter((e) => !userByEmail.has(e)))],
        };

        if (event.isAllDay) {
          // All-day events come back as a bare "YYYY-MM-DD" (no timezone to convert).
          const dKey = event.startIso.slice(0, 10);
          if (!dayKeyInRange(dKey, rangeStart, rangeEnd)) continue;
          googleMeetings.push({ ...base, dayKey: dKey, hour: -1, minute: 0 });
          continue;
        }

        const parts = new Intl.DateTimeFormat("en-CA", {
          timeZone: CPH_TZ,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).formatToParts(start);
        const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
        const dKey = `${get("year")}-${get("month")}-${get("day")}`;
        if (!dayKeyInRange(dKey, rangeStart, rangeEnd)) continue;

        googleMeetings.push({ ...base, dayKey: dKey, hour: Number(get("hour")), minute: Number(get("minute")) });
      }
    } catch (err) {
      console.error(`Kunne ikke hente Google Kalender for ${ownerNameOf(account)}`, err);
    }
  }

  return [...crmMeetings, ...googleMeetings].sort((a, b) => {
    if (a.dayKey !== b.dayKey) return a.dayKey < b.dayKey ? -1 : 1;
    if (a.hour !== b.hour) return a.hour - b.hour;
    return a.minute - b.minute;
  });
}

/**
 * The customer meetings from yesterday through the next `days` days - CRM and
 * Google Calendar, internal things and filming left out - for "Gør mig klar
 * til møde" (Generator → Spørg).
 */
export async function getUpcomingMeetings(days = 14): Promise<CalendarMeeting[]> {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return (await fetchMergedMeetings(addUtcDays(today, -1), addUtcDays(today, days + 1))).filter(countsAsMeeting);
}

export type CalendarWeek = {
  /** Each of the 7 days (Mon-Sun) as { dayKey, date }. */
  days: { dayKey: string; date: Date }[];
  meetings: CalendarMeeting[];
  weekLabel: string;
};

/** `weekOffset` is relative to the current real week (0 = this week). */
export async function getCalendarWeek(weekOffset: number): Promise<CalendarWeek> {
  const now = new Date();
  const weekStart = addUtcDays(utcWeekStart(now), weekOffset * 7);
  const weekEnd = addUtcDays(weekStart, 7);

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addUtcDays(weekStart, i);
    return { dayKey: dayKeyOf(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()), date };
  });

  const meetings = await fetchMergedMeetings(weekStart, weekEnd);
  const weekLabel = `${formatShortDate(days[0].date)} - ${formatShortDate(days[6].date)} ${days[6].date.getUTCFullYear()}`;

  return { days, meetings, weekLabel };
}

function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}

export type MonthBar = { label: string; value: number };

/**
 * Meetings actually booked per month, for the last `monthsBack` months
 * including the current one - booked in Arpo only (Google Calendar events
 * don't count), internal/filming excluded. Fetched as a single
 * merged range covering the whole window rather than one call per month:
 * Google's events.list already covers an arbitrary date span in one request
 * per connected account, so there's no need to repeat that per month.
 */
export async function getMeetingsPerMonth(monthsBack = 6): Promise<MonthBar[]> {
  const now = new Date();
  const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const rangeStart = new Date(Date.UTC(currentMonthStart.getUTCFullYear(), currentMonthStart.getUTCMonth() - (monthsBack - 1), 1));
  const rangeEnd = new Date(Date.UTC(currentMonthStart.getUTCFullYear(), currentMonthStart.getUTCMonth() + 1, 1));

  const meetings = (await fetchMergedMeetings(rangeStart, rangeEnd)).filter(countsInStats);

  const bars: MonthBar[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const m = new Date(Date.UTC(currentMonthStart.getUTCFullYear(), currentMonthStart.getUTCMonth() - i, 1));
    const monthKey = `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("da-DK", { month: "short", timeZone: "UTC" }).format(m);
    bars.push({ label, value: meetings.filter((mt) => mt.dayKey.startsWith(monthKey)).length });
  }
  return bars;
}

export type SellerMeetingStats = {
  userId: string;
  name: string;
  thisWeek: number;
  thisMonth: number;
  hoursThisWeek: number;
  hoursThisMonth: number;
};

/** Standard full-time work week - the reference "timer på arbejde" is measured against. */
const STANDARD_WORK_HOURS_PER_WEEK = 37;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Meeting counts/hours for the current real week/month (independent of
 * which week the calendar grid above is currently showing). Both the weekly
 * and the monthly figures count only meetings booked in Arpo (countsInStats -
 * Google Calendar events show on the grid but don't count) - fetched
 * separately for the week and for the month (a month can't just reuse the
 * week's data, since it covers more than the week).
 */
export async function getMeetingStats(currentWeek?: CalendarWeek): Promise<{
  thisWeekTotal: number;
  thisMonthTotal: number;
  hoursThisWeek: number;
  hoursThisMonth: number;
  workHoursThisWeek: number;
  /** Per-person reference for the current month - 37 timer scaled by how
   * many weeks the month actually spans (~4.3 for a 30-day month), so
   * "timer i møder denne måned" has something to be measured against, the
   * same way the weekly figure is measured against 37. */
  workHoursThisMonthPerPerson: number;
  bySeller: SellerMeetingStats[];
}> {
  const now = new Date();
  const weekStart = utcWeekStart(now);
  const weekEnd = addUtcDays(weekStart, 7);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const daysInMonth = Math.round((monthEnd.getTime() - monthStart.getTime()) / (24 * 60 * 60 * 1000));
  const workHoursThisMonthPerPerson = round1(STANDARD_WORK_HOURS_PER_WEEK * (daysInMonth / 7));

  const [thisWeek, monthMeetings, users] = await Promise.all([
    currentWeek ?? getCalendarWeek(0),
    fetchMergedMeetings(monthStart, monthEnd),
    prisma.user.findMany({ select: { id: true, name: true, lastName: true }, orderBy: { name: "asc" } }),
  ]);

  const externalWeekMeetings = thisWeek.meetings.filter(countsInStats);
  const externalMonthMeetings = monthMeetings.filter(countsInStats);
  const timedWeekMeetings = externalWeekMeetings.filter((m) => m.hour !== -1);
  const timedMonthMeetings = externalMonthMeetings.filter((m) => m.hour !== -1);

  const thisWeekTotal = externalWeekMeetings.length;
  const thisMonthTotal = externalMonthMeetings.length;
  const hoursThisWeek = round1(timedWeekMeetings.reduce((sum, m) => sum + m.durationMinutes, 0) / 60);
  const hoursThisMonth = round1(timedMonthMeetings.reduce((sum, m) => sum + m.durationMinutes, 0) / 60);
  const workHoursThisWeek = users.length * STANDARD_WORK_HOURS_PER_WEEK;

  const bySeller = users
    .map((u) => {
      const weekMeetings = externalWeekMeetings.filter((m) => m.ownerUserId === u.id);
      const weekTimedMeetings = weekMeetings.filter((m) => m.hour !== -1);
      const monthTimedMeetings = timedMonthMeetings.filter((m) => m.ownerUserId === u.id);
      return {
        userId: u.id,
        name: [u.name, u.lastName].filter(Boolean).join(" "),
        thisWeek: weekMeetings.length,
        thisMonth: externalMonthMeetings.filter((m) => m.ownerUserId === u.id).length,
        hoursThisWeek: round1(weekTimedMeetings.reduce((sum, m) => sum + m.durationMinutes, 0) / 60),
        hoursThisMonth: round1(monthTimedMeetings.reduce((sum, m) => sum + m.durationMinutes, 0) / 60),
      };
    })
    .filter((s) => s.thisMonth > 0 || s.thisWeek > 0)
    .sort((a, b) => b.thisMonth - a.thisMonth);

  return { thisWeekTotal, thisMonthTotal, hoursThisWeek, hoursThisMonth, workHoursThisWeek, workHoursThisMonthPerPerson, bySeller };
}

/**
 * "Møder pr. lukket aftale": for the contracts signed the last 12 months, how many meetings it took on average - the
 * first meeting and the follow-ups held before the signing.
 */
export async function getMeetingsPerClose(): Promise<{ average: number; deals: number } | null> {
  const since = new Date(Date.now() - 365 * 86_400_000);
  const signed = await prisma.deal.findMany({
    where: { contractSignedAt: { gte: since } },
    select: { meetingDate: true, contractSignedAt: true, followUpMeetings: { where: { cancelledAt: null }, select: { at: true } } },
  });
  const counts = signed
    .map((d) => (d.meetingDate && d.meetingDate <= d.contractSignedAt! ? 1 : 0) + d.followUpMeetings.filter((f) => f.at <= d.contractSignedAt!).length)
    .filter((n) => n > 0);
  if (!counts.length) return null;
  return { average: Math.round((counts.reduce((a, b) => a + b, 0) / counts.length) * 10) / 10, deals: counts.length };
}
