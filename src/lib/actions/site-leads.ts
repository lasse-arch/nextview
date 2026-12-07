"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { changeLead } from "@/lib/sites/leads-db";
import { isLeadStatus } from "@/lib/sites/leads";

/*
 * Mini-CRM, the team's side: a status and notes on a message from a site's
 * form, in the Website-builder (and on /kunde when an admin is on "Se som
 * kunde"). Admins only, like the rest of the Website-builder. The customer's
 * own side is site-leads-customer.ts.
 */

type Result = { ok: true } | { ok: false; error: string };

export async function updateLeadAsTeam(leadId: string, change: { status?: string; note?: string }): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (typeof leadId !== "string") return { ok: false, error: "Ukendt henvendelse." };
  const status = change?.status;
  if (status !== undefined && !isLeadStatus(status)) return { ok: false, error: "Ukendt status." };
  const note = typeof change?.note === "string" ? change.note.trim().slice(0, 2000) : "";
  if (!status && !note) return { ok: false, error: "Intet at gemme." };
  const lead = await prisma.siteLead.findUnique({ where: { id: leadId }, select: { siteId: true } });
  if (!lead) return { ok: false, error: "Henvendelsen findes ikke." };
  await changeLead(leadId, { status, note }, { name: user.name ?? null, team: true, userId: user.id });
  revalidatePath(`/arpo/hjemmesider/${lead.siteId}`);
  revalidatePath("/kunde");
  return { ok: true };
}
