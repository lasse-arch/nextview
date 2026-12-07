import "server-only";
import { prisma } from "@/lib/db";
import { resendReady, sendResendOnly } from "@/lib/system-mail";
import type { SiteContent } from "./content";
import { domainOf } from "./mail-domain";
import { tourLinkFor } from "./tour-link";
import { fillText, settingsOf, STANDARD_TEXTS, textsOf, TOUR_LINK_NOTICE, policyLine, type FamilyMailKey, type VisitSettings } from "./family-mail-text";

/*
 * The mails to the families who wished to visit a school (Ønsk et besøg):
 * the confirmation when the school confirms a time, a reminder the day
 * before, and a thank-you with the tour the day after. Only for a site where
 * the team has switched them on (Site.familyMails), only through Resend (never
 * a team member's Gmail), and each is noted on the lead (a note of kind
 * "mail"), so the school sees what went out.
 *
 * Sender: the school's own address (Site.mailFrom) once its domain is
 * verified at Resend; until then besoeg@nextview360.dk in the school's name.
 * Answers always go to the school (replyTo, else the site's own e-mail).
 */

const FALLBACK_FROM = "besoeg@nextview360.dk";
const PLAIN = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const TZ = "Europe/Copenhagen";

type SiteForMail = { id: string; name: string; familyMails: boolean; mailFrom: string | null; mailDomainStatus: string | null; mailTexts: unknown; visitSettings: unknown; liveVersion: number | null };

export type Sender = { fromName: string; fromAddress: string; replyTo: string | null; own: boolean };

async function liveContentOf(site: { id: string; liveVersion: number | null }) {
  if (!site.liveVersion) return null;
  const v = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: site.id, number: site.liveVersion } }, select: { content: true } });
  return (v?.content as unknown as SiteContent | null) ?? null;
}
async function businessOf(site: { id: string; liveVersion: number | null }) {
  return (await liveContentOf(site))?.business ?? null;
}

/** The live site's privacy policy (the page with the policy block, else the one every site gets), or null. */
async function policyUrlOf(site: { id: string; liveVersion: number | null }): Promise<string | null> {
  const c = await liveContentOf(site);
  if (!c?.domain) return null;
  const own = c.pages.find((p) => p.blocks.some((b) => b.type === "privacy"));
  return `https://${c.domain}/${own ? own.slug : "privatlivspolitik"}`;
}

/** The policy address the thank-you mail links to, for the mail editors' preview. */
export async function policyUrlForSite(siteId: string): Promise<string | null> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, liveVersion: true } });
  return site ? policyUrlOf(site) : null;
}

/** Who the families' mails come from, and where answers go. */
export function senderOf(site: Pick<SiteForMail, "name" | "mailFrom" | "mailDomainStatus">, settings: VisitSettings, business: { name?: string; email?: string } | null): Sender {
  const own = Boolean(site.mailFrom && PLAIN.test(site.mailFrom) && site.mailDomainStatus === "verified");
  const replyTo = [settings.replyTo, site.mailFrom, business?.email].find((x): x is string => Boolean(x && PLAIN.test(x))) ?? null;
  return { fromName: business?.name || site.name, fromAddress: own ? site.mailFrom! : FALLBACK_FROM, replyTo, own };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The text as simple HTML: escaped, line breaks kept, https links clickable. */
const htmlOf = (text: string) =>
  `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1d1d1f">${esc(text)
    .replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#0071e3">${u}</a>`)
    .replace(/\n/g, "<br>")}</div>`;

export function visitWords(at: Date) {
  return {
    dato: at.toLocaleDateString("da-DK", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).replace(/^(\S+) (\d)/, "$1 den $2"),
    tid: at.toLocaleTimeString("da-DK", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }),
  };
}

export type MailResult = { sent: true } | { sent: false; why: string };

/** Sends one of the mails for a lead (once, for the reminder and the thank-you). Never throws. */
export async function sendFamilyMail(leadId: string, key: FamilyMailKey): Promise<MailResult> {
  try {
    const lead = await prisma.siteLead.findUnique({
      where: { id: leadId },
      select: { id: true, name: true, email: true, visitAt: true, visitHost: true, reminderSentAt: true, thanksSentAt: true, site: { select: { id: true, name: true, familyMails: true, mailFrom: true, mailDomainStatus: true, mailTexts: true, visitSettings: true, liveVersion: true } } },
    });
    if (!lead?.visitAt) return { sent: false, why: "Ingen aftalt tid." };
    const site = lead.site;
    if (!site.familyMails) return { sent: false, why: "Mails til familierne er ikke slået til endnu." };
    if (!resendReady()) return { sent: false, why: "Mail er ikke sat op." };
    if ((key === "paamind" && lead.reminderSentAt) || (key === "tak" && lead.thanksSentAt)) return { sent: false, why: "Allerede sendt." };
    if (!PLAIN.test(lead.email)) return { sent: false, why: "Familiens e-mail ser forkert ud." };
    const settings = settingsOf(site.visitSettings);
    const business = await businessOf(site);
    const sender = senderOf(site, settings, business ?? null);
    if (!sender.replyTo) return { sent: false, why: "Skriv skolens mailadresse under Mails, så familierne kan svare." };
    const text = textsOf(site.mailTexts)[key] ?? STANDARD_TEXTS[key];
    const address = settings.address || (business?.address ? `${business.address.street}, ${business.address.zip} ${business.address.city}` : "");
    const values: Record<string, string> = {
      navn: lead.name,
      skole: sender.fromName,
      ...visitWords(lead.visitAt),
      vært: lead.visitHost || settings.host,
      adresse: address,
      telefon: settings.phone || business?.phone || "",
      parkering: settings.parking,
      program: settings.program,
      // The family's own link (the school sees they opened it), only when the school has a tour.
      link: /^https:\/\//.test(settings.tourUrl) ? tourLinkFor(lead.id) : settings.tourUrl,
    };
    const subject = fillText(text.subject, values).replace(/\n/g, " ");
    const filled = fillText(text.body, values);
    // Whatever the school wrote, a mail with the family's own tour link always says what it does.
    // With the live site's privacy policy (which explains the personal link): a link to it; without one, the line itself.
    const policy = await policyUrlOf(site);
    const body = values.link && filled.includes(values.link) && values.link !== settings.tourUrl ? `${filled}\n\n${policy ? policyLine(policy) : TOUR_LINK_NOTICE}` : filled;
    await sendResendOnly({ to: [lead.email], subject, bodyText: body, bodyHtml: htmlOf(body), fromName: sender.fromName, fromAddress: sender.fromAddress, replyTo: sender.replyTo });
    await prisma.$transaction([
      prisma.siteLeadNote.create({ data: { leadId: lead.id, kind: "mail", text: subject, byName: null, byTeam: false } }),
      ...(key === "paamind" ? [prisma.siteLead.update({ where: { id: lead.id }, data: { reminderSentAt: new Date() } })] : []),
      ...(key === "tak" ? [prisma.siteLead.update({ where: { id: lead.id }, data: { thanksSentAt: new Date() } })] : []),
    ]);
    return { sent: true };
  } catch (err) {
    console.error("[family-mail]", key, err instanceof Error ? err.message : err);
    return { sent: false, why: "Mailen kunne ikke sendes." };
  }
}

/** For the preview where the school words its mails: the sender as the families will see it. */
export async function senderForSite(siteId: string): Promise<Sender | null> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, name: true, mailFrom: true, mailDomainStatus: true, visitSettings: true, liveVersion: true } });
  if (!site) return null;
  return senderOf(site, settingsOf(site.visitSettings), await businessOf(site));
}

export const mailDomainOf = (address: string | null) => (address ? domainOf(address) : "");

const dayThere = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: TZ });

/**
 * The daily run (api/cron/family-mails, in the afternoon): the reminder to families visiting tomorrow, and the
 * thank-you to those who visited yesterday - only on sites with the mails on, only while the lead still stands as
 * a visit (a cancelled one, "Ikke aktuel", gets nothing), each only once.
 */
export async function sendDueFamilyMails() {
  const now = Date.now();
  const tomorrow = dayThere(new Date(now + 86_400_000));
  const yesterday = dayThere(new Date(now - 86_400_000));
  // A wide window in time, then the exact Danish day.
  const leads = await prisma.siteLead.findMany({
    where: { site: { familyMails: true }, visitAt: { gte: new Date(now - 3 * 86_400_000), lte: new Date(now + 3 * 86_400_000) }, status: { in: ["VISIT", "VISITED"] } },
    select: { id: true, visitAt: true, status: true, reminderSentAt: true, thanksSentAt: true },
    take: 2000,
  });
  const out = { reminders: 0, thanks: 0, failed: 0 };
  for (const l of leads) {
    const day = dayThere(l.visitAt!);
    const key: FamilyMailKey | null = day === tomorrow && l.status === "VISIT" && !l.reminderSentAt ? "paamind" : day === yesterday && !l.thanksSentAt ? "tak" : null;
    if (!key) continue;
    const r = await sendFamilyMail(l.id, key);
    if (r.sent) out[key === "paamind" ? "reminders" : "thanks"]++;
    else out.failed++;
  }
  return out;
}
