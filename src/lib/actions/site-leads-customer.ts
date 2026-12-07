"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/auth";
import { can } from "@/lib/customer-roles";
import { changeLead } from "@/lib/sites/leads-db";
import { isLeadStatus } from "@/lib/sites/leads";

/*
 * Mini-CRM, the customer's side (/kunde, "Henvendelser"): a status and notes
 * on a message from their own website's form. Only a customer login, only a
 * lead on a site of one of their own deals, and only a role that may see
 * lists of people ("entries": owner and staff). The team's side is
 * site-leads.ts.
 */

type Result = { ok: true } | { ok: false; error: string };

export async function updateLeadAsCustomer(leadId: string, change: { status?: string; note?: string }): Promise<Result> {
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, error: "Log ind igen." };
  if (typeof leadId !== "string") return { ok: false, error: "Ukendt henvendelse." };
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { site: { select: { dealId: true } } } });
  // The same answer for a lead that doesn't exist and one that isn't theirs.
  if (!lead || !can(customer, lead.site.dealId, "entries")) return { ok: false, error: "Henvendelsen findes ikke." };
  const status = change?.status;
  if (status !== undefined && !isLeadStatus(status)) return { ok: false, error: "Ukendt status." };
  const note = typeof change?.note === "string" ? change.note.trim().slice(0, 2000) : "";
  if (!status && !note) return { ok: false, error: "Intet at gemme." };
  await changeLead(leadId, { status, note }, { name: customer.name ?? customer.email, team: false, accountId: customer.id });
  revalidatePath("/kunde");
  return { ok: true };
}
