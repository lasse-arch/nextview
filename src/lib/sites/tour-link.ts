import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { arpoOrigin } from "./publish";

/*
 * The family's own link to the school's virtual tour (in the thank-you mail, {link}): it goes through us first, so
 * the school sees under the family's message that they opened the tour, and when. Only for families who wrote to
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

/**
 * The family opened the tour: a line under their message (at most once in 12 hours, so a reload or a mail program
 * checking the link doesn't fill it up). Returns where the tour is, or null.
 */
export async function openTourLink(leadId: string): Promise<string | null> {
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { id: true, site: { select: { visitSettings: true } } } });
  const url = (lead?.site.visitSettings as { tourUrl?: unknown } | null)?.tourUrl;
  if (!lead || typeof url !== "string" || !/^https:\/\/[^\s]+$/.test(url)) return null;
  const recent = await prisma.siteLeadNote.count({ where: { leadId, kind: "tour", createdAt: { gt: new Date(Date.now() - 12 * 3_600_000) } } });
  if (!recent) await prisma.siteLeadNote.create({ data: { leadId, kind: "tour", text: "tour", byName: null, byTeam: false } });
  return url;
}
