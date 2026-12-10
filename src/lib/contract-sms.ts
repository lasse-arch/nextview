import "server-only";
import { prisma } from "@/lib/db";
import { customerSigningLink } from "@/lib/docuseal";
import { sendSms, smsReady } from "@/lib/sms";

/*
 * A contract sent for signing (the main contract or a tillægskontrakt) also goes to the contact person's phone: an SMS
 * with their own signing link, besides DocuSeal's mail. The text was approved by the owner ("godkendt"). The link lets
 * whoever has it sign as the customer, so it only goes to the deal's own number and is never shown anywhere else.
 * Never stops a contract: what went wrong comes back as a warning for the seller, and a note on the deal says it.
 */

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export function contractSmsText(p: { contactName: string; link: string; sellerName: string; sellerPhone: string | null; en: boolean }): string {
  const name = firstName(p.contactName);
  return p.en
    ? `Hi ${name}\nYour agreement with Nextview360 is ready to sign. You have also received it by email.\nSign here: ${p.link}\n\nBest regards\n${p.sellerName}${p.sellerPhone ? `\nPhone: ${p.sellerPhone}` : ""}`
    : `Hej ${name}\nDin aftale med Nextview360 er klar til underskrift. Du har også fået den på mail.\nSkriv under her: ${p.link}\n\nVh\n${p.sellerName}${p.sellerPhone ? `\nTlf: ${p.sellerPhone}` : ""}`;
}

/** Sends the signing SMS; a warning for the seller when it didn't go (the contract is sent all the same). */
export async function sendContractSms(p: {
  dealId: string;
  submissionId: string;
  contactName: string;
  phone: string;
  seller: { id: string; name: string; lastName?: string | null; phone?: string | null };
  en: boolean;
}): Promise<string | undefined> {
  const note = (body: string) => prisma.note.create({ data: { dealId: p.dealId, authorId: p.seller.id, kind: "MANUAL", body } }).catch(() => {});
  if (!smsReady()) return undefined;
  try {
    const link = await customerSigningLink(p.submissionId);
    if (!link) throw new Error("DocuSeal gav ikke noget underskriftslink.");
    const sellerName = [p.seller.name, p.seller.lastName].filter(Boolean).join(" ");
    const r = await sendSms(p.phone, contractSmsText({ contactName: p.contactName, link, sellerName, sellerPhone: p.seller.phone?.trim() || null, en: p.en }));
    if (!r.ok) throw new Error(r.error);
    await note(`Kontrakten blev også sendt på sms til ${p.phone}.`);
    return undefined;
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    await note(`Sms'en med kontrakten kom ikke af sted (${why}). Kontrakten er sendt på mail.`);
    return `Kontrakten er sendt på mail, men sms'en til ${p.phone} kom ikke af sted: ${why}`;
  }
}
