import { prisma } from "@/lib/db";

const CPH_TZ = "Europe/Copenhagen";

function copenhagenDayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: CPH_TZ }).format(date);
}

export type MeetingsBookedDay = {
  /** "YYYY-MM-DD" in Copenhagen time. */
  dayKey: string;
  label: string;
  isToday: boolean;
  count: number;
  bySeller: { name: string; count: number }[];
  /** Deals sold that day (Deal.soldAt, as goals and the dashboard count them). */
  sales: number;
  salesBySeller: { name: string; count: number }[];
};

/**
 * Sales (Deal.soldAt) and meetings booked through the CRM this week (Monday-Sunday, Copenhagen
 * time), per day - counted from the "bookede møde med ..." activity events
 * (logged by every booking path: Book møde, the ringeliste, the board, the
 * deal form and sending an invite for a lead), by the day the booking was
 * made, not the day of the meeting itself.
 */
export async function getMeetingsBookedThisWeek(now = new Date()): Promise<MeetingsBookedDay[]> {
  const todayKey = copenhagenDayKey(now);
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const today = new Date(Date.UTC(ty, tm - 1, td));
  const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 24 * 60 * 60 * 1000);
  const keys = Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  // A day's margin so Monday is fully covered whatever the UTC offset.
  const since = new Date(monday.getTime() - 24 * 60 * 60 * 1000);

  const [events, sold] = await Promise.all([
    prisma.activityEvent.findMany({
      // Only first meetings - a follow-up meeting (2. møde …) isn't a new booked meeting.
      where: { type: "DEAL_STAGE_MEETING_BOOKED", createdAt: { gte: since } },
      select: { createdAt: true, actor: { select: { name: true } } },
    }),
    prisma.deal.findMany({
      where: { soldAt: { gte: since } },
      select: { soldAt: true, owner: { select: { name: true } } },
    }),
  ]);

  const salesByDay = new Map<string, Map<string, number>>();
  for (const d of sold) {
    const key = copenhagenDayKey(d.soldAt!);
    const sellers = salesByDay.get(key) ?? new Map<string, number>();
    const name = d.owner?.name ?? "Ukendt";
    sellers.set(name, (sellers.get(name) ?? 0) + 1);
    salesByDay.set(key, sellers);
  }
  const list = (m: Map<string, number>) =>
    [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  const byDay = new Map<string, Map<string, number>>();
  for (const e of events) {
    const key = copenhagenDayKey(e.createdAt);
    const sellers = byDay.get(key) ?? new Map<string, number>();
    const name = e.actor?.name ?? "Ukendt";
    sellers.set(name, (sellers.get(name) ?? 0) + 1);
    byDay.set(key, sellers);
  }

  return keys.map((dayKey) => {
    const sellers = byDay.get(dayKey) ?? new Map<string, number>();
    const salesSellers = salesByDay.get(dayKey) ?? new Map<string, number>();
    const [y, m, d] = dayKey.split("-").map(Number);
    const label = new Intl.DateTimeFormat("da-DK", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(y, m - 1, d))
    );
    return {
      dayKey,
      label,
      isToday: dayKey === todayKey,
      count: [...sellers.values()].reduce((s, n) => s + n, 0),
      bySeller: list(sellers),
      sales: [...salesSellers.values()].reduce((s, n) => s + n, 0),
      salesBySeller: list(salesSellers),
    };
  });
}
