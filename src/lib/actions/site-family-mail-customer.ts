"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/auth";
import { can } from "@/lib/customer-roles";
import { settingsOf, textsOf } from "@/lib/sites/family-mail-text";

/*
 * The school words its own mails to the families (/kunde, "Mails"): the texts and the practical words they fill in.
 * Only a customer login, only a site of one of their own deals with Ønsk et besøg, and only a role that handles the
 * families ("entries"). The sender and switching the mails on are the team's (site-family-mail.ts).
 */
export async function saveMailTextsAsCustomer(siteId: string, texts: unknown, settings: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, error: "Log ind igen." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { dealId: true, features: true } });
  if (!site || !site.features.includes("besoeg") || !can(customer, site.dealId, "entries")) return { ok: false, error: "Ukendt hjemmeside." };
  await prisma.site.update({ where: { id: siteId }, data: { mailTexts: textsOf(texts), visitSettings: settingsOf(settings) } });
  revalidatePath("/kunde");
  return { ok: true };
}
