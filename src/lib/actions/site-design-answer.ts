"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { ringBell } from "@/lib/team-notifications";
import { guardDesign } from "@/lib/sites/design-db";

/*
 * The customer's answer to a design round (/udkast/kunde-<siteId>): approving
 * the brief or an udkast, or choosing one of the directions. Only from the
 * customer's own login (getCurrentCustomer, via guardDesign), only for a site
 * on their own deals, only for the role that may approve - never from the
 * secret link - and only the newest round, once.
 */

export async function answerDesignRound(key: string, number: number, chosen?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const access = await guardDesign(key);
  if (!access || access.via !== "login") return { ok: false, error: "Log ind på jeres kundeside for at svare." };
  if (!access.canApprove) return { ok: false, error: "Din rolle kan ikke godkende - spørg en ejer hos jer." };
  const last = await prisma.siteDesignRound.findFirst({ where: { siteId: access.site.id }, orderBy: { number: "desc" }, select: { id: true, number: true, kind: true, answer: true, directions: true } });
  if (!last || last.number !== number) return { ok: false, error: "Der er kommet en nyere runde. Opdatér siden." };
  if (last.answer) return { ok: false, error: "Runden er allerede besvaret." };
  if (last.kind === "retninger" && (typeof chosen !== "string" || !last.directions.includes(chosen))) return { ok: false, error: "Vælg en af retningerne." };
  const answer = last.kind === "retninger" ? "valgt" : "godkendt";
  // Only if still unanswered - two clicks at once give one answer.
  const done = await prisma.siteDesignRound.updateMany({
    where: { id: last.id, answer: null },
    data: { answer, chosen: last.kind === "retninger" ? chosen : null, answeredAt: new Date(), answeredByName: access.who, answeredById: access.accountId },
  });
  if (!done.count) return { ok: false, error: "Runden er allerede besvaret." };
  const what = last.kind === "brief" ? "godkendte briefen" : last.kind === "retninger" ? "valgte en retning" : "godkendte designet";
  await ringBell({ kind: "approved", title: `${access.site.name}: kunden ${what}`, text: `${access.who ?? "Kunden"} ${what}.`, href: `/arpo/hjemmesider/${access.site.id}?fane=design` });
  revalidatePath(`/udkast/${key}`);
  revalidatePath(`/arpo/hjemmesider/${access.site.id}`);
  return { ok: true };
}
