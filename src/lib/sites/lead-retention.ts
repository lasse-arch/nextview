import "server-only";
import { prisma } from "@/lib/db";

/*
 * Slettefrist for a site's form messages (SiteLead): off for every site until an admin chooses a period in the
 * Website-builder (Henvendelser) - that choice is the yes to delete, and who made it and when are kept on the site.
 * Then, daily (cron/contest-cleanup), a message whose last change is older than the period goes, with its notes:
 * the last change is when it came in, its status was last changed, or a note was last written (a follow-up or visit date inside the period counts too) - so a message
 * someone is still working on is never deleted. A lead it became in Arpo (Deal) is not touched.
 */

export const LEAD_KEEP_CHOICES = [6, 12, 24, 36] as const;
export const isLeadKeep = (n: unknown): n is (typeof LEAD_KEEP_CHOICES)[number] => LEAD_KEEP_CHOICES.includes(n as never);

export async function deleteExpiredSiteLeads(now = new Date()): Promise<number> {
  const sites = await prisma.site.findMany({ where: { leadKeepMonths: { not: null } }, select: { id: true, leadKeepMonths: true } });
  let deleted = 0;
  for (const s of sites) {
    if (!isLeadKeep(s.leadKeepMonths)) continue;
    const before = new Date(now);
    before.setMonth(before.getMonth() - s.leadKeepMonths);
    const r = await prisma.siteLead.deleteMany({
      where: {
        siteId: s.id,
        createdAt: { lt: before },
        AND: [
          { OR: [{ statusAt: null }, { statusAt: { lt: before } }] },
          // A follow-up or a visit that is booked (or was, within the period) keeps it too.
          { OR: [{ followUpAt: null }, { followUpAt: { lt: before } }] },
          { OR: [{ visitAt: null }, { visitAt: { lt: before } }] },
        ],
        notes: { none: { createdAt: { gte: before } } },
      },
    });
    deleted += r.count;
  }
  return deleted;
}
