import { prisma } from "@/lib/db";

/*
 * A deal on "Møde booket" whose meeting was cancelled (in Arpo or deleted in Google Calendar) has no meeting any more -
 * it goes back to "Kontaktet", so the board's "Møde booket" only holds meetings that stand. Only deals with no meeting
 * date, a cancelled first meeting in their history and no coming follow-up are moved; anything else is left as it is.
 */
export async function releaseCancelledMeetings(dealIds?: string[]): Promise<number> {
  const where = {
    stage: "MEETING_BOOKED" as const,
    meetingDate: null,
    ...(dealIds ? { id: { in: dealIds } } : {}),
    followUpMeetings: { some: { wasFirst: true, cancelledAt: { not: null } }, none: { cancelledAt: null } },
  };
  const deals = await prisma.deal.findMany({ where, select: { id: true, ownerId: true } });
  if (!deals.length) return 0;
  await prisma.$transaction([
    prisma.deal.updateMany({ where: { ...where, id: { in: deals.map((d) => d.id) } }, data: { stage: "CONTACTED" } }),
    ...deals.map((d) => prisma.note.create({ data: { dealId: d.id, authorId: d.ownerId, kind: "MANUAL", body: "Mødet er aflyst - dealen er flyttet fra Møde booket tilbage til Kontaktet." } })),
  ]);
  return deals.length;
}
