"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { siteCustomers } from "@/lib/site-customers";

/*
 * The logo band block in the Website-builder (nextview360.dk's front page): the customers who may be shown - those
 * whose contract lets us use them as a reference (lib/site-customers.ts) - for the team to pick from, and the site's
 * case pages to link to. Customers who said no are not in the list at all, so they can't be chosen. Admins only.
 */

/** light: a white logo (shown on a dark tile here, as the band darkens it on the page). */
export type LogoCandidate = { ref: string; name: string; logo: string | null; soon: boolean; light: boolean };

export async function logoBandOptions(siteId: string): Promise<{ ok: true; customers: LogoCandidate[]; cases: { href: string; title: string }[] } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!site) return { ok: false, error: "Hjemmesiden findes ikke." };
  const customers = await siteCustomers().catch(() => []);
  const content = (site.draft ?? site.versions[0]?.content ?? {}) as { pages?: { slug?: unknown; title?: unknown; nav?: { label?: unknown } }[] };
  const cases = (Array.isArray(content.pages) ? content.pages : [])
    .filter((p) => typeof p.slug === "string" && p.slug.startsWith("cases/"))
    .map((p) => ({ href: `/${p.slug as string}`, title: (typeof p.nav?.label === "string" && p.nav.label) || String(p.title ?? p.slug).split(/[|–]/)[0].trim() }));
  return { ok: true, customers: customers.map((c) => ({ ref: c.ref, name: c.name, logo: c.logo, soon: Boolean(c.soon), light: c.tone === "light" })), cases };
}
