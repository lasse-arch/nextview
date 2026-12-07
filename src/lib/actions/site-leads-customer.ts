"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/auth";
import { can } from "@/lib/customer-roles";
import { changeLead, cleanChange, type LeadChange } from "@/lib/sites/leads-db";

/*
 * Mini-CRM, the customer's side (/kunde, "Henvendelser"): a status and notes
 * on a message from their own website's form. Only a customer login, only a
 * lead on a site of one of their own deals, and only a role that may see
 * lists of people ("entries": owner and staff). The team's side is
 * site-leads.ts.
 */

type Result = { ok: true } | { ok: false; error: string };

export async function updateLeadAsCustomer(leadId: string, change: LeadChange): Promise<Result> {
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, error: "Log ind igen." };
  if (typeof leadId !== "string") return { ok: false, error: "Ukendt henvendelse." };
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { site: { select: { dealId: true } } } });
  // The same answer for a lead that doesn't exist and one that isn't theirs.
  if (!lead || !can(customer, lead.site.dealId, "entries")) return { ok: false, error: "Henvendelsen findes ikke." };
  const clean = cleanChange(change);
  if (!clean) return { ok: false, error: "Intet at gemme." };
  await changeLead(leadId, clean, { name: customer.name ?? customer.email, team: false, accountId: customer.id });
  revalidatePath("/kunde");
  return { ok: true };
}
