"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import type { CardStatus } from "@/lib/sites/seo-watch";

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
