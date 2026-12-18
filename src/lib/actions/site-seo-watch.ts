"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { searchConsoleLink } from "@/lib/sites/search-console";
import { hostOf, type CardStatus } from "@/lib/sites/seo-watch";

/*
 * The team's answer to an SEO agent card (lib/sites/seo-watch.ts): put in the
 * draft, done, turned down - or back to new. Admins only; the card must be
 * the site's own. The draft itself is changed in the editor (and saved with it).
 */

const STATUSES: CardStatus[] = ["ny", "lagt-ind", "udfoert", "afvist"];

export async function setSeoCardStatus(siteId: string, cardId: string, status: CardStatus): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (!STATUSES.includes(status)) return { ok: false, error: "Ukendt status." };
  const done = await prisma.siteSeoCard.updateMany({
    where: { id: String(cardId), siteId: String(siteId) },
    data: status === "ny" ? { status, doneByName: null, doneAt: null } : { status, doneByName: user.name, doneAt: new Date() },
  });
  return done.count ? { ok: true } : { ok: false, error: "Kortet findes ikke." };
}

/**
 * Whether Arpo reads this site's Search Console, for the line under the field in "Google og måling". Admins only; the
 * address is the site's own (its newest version's domain, else where it is published) - never one sent from the browser.
 */
export async function searchConsoleStatus(siteId: string): Promise<Awaited<ReturnType<typeof searchConsoleLink>> | { state: "no-host" }> {
  if (!(await guardSiteAdmin())) return { state: "error" };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { liveUrl: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!site) return { state: "error" };
  const domain = (site.versions[0]?.content as { domain?: unknown } | null)?.domain;
  const host = (typeof domain === "string" && domain ? hostOf(`https://${domain.replace(/^https?:\/\//, "")}/`) : "") || (site.liveUrl ? hostOf(site.liveUrl) : "");
  if (!host) return { state: "no-host" };
  return searchConsoleLink(host);
}

/** Whether the site's places on Google have been measured at least once (the "før" for før og efter). Admins only. */
export async function ranksMeasured(siteId: string): Promise<boolean | null> {
  if (!(await guardSiteAdmin())) return null;
  return (await prisma.siteRank.count({ where: { siteId: String(siteId) } })) > 0;
}
