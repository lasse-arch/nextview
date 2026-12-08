"use server";

import { guardSiteAdmin } from "@/lib/sites/access";
import { connectDomain, domainView, makeDomainRecords, recheckDomain, type DomainView } from "@/lib/sites/domain";

/* Kundedomænet in the Website-builder's Lancering (lib/sites/domain.ts). Admins only. */

const deny = { ok: false as const, error: "Kun admin." };

export async function getSiteDomain(siteId: string): Promise<{ ok: true; view: DomainView } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return deny;
  const view = await domainView(String(siteId));
  return view ? { ok: true, view } : { ok: false, error: "Hjemmesiden findes ikke." };
}

export async function connectSiteDomain(siteId: string) {
  if (!(await guardSiteAdmin())) return deny;
  return connectDomain(String(siteId));
}

export async function makeSiteDomainRecords(siteId: string) {
  if (!(await guardSiteAdmin())) return deny;
  return makeDomainRecords(String(siteId));
}

export async function recheckSiteDomain(siteId: string) {
  if (!(await guardSiteAdmin())) return deny;
  return recheckDomain(String(siteId));
}
