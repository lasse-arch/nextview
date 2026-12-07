import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { arpoOrigin } from "./publish";

/*
 * The family's own link to the school's virtual tour (in the thank-you mail, {link}): it goes through us first, so
 * the school sees under the family's message that they opened the tour, when, and what they looked at (which rooms
 * and how long - the tour engine's own measurement, under a visit id the link gives the tour). Only for families who wrote to
 * the school themselves; the mail says so (TOUR_LINK_NOTICE in family-mail-text.ts). The link carries the lead's
 * id with a signature - nothing else - so it can't be guessed or turned into another family's link.
 */


const signOf = (leadId: string) => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`tour-link:${leadId}`).digest("base64url").slice(0, 22);
};

/** The family's own address for the tour. */
export const tourLinkFor = (leadId: string) => `${arpoOrigin()}/api/rundvisning/${leadId}.${signOf(leadId)}`;

/** The lead a tour link is for, or null when it isn't one of ours. */
export function leadOfTourLink(token: string): string | null {
  const m = /^([a-z0-9]{20,32})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const want = Buffer.from(signOf(m[1]));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? m[1] : null;
}

/** A visit id for one family's tour visit: what the tour engine measures under it (TourEvent.session) is theirs. */
export const FAMILY_VISIT = /^f[a-z0-9]{17}$/;
const newVisitId = () => `f${[...randomBytes(17)].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("")}`;

/**
 * The family opened the tour: a line under their message with a visit id (a new one at most every 12 hours, so a
 * reload or a mail program checking the link doesn't fill it up), and the tour's address with that id (?besoeg=),
 * so the engine measures the visit under it - which rooms and how long (familyTourVisits). Returns null when the
 * school has no tour.
 */
export async function openTourLink(leadId: string): Promise<string | null> {
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { id: true, site: { select: { visitSettings: true } } } });
  const url = (lead?.site.visitSettings as { tourUrl?: unknown } | null)?.tourUrl;
  if (!lead || typeof url !== "string" || !/^https:\/\/[^\s]+$/.test(url)) return null;
  const recent = await prisma.siteLeadNote.findFirst({ where: { leadId, kind: "tour", createdAt: { gt: new Date(Date.now() - 12 * 3_600_000) } }, orderBy: { createdAt: "desc" }, select: { text: true } });
  const visit = recent && FAMILY_VISIT.test(recent.text) ? recent.text : newVisitId();
  if (!recent) await prisma.siteLeadNote.create({ data: { leadId, kind: "tour", text: visit, byName: null, byTeam: false } });
  const to = new URL(url);
  to.searchParams.set("besoeg", visit);
  return to.toString();
}

export type FamilyTourVisit = { at: string; seconds: number; rooms: { name: string; seconds: number }[]; actions: number };

/**
 * What each family saw in the tour, from the engine's own measurement under their visit ids: the rooms by time spent
 * (most first), the whole time, and how many times they pressed a contact or booking button. Only for the leads given -
 * the caller has checked who may see them.
 */
export async function familyTourVisits(notes: { leadId: string; kind: string; text: string; createdAt: Date }[]): Promise<Map<string, FamilyTourVisit>> {
  const byVisit = new Map<string, string>();
  for (const n of notes) if (n.kind === "tour" && FAMILY_VISIT.test(n.text)) byVisit.set(n.text, n.leadId);
  const out = new Map<string, FamilyTourVisit>();
  if (!byVisit.size) return out;
  const events = await prisma.tourEvent.findMany({
    where: { session: { in: [...byVisit.keys()] }, name: { in: ["room_time", "contact_click", "cta_click", "contact_form", "live_book"] } },
    select: { session: true, name: true, label: true, value: true, createdAt: true },
    take: 5000,
  });
  const rooms = new Map<string, Map<string, number>>();
  for (const e of events) {
    const lead = byVisit.get(e.session)!;
    const v = out.get(lead) ?? { at: e.createdAt.toISOString(), seconds: 0, rooms: [], actions: 0 };
    if (e.createdAt.toISOString() > v.at) v.at = e.createdAt.toISOString();
    if (e.name === "room_time" && e.label && e.value) {
      v.seconds += e.value;
      const r = rooms.get(lead) ?? new Map<string, number>();
      r.set(e.label, (r.get(e.label) ?? 0) + e.value);
      rooms.set(lead, r);
    } else if (e.name !== "room_time") v.actions++;
    out.set(lead, v);
  }
  for (const [lead, r] of rooms) out.get(lead)!.rooms = [...r].map(([name, seconds]) => ({ name, seconds })).sort((a, b) => b.seconds - a.seconds).slice(0, 12);
  return out;
}
