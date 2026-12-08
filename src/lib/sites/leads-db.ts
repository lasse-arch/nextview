import "server-only";
import { leadTextNeedsSeal, openLeadText, sealLeadText } from "./lead-crypt";
import { prisma } from "@/lib/db";
import { CHANNELS, type Channel } from "./arrivals";
import { isLeadRole, isLeadStatus, type LeadView } from "./leads";
import { sendFamilyMail, visitWords, type MailResult } from "./family-mail";
import { familyTourVisits } from "./tour-link";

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
  const tours = await familyTourVisits(rows.flatMap((l) => l.notes.map((n) => ({ leadId: l.id, kind: n.kind, text: n.text, createdAt: n.createdAt }))));
  return rows.map((l) => ({
    id: l.id,
    siteId: l.siteId,
    name: l.name,
    email: l.email,
    phone: l.phone,
    company: l.company,
    interest: l.interest,
    message: openLeadText(l.message),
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
    notes: l.notes.map((n) => ({ id: n.id, kind: n.kind === "status" || n.kind === "mail" || n.kind === "tour" ? n.kind : "note", text: n.text, byName: n.byName, byTeam: n.byTeam, at: n.createdAt.toISOString() })),
    at: l.createdAt.toISOString(),
    tour: tours.get(l.id) ?? null,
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

/** "YYYY-MM-DDTHH:MM" in Danish time -> the moment (summer and winter time alike), or null. */
export function danishTime(local: unknown): Date | null {
  if (typeof local !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const guess = new Date(`${local}:00Z`);
  if (Number.isNaN(guess.getTime())) return null;
  // The offset Copenhagen has at that moment, found by reading the guess back in its time.
  const there = new Date(guess.toLocaleString("en-US", { timeZone: "Europe/Copenhagen" }));
  const here = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (there.getTime() - here.getTime()));
}

/**
 * Ønsk et besøg: the school picks a time and who receives them - the lead becomes "Besøg aftalt", and the family
 * gets the confirmation (if the mails are on). The caller has checked who may. A new time sends the reminder and
 * the thank-you again for the new day.
 */
export async function confirmVisit(leadId: string, at: Date, host: string, by: { name: string | null; team: boolean; userId?: string | null; accountId?: string | null }): Promise<MailResult> {
  const who = { byName: by.name, byTeam: by.team, userId: by.userId ?? null, accountId: by.accountId ?? null };
  const { dato, tid } = visitWords(at);
  await prisma.$transaction([
    prisma.siteLead.update({ where: { id: leadId }, data: { visitAt: at, visitHost: host || null, status: "VISIT", statusAt: new Date(), reminderSentAt: null, thanksSentAt: null } }),
    prisma.siteLeadNote.create({ data: { leadId, kind: "status", text: "VISIT", ...who } }),
    prisma.siteLeadNote.create({ data: { leadId, kind: "note", text: `Besøg aftalt ${dato} kl. ${tid}${host ? ` med ${host}` : ""}.`, ...who } }),
  ]);
  return sendFamilyMail(leadId, "bekraeft");
}

/** Seals the messages that are still plain text (from before encryption, or with the weaker key) - a batch per run. */
export async function sealOldLeadTexts(batch = 500): Promise<number> {
  const rows = await prisma.siteLead.findMany({ where: { message: { not: null }, NOT: { message: { startsWith: process.env.TOKEN_ENCRYPTION_KEY ? "lk1:" : "lk0:" } } }, select: { id: true, message: true }, take: batch });
  let n = 0;
  for (const r of rows) {
    if (!leadTextNeedsSeal(r.message)) continue;
    const plain = openLeadText(r.message);
    if (plain?.startsWith("(Beskeden kan ikke læses")) continue;
    await prisma.siteLead.update({ where: { id: r.id }, data: { message: sealLeadText(plain) } });
    n++;
  }
  return n;
}
