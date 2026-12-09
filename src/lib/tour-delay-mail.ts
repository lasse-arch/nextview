import "server-only";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { dealName } from "@/lib/labels";
import { parseContractProducts } from "@/lib/contract-template-data";
import { resendReady, sendSystemMail } from "@/lib/system-mail";
import { WELCOME_MAIL_SENDER } from "@/lib/welcome-mail";
import { needsFilming } from "@/lib/filming-needed";

/*
 * Two weeks after the filming without a tour delivered (no tour of the deal sent for review, the deal not in
 * Gennemgang or Live): a short mail from Lasse - we're working hard to finish your tour, and we're sorry it takes
 * longer. Sent once per deal (a SystemMail "tour_delay"), and only for filmings whose two weeks run out from
 * the day it was switched on (FROM) - never to the ones that were late already. Not when the deal is lost or
 * churned, has no contact e-mail, or has nothing to film.
 *
 * ON stays false until Lasse has approved the text ("godkendt").
 */

export const TOUR_DELAY_MAIL_ON = false;
const KIND = "tour_delay";
const DAYS = 14;
/** The rule starts 2026-12-09: filmings whose 14 days end on or after that day. */
const FROM = new Date("2026-11-25T00:00:00+01:00");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TEXT = {
  da: {
    subject: "Jeres tour er på vej",
    hello: (n: string | null) => (n ? `Hej ${n},` : "Hej,"),
    body: [
      "Vi vil gerne give jer en status på jeres tour.",
      "Vi arbejder hårdt på at gøre den færdig, så den bliver så god som muligt. Det tager lidt længere tid, end vi havde regnet med, og det beklager vi.",
      "Så snart touren er klar, sender vi jer et link, så I kan se den igennem, før den kommer ud.",
      "Har I spørgsmål imens, er I altid velkomne til at skrive eller ringe.",
    ],
    regards: "Med venlig hilsen",
    auto: "Denne mail er sendt automatisk. Men I skriver direkte til mig, når I svarer, og jeg læser selvfølgelig jeres svar.",
  },
  en: {
    subject: "Your tour is on its way",
    hello: (n: string | null) => (n ? `Hi ${n},` : "Hi,"),
    body: [
      "We'd like to give you an update on your tour.",
      "We're working hard to finish it and make it as good as possible. It's taking a little longer than we expected, and we're sorry about that.",
      "As soon as the tour is ready, we'll send you a link so you can look through it before it goes out.",
      "If you have any questions in the meantime, you're always welcome to write or call.",
    ],
    regards: "Best regards",
    auto: "This e-mail was sent automatically. But when you reply, it comes straight to me, and of course I read your reply.",
  },
};
const SIGNATURE = ["Lasse Larsen", "Nextview360", "Tlf: 23 27 07 86"];

export function buildTourDelayMail(input: { contactName: string | null; language: "da" | "en" }) {
  const t = TEXT[input.language];
  const first = input.contactName?.trim().split(/\s+/)[0] || null;
  const bodyText = [t.hello(first), "", ...t.body.flatMap((x) => [x, ""]), t.regards, ...SIGNATURE, "", t.auto].join("\n");
  const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;
  const bodyHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1d2a30;max-width:600px">
${p(esc(t.hello(first)))}
${t.body.map((x) => p(esc(x))).join("\n")}
<p style="margin:0 0 18px">${esc(t.regards)}<br>${SIGNATURE.map(esc).join("<br>")}</p>
<p style="margin:0;font-size:12.5px;color:#7a8a90"><i>${esc(t.auto)}</i></p>
</div>`;
  return { subject: t.subject, bodyText, bodyHtml };
}

/** The deals due: filmed 14 days ago or more (from FROM on), no tour sent for review, not delivered, not sent before. */
export async function dueTourDelays(now = new Date()) {
  return prisma.deal
    .findMany({
      where: {
        filmedAt: { lte: new Date(now.getTime() - DAYS * 86_400_000), gte: FROM },
        stage: { notIn: ["LOST", "REVIEW", "LIVE"] },
        liveAt: null,
        churnedAt: null,
        contactEmail: { not: null },
        tours: { none: { reviewSentAt: { not: null } } },
        systemMails: { none: { kind: KIND, error: null } },
      },
      select: { id: true, ownerId: true, companyName: true, displayName: true, contactEmail: true, contactName: true, contractProducts: true, items: { select: { productType: true } } },
      take: 50,
    })
    .then((deals) => deals.filter((d) => needsFilming(d.contractProducts, d.items)).slice(0, 20));
}

/** Sends the mails that are due. Returns how many went out (0 while the text isn't approved). */
export async function sendDueTourDelays(): Promise<number> {
  if (!TOUR_DELAY_MAIL_ON) return 0;
  const deals = await dueTourDelays();
  if (!deals.length) return 0;
  const account = await prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: WELCOME_MAIL_SENDER } });
  if (!account && !resendReady()) return 0;
  let sent = 0;
  for (const d of deals) {
    const to = d.contactEmail!.trim();
    if (!EMAIL.test(to)) continue;
    const mail = buildTourDelayMail({ contactName: d.contactName, language: parseContractProducts(d.contractProducts)?.language === "en" ? "en" : "da" });
    // Claimed first (a row of its own), so two runs at once never send it twice.
    const row = await prisma.systemMail.create({ data: { dealId: d.id, kind: KIND, to, subject: mail.subject } });
    const [others, failed] = await Promise.all([
      prisma.systemMail.count({ where: { dealId: d.id, kind: KIND, error: null, id: { not: row.id }, sentAt: { lte: row.sentAt } } }),
      prisma.systemMail.count({ where: { dealId: d.id, kind: KIND, error: { not: null } } }),
    ]);
    if (others || failed >= 3) {
      await prisma.systemMail.delete({ where: { id: row.id } }).catch(() => {});
      continue;
    }
    try {
      await sendSystemMail(account, { to: [to], subject: mail.subject, bodyText: mail.bodyText, bodyHtml: mail.bodyHtml, fromName: "Lasse - Nextview360", fromAddress: WELCOME_MAIL_SENDER, replyTo: WELCOME_MAIL_SENDER });
    } catch (err) {
      await prisma.systemMail.update({ where: { id: row.id }, data: { error: (err instanceof Error ? err.message : String(err)).slice(0, 300) } }).catch(() => {});
      continue;
    }
    await prisma.note.create({ data: { dealId: d.id, authorId: d.ownerId, kind: "MANUAL", body: `Automatisk mail sendt til ${to}: touren er ikke afleveret 2 uger efter optagelsen - vi arbejder på den og beklager forsinkelsen.` } }).catch(() => {});
    await logActivity({ type: "DEAL_UPDATED", message: `Mail om forsinket tour sendt til ${to}: ${dealName(d)}`, dealId: d.id }).catch(() => {});
    sent++;
  }
  return sent;
}
