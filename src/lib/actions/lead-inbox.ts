"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { dealName } from "@/lib/labels";
import { ringBell } from "@/lib/team-notifications";

/**
 * "Flyt til Deals" in Leadindbakken - for a lead someone means to actively
 * work on before there's a meeting (didn't have time now, couldn't reach
 * the right person, ...). It keeps its stage and simply shows on the Deals
 * board from now on.
 */
export async function moveLeadsToDeals(dealIds: string[]): Promise<{ moved: number }> {
  const user = await requireUser();
  if (dealIds.length === 0) return { moved: 0 };
  const deals = await prisma.deal.findMany({
    where: { id: { in: dealIds }, inLeadInbox: true },
    select: { id: true, companyName: true, displayName: true },
  });
  await prisma.deal.updateMany({ where: { id: { in: deals.map((d) => d.id) } }, data: { inLeadInbox: false } });
  for (const deal of deals) {
    await logActivity({
      type: "DEAL_UPDATED",
      message: `${user.name} flyttede ${dealName(deal)} fra leadindbakken til Deals`,
      actorId: user.id,
      dealId: deal.id,
    });
  }
  revalidatePath("/arpo/leadindbakke");
  revalidatePath("/arpo/deals");
  return { moved: deals.length };
}

/** "Genåbn" on a lead marked Tabt in Leadindbakken - back to Lead, so it
 * can be called again (e.g. after turning up as a possible duplicate). */
export async function reopenInboxLead(dealId: string): Promise<void> {
  const user = await requireUser();
  const deal = await prisma.deal.update({ where: { id: dealId }, data: { stage: "LEAD" } });
  await logActivity({
    type: "DEAL_UPDATED",
    message: `${user.name} genåbnede ${dealName(deal)} i leadindbakken`,
    actorId: user.id,
    dealId,
  });
  revalidatePath("/arpo/leadindbakke");
  revalidatePath(`/arpo/deals/${dealId}`);
}

/**
 * "Giv til" on a lead from the website (Leadindbakken → Fra hjemmesiden):
 * an admin gives it to a seller, who gets a note in the bell. Admins only.
 */
export async function assignWebLead(dealId: string, userId: string): Promise<void> {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("Kun admins kan give leads videre.");
  if (typeof dealId !== "string" || typeof userId !== "string") throw new Error("Ugyldigt valg.");
  const [deal, seller] = await Promise.all([
    prisma.deal.findUnique({ where: { id: dealId }, select: { id: true, companyName: true, displayName: true, fromWebsiteAt: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, disabledAt: true } }),
  ]);
  if (!deal?.fromWebsiteAt) throw new Error("Leadet findes ikke.");
  if (!seller || seller.disabledAt) throw new Error("Sælgeren findes ikke.");
  await prisma.deal.update({ where: { id: deal.id }, data: { ownerId: seller.id, assignedAt: new Date() } });
  await logActivity({ type: "DEAL_UPDATED", message: `${user.name} gav leadet fra hjemmesiden til ${seller.name}`, actorId: user.id, dealId: deal.id });
  if (seller.id !== user.id) await ringBell({ kind: "lead", title: `Du har fået et lead fra hjemmesiden: ${dealName(deal)}`, text: `${user.name} gav dig det. Ring hurtigt - de har selv skrevet til os.`, href: `/arpo/deals/${deal.id}`, audience: `user:${seller.id}` });
  revalidatePath("/arpo/leadindbakke");
  revalidatePath(`/arpo/deals/${deal.id}`);
}
