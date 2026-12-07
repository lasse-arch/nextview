import { prisma } from "@/lib/db";

/**
 * Records one entry for the dashboard's "Seneste aktivitet" newsboard.
 * `message` should be the full, already-rendered Danish sentence (e.g.
 * "Gustav sendte en kontrakt til Grøn Have A/S") - kept as plain text rather
 * than reconstructed from actor/deal at render time, so the feed still reads
 * correctly after a deal or user is later renamed or removed.
 *
 * Best-effort: a logging failure must never break the actual action it's
 * describing (same pattern as the Google Drive archiving calls elsewhere),
 * so errors are swallowed here rather than thrown.
 */
export async function logActivity(params: {
  type: string;
  message: string;
  actorId?: string | null;
  dealId?: string | null;
}): Promise<void> {
  try {
    await prisma.activityEvent.create({
      data: {
        type: params.type,
        message: params.message,
        actorId: params.actorId ?? null,
        dealId: params.dealId ?? null,
      },
    });
  } catch (err) {
    console.error("Kunne ikke logge aktivitet", err);
  }
}

export type ActivityFeedItem = {
  id: string;
  type: string;
  message: string;
  actorName: string | null;
  actorAvatarUrl: string | null;
  dealId: string | null;
  createdAt: Date;
  /** For a booked meeting: when the meeting is (wall-clock-as-UTC like Deal.meetingDate), looked up now so a moved meeting shows its new time. */
  meetingAt: Date | null;
};

export async function getRecentActivity(limit = 25): Promise<ActivityFeedItem[]> {
  const events = await prisma.activityEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { actor: { select: { name: true, lastName: true, avatarUrl: true } } },
  });

  // When each booked meeting is: the deal's first meeting, or the follow-up meeting made with that event (the one
  // created closest to it). A cancelled meeting shows no time.
  const firstIds = [...new Set(events.filter((e) => e.type === "DEAL_STAGE_MEETING_BOOKED" && e.dealId).map((e) => e.dealId!))];
  const followIds = [...new Set(events.filter((e) => e.type === "DEAL_FOLLOW_UP_MEETING_BOOKED" && e.dealId).map((e) => e.dealId!))];
  const [deals, follows] = await Promise.all([
    firstIds.length ? prisma.deal.findMany({ where: { id: { in: firstIds } }, select: { id: true, meetingDate: true } }) : [],
    followIds.length ? prisma.followUpMeeting.findMany({ where: { dealId: { in: followIds }, wasFirst: false }, select: { dealId: true, at: true, createdAt: true, cancelledAt: true } }) : [],
  ]);
  const firstAt = new Map(deals.map((d) => [d.id, d.meetingDate]));
  const meetingAt = (e: (typeof events)[number]): Date | null => {
    if (!e.dealId) return null;
    if (e.type === "DEAL_STAGE_MEETING_BOOKED") return firstAt.get(e.dealId) ?? null;
    if (e.type !== "DEAL_FOLLOW_UP_MEETING_BOOKED") return null;
    const near = follows
      .filter((f) => f.dealId === e.dealId && Math.abs(f.createdAt.getTime() - e.createdAt.getTime()) < 60_000)
      .sort((a, b) => Math.abs(a.createdAt.getTime() - e.createdAt.getTime()) - Math.abs(b.createdAt.getTime() - e.createdAt.getTime()))[0];
    return near && !near.cancelledAt ? near.at : null;
  };

  return events.map((e) => ({
    id: e.id,
    type: e.type,
    message: e.message,
    actorName: e.actor ? [e.actor.name, e.actor.lastName].filter(Boolean).join(" ") : null,
    actorAvatarUrl: e.actor?.avatarUrl ?? null,
    dealId: e.dealId,
    createdAt: e.createdAt,
    meetingAt: meetingAt(e),
  }));
}

export type UserLastActive = {
  id: string;
  name: string;
  avatarUrl: string | null;
  lastActiveAt: Date | null;
};

export async function getUserLastActive(): Promise<UserLastActive[]> {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, lastName: true, avatarUrl: true, lastActiveAt: true },
    orderBy: { name: "asc" },
  });

  return users
    .map((u) => ({
      id: u.id,
      name: [u.name, u.lastName].filter(Boolean).join(" "),
      avatarUrl: u.avatarUrl,
      lastActiveAt: u.lastActiveAt,
    }))
    .sort((a, b) => (b.lastActiveAt?.getTime() ?? 0) - (a.lastActiveAt?.getTime() ?? 0));
}
