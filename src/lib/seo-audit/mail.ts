import "server-only";
import { prisma } from "@/lib/db";
import { sendSystemMail } from "@/lib/system-mail";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { WELCOME_MAIL_SENDER } from "@/lib/welcome-mail";
import { logActivity } from "@/lib/activity";
import { seoAuditPdf } from "@/lib/seo-audit/pdf";
import type { Scores } from "@/lib/seo-audit/checks";

/*
 * The analysis sent to the customer: a short mail with the PDF attached and
 * the way to /kunde, where it stays. Sent from info@ (answers go to the
 * member who sent it). The text is approved by Lasse - change it only with his approval.
 * (SEO_AUDIT_MAIL_APPROVED turns sending on.)
 */

export const SEO_AUDIT_MAIL_APPROVED = true;

const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function buildSeoMail(p: { firstName: string | null; host: string; date: Date; total: number; sender: string; portalUrl: string }) {
  const day = p.date.toLocaleDateString("da-DK", { day: "numeric", month: "long", timeZone: "Europe/Copenhagen" });
  const subject = `SEO- og AI-analyse af ${p.host}`;
  const lines = [
    `Hej${p.firstName ? ` ${p.firstName}` : ""}`,
    "",
    `Her er analysen af ${p.host}, som vi lavede ${day}. Den viser, hvordan siden klarer sig på Google, og om den bliver fundet, når kunder spørger AI-assistenter som ChatGPT.`,
    "",
    `Samlet fik siden ${p.total} ud af 100. Det vigtigste at gøre står øverst i rapporten.`,
    "",
    `Rapporten er vedhæftet som PDF. I kan også altid finde den på jeres side hos os: ${p.portalUrl}`,
    "",
    "Ring eller skriv, hvis I vil have hjælp til at rette det.",
    "",
    "Venlig hilsen",
    p.sender,
    "Nextview360",
  ];
  const bodyText = lines.join("\n");
  const bodyHtml = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a">${lines
    .map((l) => (l === "" ? "<br>" : esc(l).replace(esc(p.portalUrl), `<a href="${esc(p.portalUrl)}">${esc(p.portalUrl)}</a>`)))
    .join("<br>")}</div>`;
  return { subject, bodyText, bodyHtml };
}

/** Sends a finished analysis to `to` and shows it in /kunde. Checks are the caller's (the member) - this checks the analysis and the address. */
export async function sendSeoAuditMail(auditId: string, to: string, actor: { id: string; name: string; email: string }): Promise<void> {
  if (!SEO_AUDIT_MAIL_APPROVED) throw new Error("Mailteksten venter på godkendelse. Download PDF'en og send den selv indtil da.");
  const address = to.trim().toLowerCase();
  if (!EMAIL.test(address) || address.length > 200) throw new Error("Skriv en gyldig e-mailadresse.");
  const audit = await prisma.seoAudit.findUnique({ where: { id: auditId }, include: { deal: { select: { id: true, contactName: true } } } });
  if (!audit || audit.status !== "DONE") throw new Error("Analysen er ikke færdig.");
  const file = await seoAuditPdf(audit.id);
  if (!file) throw new Error("PDF'en kunne ikke laves.");
  const mail = buildSeoMail({
    firstName: audit.deal?.contactName?.trim().split(/\s+/)[0] ?? null,
    host: audit.host,
    date: audit.createdAt,
    total: (audit.scores as unknown as Scores | null)?.total ?? 0,
    sender: actor.name,
    portalUrl: `${getAppBaseUrl()}/kunde`,
  });
  const sender = () => prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: WELCOME_MAIL_SENDER } });
  await sendSystemMail(sender, {
    to: [address],
    subject: mail.subject,
    bodyText: mail.bodyText,
    bodyHtml: mail.bodyHtml,
    attachments: [{ filename: file.filename, contentType: "application/pdf", data: file.pdf }],
    fromName: "Nextview360",
    fromAddress: "info@nextview360.dk",
    replyTo: /@nextview360\.dk$/i.test(actor.email) ? actor.email : "info@nextview360.dk",
  });
  const now = new Date();
  await prisma.seoAudit.update({ where: { id: audit.id }, data: { sentAt: now, sentTo: address, sharedAt: audit.sharedAt ?? (audit.dealId ? now : null) } });
  await logActivity({ type: "SEO_AUDIT_SENT", message: `${actor.name} sendte SEO- og AI-analysen af ${audit.host} til kunden`, actorId: actor.id, dealId: audit.dealId });
}
