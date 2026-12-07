import "server-only";
import { prisma } from "@/lib/db";
import { CHANNELS, type Channel } from "./arrivals";
import { isLeadStatus, type LeadView } from "./leads";

/*
 * Mini-CRM - reading the leads of sites, with their notes. Who may ask is
 * checked by the caller (the Website-builder's guardSiteAdmin, /kunde's
 * login and "entries" on the site's deal) - this only reads.
 */

const SELECT = {
  id: true, siteId: true, name: true, email: true, phone: true, company: true, interest: true, message: true, page: true, status: true, statusAt: true,
  channel: true, referrer: true, utmSource: true, utmMedium: true, utmCampaign: true, utmTerm: true, adClick: true, landing: true, createdAt: true,
  notes: { orderBy: { createdAt: "asc" as const }, take: 200, select: { id: true, kind: true, text: true, byName: true, byTeam: true, createdAt: true } },
} as const;

/** The leads of the sites given, newest first. */
export async function leadsOfSites(siteIds: string[], take = 300): Promise<LeadView[]> {
  if (!siteIds.length) return [];
  const rows = await prisma.siteLead.findMany({ where: { siteId: { in: siteIds } }, orderBy: { createdAt: "desc" }, take, select: SELECT });
  return rows.map((l) => ({
    id: l.id,
    siteId: l.siteId,
    name: l.name,
    email: l.email,
    phone: l.phone,
    company: l.company,
    interest: l.interest,
    message: l.message,
    page: l.page,
    status: isLeadStatus(l.status) ? l.status : "NEW",
    statusAt: l.statusAt?.toISOString() ?? null,
    source: {
      channel: (CHANNELS as readonly string[]).includes(l.channel ?? "") ? (l.channel as Channel) : null,
      referrer: l.referrer,
      utmSource: l.utmSource,
      utmMedium: l.utmMedium,
      utmCampaign: l.utmCampaign,
      utmTerm: l.utmTerm,
      adClick: l.adClick,
      landing: l.landing,
    },
    notes: l.notes.map((n) => ({ id: n.id, kind: n.kind === "status" ? "status" : "note", text: n.text, byName: n.byName, byTeam: n.byTeam, at: n.createdAt.toISOString() })),
    at: l.createdAt.toISOString(),
  }));
}

/** How many leads are still "Ny" per site. */
export async function newLeadCounts(siteIds: string[]): Promise<Map<string, number>> {
  if (!siteIds.length) return new Map();
  const rows = await prisma.siteLead.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, status: "NEW" }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.siteId, r._count._all]));
}

/** Changes a lead's status and/or adds a note - the caller has checked who may. */
export async function changeLead(leadId: string, change: { status?: string; note?: string }, by: { name: string | null; team: boolean; userId?: string | null; accountId?: string | null }) {
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { status: true } });
  if (!lead) return false;
  const who = { byName: by.name, byTeam: by.team, userId: by.userId ?? null, accountId: by.accountId ?? null };
  const ops = [];
  if (change.status && isLeadStatus(change.status) && change.status !== lead.status) {
    ops.push(prisma.siteLead.update({ where: { id: leadId }, data: { status: change.status, statusAt: new Date() } }));
    ops.push(prisma.siteLeadNote.create({ data: { leadId, kind: "status", text: change.status, ...who } }));
  }
  if (change.note) ops.push(prisma.siteLeadNote.create({ data: { leadId, kind: "note", text: change.note, ...who } }));
  if (ops.length) await prisma.$transaction(ops);
  return true;
}
