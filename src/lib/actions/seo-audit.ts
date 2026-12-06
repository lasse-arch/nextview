"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendSeoAuditMail } from "@/lib/seo-audit/mail";

/*
 * The team's buttons on an SEO/GEO analysis (/arpo/seo/<id>). Starting one is
 * /api/seo-audit (it runs after the answer). Every action checks the member
 * first (requireUser = sales access).
 */

const paths = (id: string, dealId: string | null) => {
  revalidatePath(`/arpo/seo/${id}`);
  revalidatePath("/arpo/seo");
  if (dealId) revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/kunde");
};

/** Shown in the customer's /kunde (or taken off again). Only an analysis on a customer can be shared. */
export async function shareSeoAudit(id: string, on: boolean): Promise<void> {
  await requireUser();
  const a = await prisma.seoAudit.findUnique({ where: { id: String(id) }, select: { id: true, dealId: true, status: true } });
  if (!a) throw new Error("Analysen findes ikke.");
  if (on && (!a.dealId || a.status !== "DONE")) throw new Error("Kun en færdig analyse på en kunde kan vises for kunden.");
  await prisma.seoAudit.update({ where: { id: a.id }, data: { sharedAt: on ? new Date() : null } });
  paths(a.id, a.dealId);
}

export async function sendSeoAudit(id: string, to: string): Promise<void> {
  const user = await requireUser();
  const a = await prisma.seoAudit.findUnique({ where: { id: String(id) }, select: { id: true, dealId: true } });
  if (!a) throw new Error("Analysen findes ikke.");
  await sendSeoAuditMail(a.id, String(to), { id: user.id, name: user.name, email: user.email });
  paths(a.id, a.dealId);
}

/** Puts the analysis on a customer (or takes it off - which also hides it from them). */
export async function linkSeoAuditDeal(id: string, dealId: string | null): Promise<void> {
  await requireUser();
  const a = await prisma.seoAudit.findUnique({ where: { id: String(id) }, select: { id: true, dealId: true } });
  if (!a) throw new Error("Analysen findes ikke.");
  const deal = dealId ? await prisma.deal.findUnique({ where: { id: String(dealId) }, select: { id: true } }) : null;
  if (dealId && !deal) throw new Error("Kunden findes ikke.");
  await prisma.seoAudit.update({ where: { id: a.id }, data: { dealId: deal?.id ?? null, ...(deal?.id !== a.dealId ? { sharedAt: null } : {}) } });
  paths(a.id, a.dealId);
  if (deal) revalidatePath(`/arpo/deals/${deal.id}`);
}

export async function deleteSeoAudit(id: string): Promise<void> {
  await requireUser();
  const a = await prisma.seoAudit.findUnique({ where: { id: String(id) }, select: { id: true, dealId: true } });
  if (!a) return;
  await prisma.seoAudit.delete({ where: { id: a.id } });
  paths(a.id, a.dealId);
}
