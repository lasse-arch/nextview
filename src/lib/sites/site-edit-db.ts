import "server-only";
import { getCurrentCustomer } from "@/lib/auth";
import { can } from "@/lib/customer-roles";
import { prisma } from "@/lib/db";
import type { SiteContent } from "./content";
import type { EditChange } from "./site-edit";

/*
 * The database side of the customer's editor (site-edit.ts). A customer reaches a site only when it is published,
 * on one of their own deals, and their role may send corrections ("edit": owner and staff).
 */

export type SiteEditView = { id: string; author: string | null; version: number; changes: EditChange[]; note: string | null; status: string; answer: string | null; decidedByName: string | null; decidedAt: string | null; at: string };

/** The logged-in customer and the published site they may correct, or null. */
export async function requireEditableSite(siteId: unknown) {
  if (typeof siteId !== "string" || !/^[a-z0-9]{20,32}$/.test(siteId)) return null;
  const customer = await getCurrentCustomer();
  if (!customer) return null;
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, slug: true, dealId: true, liveVersion: true, liveUrl: true } });
  if (!site || site.liveVersion == null || !can(customer, site.dealId, "edit")) return null;
  const live = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: site.liveVersion } }, select: { content: true } });
  if (!live) return null;
  return { customer, site: { ...site, liveVersion: site.liveVersion }, content: live.content as unknown as SiteContent };
}

export async function editsOf(siteId: string, take = 30): Promise<SiteEditView[]> {
  const rows = await prisma.siteEdit.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take });
  return rows.map((r) => ({
    id: r.id,
    author: r.author,
    version: r.version,
    changes: (Array.isArray(r.changes) ? r.changes : []) as unknown as EditChange[],
    note: r.note,
    status: r.status,
    answer: r.answer,
    decidedByName: r.decidedByName,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    at: r.createdAt.toISOString(),
  }));
}
