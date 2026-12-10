"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { isFeature } from "@/lib/sites/features";
import { isLeadKeep } from "@/lib/sites/lead-retention";

/* Tilvalg on a site (lib/sites/features.ts): on and off by the team only - admins, like the rest of the Website-builder. */
export async function setSiteFeature(siteId: string, feature: string, on: boolean): Promise<{ ok: true; features: string[] } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  if (typeof siteId !== "string" || !isFeature(feature)) return { ok: false, error: "Ukendt tilvalg." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { features: true } });
  if (!site) return { ok: false, error: "Ukendt hjemmeside." };
  const features = on ? [...new Set([...site.features, feature])] : site.features.filter((f) => f !== feature);
  await prisma.site.update({ where: { id: siteId }, data: { features } });
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  revalidatePath("/kunde");
  return { ok: true, features };
}

/** "Mail til kunden ved ny henvendelse" on or off (lib/sites/lead-notice.ts). Admins only. */
export async function setLeadMails(siteId: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  const done = await prisma.site.update({ where: { id: String(siteId) }, data: { leadMails: Boolean(on) } }).catch(() => null);
  if (!done) return { ok: false, error: "Ukendt hjemmeside." };
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true };
}

/** Slettefrist for the site's form messages (lib/sites/lead-retention.ts): months, or null = kept. Admins only; who and when are kept. */
export async function setLeadKeep(siteId: string, months: number | null): Promise<{ ok: true; by: string; at: string } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (months !== null && !isLeadKeep(months)) return { ok: false, error: "Vælg 6, 12, 24 eller 36 måneder." };
  const at = new Date();
  const by = [user.name, user.lastName].filter(Boolean).join(" ").slice(0, 120);
  const done = await prisma.site
    .update({ where: { id: String(siteId) }, data: { leadKeepMonths: months, leadKeepBy: months === null ? null : by, leadKeepAt: months === null ? null : at } })
    .catch(() => null);
  if (!done) return { ok: false, error: "Ukendt hjemmeside." };
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true, by, at: at.toISOString() };
}
