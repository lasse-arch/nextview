"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { sendCancellationFee } from "@/lib/cancellation-fee";

/** "Kunden aflyste for sent": the deal's seller or an admin charges the late-cancellation fee for a filming day. */
export async function chargeCancellationFee(dealId: string, day: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const deal = await prisma.deal.findUnique({ where: { id: String(dealId) }, select: { id: true, ownerId: true } });
  if (!deal) return { ok: false, error: "Dealen findes ikke." };
  if (user.role !== "ADMIN" && user.id !== deal.ownerId) return { ok: false, error: "Kun dealens sælger eller en admin." };
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return { ok: false, error: "Vælg dagen for optagelsen." };
  if (day > new Date().toISOString().slice(0, 10)) return { ok: false, error: "Optagelsen kan ikke ligge i fremtiden." };
  const r = await sendCancellationFee(deal.id, day);
  if (!r.ok) return r;
  await prisma.note.create({ data: { dealId: deal.id, authorId: user.id, kind: "MANUAL", body: `Aflysningsgebyr (2.800 kr. ekskl. moms) for optagelsen ${new Date(`${day}T00:00:00Z`).toLocaleDateString("da-DK", { timeZone: "UTC" })} faktureret af ${user.name}${r.number ? ` - faktura nr. ${r.number}` : ""}.` } });
  revalidatePath(`/arpo/deals/${deal.id}`);
  return { ok: true, text: `Faktura${r.number ? ` nr. ${r.number}` : ""} på 2.800 kr. ekskl. moms er sendt.` };
}
