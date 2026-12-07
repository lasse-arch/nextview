"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { newReviewToken } from "@/lib/sites/review-db";
import type { FeedbackStatus } from "@/lib/sites/review";

/*
 * The team's side of Kundens gennemsyn: sending a saved version to the
 * customer to go through, the secret link on and off, and answering the
 * feedback (rettet, a question back, not changed). Admins only, like the
 * rest of the Website-builder. Text corrections are put into the draft in
 * the editor itself (lib/sites/review.ts applyTextFix), then marked here.
 * The customer's approvals are in site-review-answer.ts.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const STATUSES: FeedbackStatus[] = ["ny", "rettet", "spoergsmaal", "ikke"];

/** Sends the newest saved version (never the draft) - a new review; the pages already approved in an earlier one start over. */
export async function sendReview(siteId: string, message: string): Promise<Result<{ version: number; token: string }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, dealId: true, reviewToken: true, versions: { orderBy: { number: "desc" }, take: 1, select: { number: true } } } });
  const version = site?.versions[0]?.number;
  if (!site || !version) return { ok: false, error: "Ukendt hjemmeside." };
  if (!site.dealId) return { ok: false, error: "Hjemmesiden er ikke koblet til en kunde." };
  const exists = await prisma.siteReview.findUnique({ where: { siteId_version: { siteId, version } }, select: { id: true } });
  if (exists) return { ok: false, error: `Version ${version} er allerede sendt. Gem en ny version først.` };
  const token = site.reviewToken ?? newReviewToken();
  await prisma.$transaction([
    prisma.siteReview.create({ data: { siteId, version, message: typeof message === "string" && message.trim() ? message.trim().slice(0, 2000) : null, sentByName: user.name ?? null } }),
    prisma.site.update({ where: { id: siteId }, data: { reviewToken: token } }),
  ]);
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true, version, token };
}

/** The secret link: on (a new one when asked), or off - an old link stops working at once. */
export async function setReviewLink(siteId: string, to: "on" | "new" | "off"): Promise<Result<{ token: string | null }>> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  if (!["on", "new", "off"].includes(to)) return { ok: false, error: "Ukendt valg." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { reviewToken: true } });
  if (!site) return { ok: false, error: "Ukendt hjemmeside." };
  const token = to === "off" ? null : to === "new" || !site.reviewToken ? newReviewToken() : site.reviewToken;
  await prisma.site.update({ where: { id: siteId }, data: { reviewToken: token } });
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true, token };
}

/** Marks a feedback; a question (or why not) is shown to the customer with it. */
export async function setFeedbackStatus(id: string, status: FeedbackStatus, answer?: string): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (typeof id !== "string" || !STATUSES.includes(status)) return { ok: false, error: "Ukendt status." };
  const text = typeof answer === "string" && answer.trim() ? answer.trim().slice(0, 1000) : null;
  if (status === "spoergsmaal" && !text) return { ok: false, error: "Skriv spørgsmålet til kunden." };
  const fb = await prisma.siteFeedback
    .update({ where: { id }, data: { status, answer: text, answerBy: text ? (user.name ?? null) : null, answeredAt: status === "ny" ? null : new Date() }, select: { siteId: true } })
    .catch(() => null);
  if (!fb) return { ok: false, error: "Feedbacken findes ikke." };
  revalidatePath(`/arpo/hjemmesider/${fb.siteId}`);
  return { ok: true };
}
