import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/auth";
import { can } from "@/lib/customer-roles";
import { noteOf, roundOf, type DesignNote, type DesignRound } from "./design";

/*
 * Who may see a site's design rounds, by the key in the address /udkast/<key>:
 *  - the secret link (Site.designToken, 36 hex characters): anyone with it may
 *    look and write notes - never approve;
 *  - "kunde-<siteId>": the customer's own login (getCurrentCustomer), only for
 *    a site on one of their own deals and a role that may write corrections -
 *    and approving only for the role that may approve.
 * Anything else, a switched-off link or another customer's site: nothing.
 */

export type DesignAccess = { site: { id: string; slug: string; name: string; dealId: string | null }; via: "link" | "login"; canApprove: boolean; who: string | null; accountId: string | null };

const TOKEN = /^[0-9a-f]{36}$/;
const LOGIN = /^kunde-([a-z0-9]{20,40})$/;
const SITE = { id: true, slug: true, name: true, dealId: true } as const;

export const newDesignToken = () => randomBytes(18).toString("hex");

export async function guardDesign(key: unknown): Promise<DesignAccess | null> {
  if (typeof key !== "string") return null;
  if (TOKEN.test(key)) {
    const site = await prisma.site.findUnique({ where: { designToken: key }, select: SITE });
    return site ? { site, via: "link", canApprove: false, who: null, accountId: null } : null;
  }
  const login = LOGIN.exec(key);
  if (!login) return null;
  const customer = await getCurrentCustomer();
  if (!customer) return null;
  const site = await prisma.site.findUnique({ where: { id: login[1] }, select: SITE });
  if (!site?.dealId || !(can(customer, site.dealId, "review") || can(customer, site.dealId, "approve"))) return null;
  return { site, via: "login", canApprove: can(customer, site.dealId, "approve"), who: customer.name ?? customer.email, accountId: customer.id };
}

const ROUND_SELECT = { id: true, number: true, kind: true, message: true, brief: true, content: true, directions: true, createdAt: true, sentByName: true, deadline: true, answer: true, chosen: true, answeredAt: true, answeredByName: true } as const;

/** A site's rounds (oldest first) and the notes on them (newest first). */
export async function designOf(siteId: string): Promise<{ rounds: DesignRound[]; notes: DesignNote[] }> {
  const [rounds, notes] = await Promise.all([
    prisma.siteDesignRound.findMany({ where: { siteId }, orderBy: { number: "asc" }, select: ROUND_SELECT }),
    prisma.siteDesignNote.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 300, select: { id: true, round: { select: { number: true } }, direction: true, page: true, spot: true, text: true, author: true, status: true, createdAt: true } }),
  ]);
  return { rounds: rounds.map(roundOf), notes: notes.map(noteOf) };
}

/** The approved state for the list of sites: site id -> design approved. */
export async function approvedDesigns(siteIds: string[]): Promise<Set<string>> {
  const rows = await prisma.siteDesignRound.findMany({ where: { siteId: { in: siteIds }, kind: "udkast", answer: "godkendt" }, select: { siteId: true }, distinct: ["siteId"] });
  return new Set(rows.map((r) => r.siteId));
}
