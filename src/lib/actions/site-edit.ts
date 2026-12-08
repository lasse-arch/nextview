"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";

/*
 * The team's answer to the customer's corrections (lib/sites/site-edit.ts): put in the draft (the Website-builder does
 * the putting in, this records it) or not changed, with a line the customer reads. Admins only.
 */

export async function decideSiteEdit(siteId: string, editId: string, status: string, answer: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (status !== "lagt-ind" && status !== "afvist" && status !== "ny") return { ok: false, error: "Ukendt status." };
  const text = String(answer ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  const done = await prisma.siteEdit.updateMany({
    where: { id: String(editId), siteId: String(siteId) },
    data: status === "ny" ? { status, answer: null, decidedByName: null, decidedAt: null } : { status, answer: text || null, decidedByName: user.name, decidedAt: new Date() },
  });
  return done.count ? { ok: true } : { ok: false, error: "Rettelsen findes ikke." };
}
