"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { changeLead, cleanChange, type LeadChange } from "@/lib/sites/leads-db";

/*
 * Mini-CRM, the team's side: a status and notes on a message from a site's
 * form, in the Website-builder (and on /kunde when an admin is on "Se som
 * kunde"). Admins only, like the rest of the Website-builder. The customer's
 * own side is site-leads-customer.ts.
 */

type Result = { ok: true } | { ok: false; error: string };

export async function updateLeadAsTeam(leadId: string, change: LeadChange): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (typeof leadId !== "string") return { ok: false, error: "Ukendt henvendelse." };
  const clean = cleanChange(change);
  if (!clean) return { ok: false, error: "Intet at gemme." };
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { siteId: true } });
  if (!lead) return { ok: false, error: "Henvendelsen findes ikke." };
  await changeLead(leadId, clean, { name: user.name ?? null, team: true, userId: user.id });
  revalidatePath(`/arpo/hjemmesider/${lead.siteId}`);
  revalidatePath("/kunde");
  return { ok: true };
}
