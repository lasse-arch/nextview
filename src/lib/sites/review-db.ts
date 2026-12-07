import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/auth";
import { can } from "@/lib/customer-roles";
import type { FeedbackStatus, ReviewApproval, ReviewDevice, ReviewFeedback, ReviewView } from "./review";

/*
 * Who may see a site's review before launch, by the key in the address /gennemsyn/<key>:
 *  - the secret link (Site.reviewToken, 36 hex characters): anyone with it may
 *    look and write feedback - never approve;
 *  - "kunde-<siteId>": the customer's own login (getCurrentCustomer), only for
 *    a site on one of their own deals and a role that may write corrections -
 *    and approving only for the role that may approve.
 * Anything else, a switched-off link or another customer's site: nothing.
 * The same rules as the design rounds (design-db.ts), with a link of its own.
 */

export type ReviewAccess = { site: { id: string; slug: string; name: string; dealId: string | null }; via: "link" | "login"; canApprove: boolean; who: string | null; accountId: string | null };

const TOKEN = /^[0-9a-f]{36}$/;
const LOGIN = /^kunde-([a-z0-9]{20,40})$/;
const SITE = { id: true, slug: true, name: true, dealId: true } as const;

export const newReviewToken = () => randomBytes(18).toString("hex");

export async function guardReview(key: unknown): Promise<ReviewAccess | null> {
  if (typeof key !== "string") return null;
  if (TOKEN.test(key)) {
    const site = await prisma.site.findUnique({ where: { reviewToken: key }, select: SITE });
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

const pagesOf = (v: unknown): Record<string, ReviewApproval> => {
  const out: Record<string, ReviewApproval> = {};
  if (v && typeof v === "object" && !Array.isArray(v))
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const a = x as { by?: unknown; at?: unknown } | null;
      if (a && typeof a.at === "string") out[k] = { by: typeof a.by === "string" ? a.by : null, at: a.at };
    }
  return out;
};

export const reviewViewOf = (r: { version: number; message: string | null; sentByName: string | null; createdAt: Date; pages: unknown; approvedAt: Date | null; approvedByName: string | null }): ReviewView => ({
  version: r.version,
  message: r.message,
  sentByName: r.sentByName,
  at: r.createdAt.toISOString(),
  pages: pagesOf(r.pages),
  approvedAt: r.approvedAt?.toISOString() ?? null,
  approvedByName: r.approvedByName,
});

const REVIEW = { id: true, version: true, message: true, sentByName: true, createdAt: true, pages: true, approvedAt: true, approvedByName: true } as const;

/** The newest review of a site (null = none sent) and all its feedback, newest first. */
export async function reviewOf(siteId: string): Promise<{ review: ReviewView | null; feedback: ReviewFeedback[]; approvedAny: { by: string | null; at: string } | null }> {
  const [last, rows, approved] = await Promise.all([
    prisma.siteReview.findFirst({ where: { siteId }, orderBy: { createdAt: "desc" }, select: REVIEW }),
    prisma.siteFeedback.findMany({
      where: { siteId },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, page: true, device: true, kind: true, block: true, field: true, spot: true, text: true, oldText: true, image: false, author: true, status: true, answer: true, createdAt: true, review: { select: { version: true } } },
    }),
    prisma.siteReview.findFirst({ where: { siteId, approvedAt: { not: null } }, orderBy: { approvedAt: "desc" }, select: { approvedByName: true, approvedAt: true } }),
  ]);
  const withImage = new Set((await prisma.siteFeedback.findMany({ where: { siteId, image: { not: null } }, select: { id: true } })).map((f) => f.id));
  return {
    review: last ? reviewViewOf(last) : null,
    feedback: rows.map((f) => ({
      id: f.id,
      page: f.page,
      device: (f.device === "mobil" ? "mobil" : "computer") as ReviewDevice,
      kind: f.kind === "tekst" ? "tekst" : "note",
      block: f.block,
      field: f.field,
      spot: f.spot,
      text: f.text,
      oldText: f.oldText,
      hasImage: withImage.has(f.id),
      author: f.author,
      status: (["ny", "rettet", "spoergsmaal", "ikke"].includes(f.status) ? f.status : "ny") as FeedbackStatus,
      answer: f.answer,
      version: f.review.version,
      at: f.createdAt.toISOString(),
    })),
    approvedAny: approved?.approvedAt ? { by: approved.approvedByName, at: approved.approvedAt.toISOString() } : null,
  };
}

/** The approved state for many sites at once: site id -> approved in a review. */
export async function approvedReviews(siteIds: string[]): Promise<Set<string>> {
  const rows = await prisma.siteReview.findMany({ where: { siteId: { in: siteIds }, approvedAt: { not: null } }, select: { siteId: true }, distinct: ["siteId"] });
  return new Set(rows.map((r) => r.siteId));
}
