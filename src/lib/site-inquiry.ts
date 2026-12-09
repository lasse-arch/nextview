import "server-only";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { buildDealEmailAddress } from "@/lib/email-address";
import { sendSystemMail } from "@/lib/system-mail";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { COMPANY_MAIL } from "@/lib/contract-template-data";
import { ringBell } from "@/lib/team-notifications";

/*
 * The contact form on nextview360.dk (today's site from website/, and our own
 * site on the engine - lib/sites/web-leads.ts): every message becomes a lead
 * in Leadindbakken under "Fra hjemmesiden", with the message as a note, the
 * admins get a note in the bell and an e-mail, and an admin gives it to a
 * seller (assignWebLead). The message itself is always kept (SiteInquiry /
 * SiteLead), even if making the lead or the e-mail fails.
 *
 * What a visitor typed is untrusted: it only lands in text fields and never
 * changes an existing deal - when the address is already in Arpo, the message
 * is added there as a note (and a lead marked Tabt in Leadindbakken opens
 * again), nothing else.
 */

export type Inquiry = { name: string; company?: string; email: string; phone?: string; interest?: string; message?: string; page?: string };

/** Notes made from the form start with this - Leadindbakken shows the message from them. */
export const WEBSITE_NOTE = "Henvendelse fra kontaktformularen på nextview360.dk";

const MAX_PER_HOUR = 5;
const one = (t: string) => t.replace(/\s+/g, " ").trim();

export async function receiveInquiry(input: Inquiry, ip: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const since = new Date(Date.now() - 3600_000);
  if ((await prisma.siteInquiry.count({ where: { ip, createdAt: { gte: since } } })) >= MAX_PER_HOUR) {
    return { ok: false, status: 429, error: "Du har sendt flere beskeder lige nu - ring gerne på +45 20 91 02 94." };
  }
  const inquiry = await prisma.siteInquiry.create({ data: { ...input, ip } });
  const dealId = await leadFromWebsite(input);
  if (dealId) await prisma.siteInquiry.update({ where: { id: inquiry.id }, data: { dealId } });
  return { ok: true };
}

/** Makes (or finds) the lead for a message from our website. Returns its deal id - or null; never throws. */
export async function leadFromWebsite(input: Inquiry): Promise<string | null> {
  try {
    const who = one(input.company ? `${input.name}, ${input.company}` : input.name);
    const what = [input.interest, input.message && one(input.message).slice(0, 140)].filter(Boolean).join(": ");
    const body = [WEBSITE_NOTE, !input.email && input.phone && `Vil ringes op på ${input.phone}`, input.interest && `Interesseret i: ${input.interest}`, input.message && `\n${input.message}`, input.page && `\nSendt fra: ${input.page}`].filter(Boolean).join("\n");

    // The same person again: by e-mail, or - "Bliv ringet op" has no e-mail - by phone number. Neither = always a new lead.
    const phone = (input.phone ?? "").replace(/\s+/g, "");
    const match = input.email ? { contactEmail: { equals: input.email, mode: "insensitive" as const } } : phone.length >= 8 ? { contactPhone: { in: [input.phone!, phone] } } : null;
    const existing = !match ? null : await prisma.deal.findFirst({
      where: match,
      orderBy: { updatedAt: "desc" },
      select: { id: true, companyName: true, displayName: true, ownerId: true, inLeadInbox: true, stage: true, owner: { select: { role: true } } },
    });
    let dealId: string;
    if (existing) {
      dealId = existing.id;
      await prisma.note.create({ data: { dealId, authorId: existing.ownerId, body } });
      // Wrote to us again after being marked Tabt in Leadindbakken: back among the open ones.
      if (existing.inLeadInbox && existing.stage === "LOST") await prisma.deal.update({ where: { id: dealId }, data: { stage: "LEAD" } });
      await logActivity({ type: "DEAL_UPDATED", message: `Ny besked fra hjemmesiden: ${who}`, dealId });
      // Its seller hears about it too, unless they're an admin and get the admins' note below.
      if (existing.owner.role !== "ADMIN") await ringBell({ kind: "lead", title: `Ny besked fra hjemmesiden: ${existing.displayName || existing.companyName}`, text: what || input.email || `Vil ringes op: ${input.phone ?? ""}`, href: `/arpo/deals/${dealId}`, audience: `user:${existing.ownerId}` });
    } else {
      // Held by the first admin until an admin gives it to a seller.
      const holder = await prisma.user.findFirst({ where: { role: "ADMIN", disabledAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } });
      if (!holder) return null; // kept in SiteInquiry/SiteLead - nobody to give the lead to yet
      const deal = await prisma.deal.create({
        data: {
          companyName: one(input.company || input.name).slice(0, 160),
          contactName: one(input.name),
          contactEmail: input.email || null,
          contactPhone: input.phone || null,
          ownerId: holder.id,
          importType: "MANUAL",
          inLeadInbox: true,
          fromWebsiteAt: new Date(),
          notes: { create: { authorId: holder.id, body } },
        },
      });
      dealId = deal.id;
      await prisma.deal.update({ where: { id: dealId }, data: { dealEmailAddress: buildDealEmailAddress(dealId) } });
      await logActivity({ type: "DEAL_CREATED", message: `Ny henvendelse fra hjemmesiden: ${who}`, dealId });
    }
    await ringBell({ kind: "lead", title: `Ny henvendelse fra hjemmesiden: ${who}`, text: what || input.email || `Vil ringes op: ${input.phone ?? ""}`, href: existing ? `/arpo/deals/${dealId}` : "/arpo/leadindbakke?status=web" });
    await notifyAdmins(dealId, input).catch(() => {});
    return dealId;
  } catch (err) {
    console.error("[leadFromWebsite]", err instanceof Error ? err.message : err);
    return null;
  }
}

/** An e-mail to the admins, sent as info@ through an admin's connected Gmail (as for signed contracts). */
async function notifyAdmins(dealId: string, input: Inquiry) {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", disabledAt: null } });
  const accounts = await prisma.emailAccount.findMany({ where: { userId: { in: admins.map((a) => a.id) }, provider: "GOOGLE" } });
  const lines = [
    input.email ? `${input.name}${input.company ? `, ${input.company}` : ""} har skrevet via nextview360.dk.` : `${input.name} vil ringes op (nextview360.dk${input.page ? input.page : ""}).`,
    "",
    input.email ? `E-mail: ${input.email}` : undefined,
    input.phone && `Telefon: ${input.phone}`,
    input.interest && `Interesseret i: ${input.interest}`,
    input.message && `\n${input.message}`,
    "",
    `Se leadet i Arpo: ${getAppBaseUrl()}/arpo/deals/${dealId}`,
  ].filter((l): l is string => typeof l === "string");
  for (const account of accounts.length ? accounts : [null]) {
    try {
      await sendSystemMail(account, {
        to: admins.map((a) => a.email),
        subject: one(input.email ? `Ny henvendelse fra hjemmesiden: ${input.company || input.name}` : `Ring op: ${input.name}, ${input.phone ?? ""}`),
        bodyText: lines.join("\n"),
        fromName: "Nextview360",
        fromAddress: COMPANY_MAIL,
      });
      return;
    } catch {
      // the next admin's account may have the info@ alias set up
    }
  }
}
