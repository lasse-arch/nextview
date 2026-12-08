"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { isFeature } from "@/lib/sites/features";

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
