import "server-only";
import { prisma } from "@/lib/db";
import { CHANNELS, type Channel } from "./arrivals";
import { isLeadRole, isLeadStatus, type LeadView } from "./leads";

/*
 * Mini-CRM - reading the leads of sites, with their notes. Who may ask is
 * checked by the caller (the Website-builder's guardSiteAdmin, /kunde's
 * login and "entries" on the site's deal) - this only reads.
 */

const SELECT = {
  id: true, siteId: true, name: true, email: true, phone: true, company: true, interest: true, message: true, page: true, status: true, statusAt: true,
  kind: true, line: true, schoolYear: true, role: true, followUpAt: true, visitAt: true, visitHost: true, visitWishes: true,
  channel: true, referrer: true, utmSource: true, utmMedium: true, utmCampaign: true, utmTerm: true, adClick: true, landing: true, createdAt: true,
  notes: { orderBy: { createdAt: "asc" as const }, take: 200, select: { id: true, kind: true, text: true, byName: true, byTeam: true, createdAt: true } },
} as const;

const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, max) : []);
const wishesOf = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? { days: strings((v as { days?: unknown }).days, 10), times: strings((v as { times?: unknown }).times, 5) } : null);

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
    kind: l.kind,
    line: l.line,
    schoolYear: l.schoolYear,
    role: isLeadRole(l.role) ? l.role : null,
    followUpAt: l.followUpAt?.toISOString() ?? null,
    visitAt: l.visitAt?.toISOString() ?? null,
    visitHost: l.visitHost,
    visitWishes: wishesOf(l.visitWishes),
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

export type LeadChange = {
  status?: string;
  note?: string;
  /** Efterskole-CRM: the line, school year, who is writing, and when to follow up ("YYYY-MM-DD", or "" to clear). */
  line?: string;
  schoolYear?: string;
  role?: string;
  followUp?: string;
};

/** Checks a change from the browser: every part cut to size or refused. Null = nothing usable. */
export function cleanChange(c: unknown): LeadChange | null {
  if (!c || typeof c !== "object") return null;
  const x = c as Record<string, unknown>;
  const out: LeadChange = {};
  if (x.status !== undefined) {
    if (!isLeadStatus(x.status)) return null;
    out.status = x.status;
  }
  const str = (k: "line" | "schoolYear", max: number) => {
    if (typeof x[k] === "string") out[k] = (x[k] as string).trim().slice(0, max);
  };
  str("line", 80);
  str("schoolYear", 20);
  if (x.role !== undefined) {
    if (x.role !== "" && !isLeadRole(x.role)) return null;
    out.role = x.role as string;
  }
  if (x.followUp !== undefined) {
    if (x.followUp !== "" && !(typeof x.followUp === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.followUp) && !Number.isNaN(Date.parse(x.followUp)))) return null;
    out.followUp = x.followUp as string;
  }
  if (typeof x.note === "string" && x.note.trim()) out.note = x.note.trim().slice(0, 2000);
  return Object.keys(out).length ? out : null;
}

/** Changes a lead (status, fields, a note) - the caller has checked who may. */
export async function changeLead(leadId: string, change: LeadChange, by: { name: string | null; team: boolean; userId?: string | null; accountId?: string | null }) {
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { status: true } });
  if (!lead) return false;
  const who = { byName: by.name, byTeam: by.team, userId: by.userId ?? null, accountId: by.accountId ?? null };
  const data: Record<string, unknown> = {};
  if (change.line !== undefined) data.line = change.line || null;
  if (change.schoolYear !== undefined) data.schoolYear = change.schoolYear || null;
  if (change.role !== undefined) data.role = change.role || null;
  // Noon Danish time on the day, so the day is the same wherever it's read.
  if (change.followUp !== undefined) data.followUpAt = change.followUp ? new Date(`${change.followUp}T12:00:00+01:00`) : null;
  const ops = [];
  if (change.status && isLeadStatus(change.status) && change.status !== lead.status) {
    Object.assign(data, { status: change.status, statusAt: new Date() });
    ops.push(prisma.siteLeadNote.create({ data: { leadId, kind: "status", text: change.status, ...who } }));
  }
  if (Object.keys(data).length) ops.unshift(prisma.siteLead.update({ where: { id: leadId }, data }));
  if (change.note) ops.push(prisma.siteLeadNote.create({ data: { leadId, kind: "note", text: change.note, ...who } }));
  if (ops.length) await prisma.$transaction(ops);
  return true;
}
