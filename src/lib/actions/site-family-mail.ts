"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { addMailDomain, domainOf, getMailDomain, verifyMailDomain, type DnsRecord } from "@/lib/sites/mail-domain";
import { settingsOf, textsOf } from "@/lib/sites/family-mail-text";

/*
 * The team's side of the families' mails (Ønsk et besøg), in the Website-builder's Tilvalg: switching them on,
 * the school's own address and its domain at Resend (the DNS records to put on), and the texts and practical words
 * (also done by the school itself in /kunde - site-family-mail-customer.ts). Admins only.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const PLAIN = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const deny = { ok: false as const, error: "Log ind igen." };

export async function setFamilyMails(siteId: string, on: boolean): Promise<Result> {
  if (!(await guardSiteAdmin())) return deny;
  await prisma.site.update({ where: { id: String(siteId) }, data: { familyMails: Boolean(on) } }).catch(() => null);
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true };
}

/** The school's own address: its domain is added at Resend (once), and the DNS records come back to be put on. */
export async function setMailFrom(siteId: string, address: string): Promise<Result<{ status: string | null; records: DnsRecord[] }>> {
  if (!(await guardSiteAdmin())) return deny;
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { mailFrom: true, mailDomainId: true } });
  if (!site) return { ok: false, error: "Ukendt hjemmeside." };
  const a = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (!a) {
    await prisma.site.update({ where: { id: siteId }, data: { mailFrom: null, mailDomainId: null, mailDomainStatus: null } });
    revalidatePath(`/arpo/hjemmesider/${siteId}`);
    return { ok: true, status: null, records: [] };
  }
  if (!PLAIN.test(a) || a.length > 200) return { ok: false, error: "Skriv en gyldig mailadresse, fx kontor@skolen.dk." };
  if (domainOf(a) === "nextview360.dk") return { ok: false, error: "Det skal være skolens egen adresse." };
  try {
    const same = site.mailDomainId && site.mailFrom && domainOf(site.mailFrom) === domainOf(a);
    const d = same ? await getMailDomain(site.mailDomainId!) : await addMailDomain(domainOf(a));
    await prisma.site.update({ where: { id: siteId }, data: { mailFrom: a, mailDomainId: d.id, mailDomainStatus: d.status } });
    revalidatePath(`/arpo/hjemmesider/${siteId}`);
    return { ok: true, status: d.status, records: d.records };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Resend svarede ikke." };
  }
}

/** "Tjek igen": Resend looks at the DNS; once "verified" the mails go from the school's own address. */
export async function checkMailDomain(siteId: string): Promise<Result<{ status: string; records: DnsRecord[] }>> {
  if (!(await guardSiteAdmin())) return deny;
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { mailDomainId: true } });
  if (!site?.mailDomainId) return { ok: false, error: "Skriv skolens adresse først." };
  try {
    const d = await verifyMailDomain(site.mailDomainId);
    await prisma.site.update({ where: { id: siteId }, data: { mailDomainStatus: d.status } });
    revalidatePath(`/arpo/hjemmesider/${siteId}`);
    return { ok: true, status: d.status, records: d.records };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Resend svarede ikke." };
  }
}

/** The texts and practical words, as the team words them for the school. */
export async function saveMailTextsAsTeam(siteId: string, texts: unknown, settings: unknown): Promise<Result> {
  if (!(await guardSiteAdmin())) return deny;
  await prisma.site.update({ where: { id: String(siteId) }, data: { mailTexts: textsOf(texts), visitSettings: settingsOf(settings) } }).catch(() => null);
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  revalidatePath("/kunde");
  return { ok: true };
}
