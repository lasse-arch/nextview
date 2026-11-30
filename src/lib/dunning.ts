import { addDays } from "date-fns";
import { prisma } from "@/lib/db";
import { isDineroConfigured, sendDineroReminder } from "@/lib/dinero";
import { sendSystemMail } from "@/lib/system-mail";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { CONTRACT_SIGNER, parseContractProducts } from "@/lib/contract-template-data";
import { logActivity } from "@/lib/activity";
import { dealName } from "@/lib/labels";

/*
 * Betalingspåmindelser - the fixed procedure when an invoice isn't paid, run automatically every day after the
 * payments have been checked (cron/dinero-invoices):
 *
 *   1. 7 days after the due date: a friendly, personal reminder - from Lasse (CONTRACT_SIGNER), sent through Resend
 *      from his own address with replies to him (his Gmail if Resend isn't set up or fails), and saved on the deal
 *      with an open tracker, so the deal shows if it was opened.
 *   2. 7 days later: Dinero's reminder no. 1 (rykker, with Dinero's reminder fee).
 *   3. 10 days later (Dinero's and renteloven's minimum): Dinero's reminder no. 2.
 *   4. 7 days later: the last personal reminder - pay within 10 days, or the product is closed and it goes to debt
 *      collection (the 10 days make it a valid inkassovarsel).
 *   5. When those 10 days are over: a task for an admin to close the product and send it to debt collection
 *      ("Misligholdt / inkasso" on the deal). Nothing more goes to the customer by itself.
 *
 * Only invoices sent from DUNNING_FROM on - the ones before are in another flow. Never a paid, credited or test invoice,
 * one collected through Betalingsservice (unless the collection failed), one already handed to debt collection, a
 * customer stopped for bankruptcy and the like, or one paused on the deal. Each invoice's step is saved, so a day missed
 * or run twice changes nothing; a customer with several overdue invoices at the same step gets one mail.
 */

/** The two personal mails' words - customer-facing - approved 2026-11-30. */
export const DUNNING_TEXTS_APPROVED = true;
/** Invoices sent from here on are in the flow (switched on 30 Nov 2026 - the ones before are in another flow). */
export const DUNNING_FROM: Date | null = new Date("2026-11-30T17:50:00Z");

const DAY = 86_400_000;
const STEP_WAIT = [7, 7, 10, 7, 10]; // days before step n+1: after the due date, then after the step before.

const fmt = (d: Date, en: boolean) => new Intl.DateTimeFormat(en ? "en-GB" : "da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Copenhagen" }).format(d);
const kr = (n: number, en: boolean) => (en ? `DKK ${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(n)}` : `${new Intl.NumberFormat("da-DK", { maximumFractionDigits: 2 }).format(n)} kr.`);

type Overdue = { number: string | null; amountInclVat: number; dueDate: Date };

function invoiceList(list: Overdue[], en: boolean): string {
  if (list.length === 1) {
    const i = list[0];
    return en
      ? `invoice ${i.number ?? ""} of ${kr(i.amountInclVat, true)} incl. VAT, which was due on ${fmt(i.dueDate, true)}`.replace("invoice  of", "an invoice of")
      : `faktura ${i.number ?? ""} på ${kr(i.amountInclVat, false)} inkl. moms, som forfaldt ${fmt(i.dueDate, false)}`.replace("faktura  på", "en faktura på");
  }
  const lines = list.map((i) => (en ? `- invoice ${i.number ?? ""} of ${kr(i.amountInclVat, true)} incl. VAT, due ${fmt(i.dueDate, true)}` : `- faktura ${i.number ?? ""} på ${kr(i.amountInclVat, false)} inkl. moms, forfaldt ${fmt(i.dueDate, false)}`));
  return (en ? "these invoices:\n\n" : "disse fakturaer:\n\n") + lines.join("\n") + "\n";
}

/** The first, friendly reminder. */
export function firstReminderMail(p: { firstName: string; company: string; invoices: Overdue[]; en: boolean }) {
  const one = p.invoices.length === 1;
  if (p.en)
    return {
      subject: one ? `A friendly reminder about invoice ${p.invoices[0].number ?? ""}`.trim() : "A friendly reminder about your invoices",
      body: `Hi ${p.firstName}

First of all: thank you so much for being a customer of Nextview360. Every day we go to work to help ${p.company} show itself at its very best - so more people want to visit you and choose you. We're really glad to be part of that.

We can see, however, that we haven't yet received payment for ${invoiceList(p.invoices, true)}. We assume it's simply an oversight - it happens to all of us in a busy day.

Would you take a look when you have a moment? You'll find the invoice in the email from us, or just reply to this email and I'll send it again. If you've already paid, please disregard this email - and thank you.

If you have any questions about the invoice, or if the payment is difficult right now, just write or call - and we'll find a solution together.`,
    };
  return {
    subject: one ? `En venlig påmindelse om faktura ${p.invoices[0].number ?? ""}`.trim() : "En venlig påmindelse om jeres fakturaer",
    body: `Hej ${p.firstName}

Først og fremmest: tusind tak, fordi I er kunde hos Nextview360. Vi går på arbejde hver eneste dag for at hjælpe ${p.company} med at vise jer frem fra jeres bedste side - så flere får lyst til at besøge jer og vælge jer. Det er vi rigtig glade for at være en del af.

Vi kan dog se, at vi endnu ikke har modtaget betaling for ${invoiceList(p.invoices, false)}. Vi går ud fra, at det blot er en forglemmelse - det sker for os alle i en travl hverdag.

Vil du være sød at kigge på det, når du har et øjeblik? Du finder fakturaen i mailen fra os, eller du kan bare svare på denne mail, så sender jeg den igen. Har I allerede betalt, så se bort fra denne mail - og tak for det.

Har I spørgsmål til fakturaen, eller passer betalingen dårligt lige nu, så skriv eller ring - så finder vi en løsning sammen.`,
  };
}

/** The last reminder - after Dinero's two: 10 days, then the product is closed and it goes to debt collection. */
export function lastReminderMail(p: { firstName: string; products: string; invoices: Overdue[]; deadline: Date; en: boolean }) {
  const one = p.invoices.length === 1;
  if (p.en)
    return {
      subject: one ? `Important: invoice ${p.invoices[0].number ?? ""} is still unpaid`.replace("invoice  is", "your invoice is") : "Important: your invoices are still unpaid",
      body: `Hi ${p.firstName}

I'm writing again about ${invoiceList(p.invoices, true)}. We've sent a friendly reminder and two reminders from our accounting system, but unfortunately we still haven't received payment - and we haven't heard from you.

That's a shame, because we truly value working with you, and we'd much rather spend our time helping you than chasing payments.

If the payment hasn't been received by ${fmt(p.deadline, true)}, we will unfortunately have to close ${p.products} and pass the matter on to debt collection. That will mean extra costs for you, which we'd very much like to avoid.

If something is wrong - with the invoice, with the product or with the finances right now - please call or write to me as soon as possible, so we can find a solution together before then.`,
    };
  return {
    subject: one ? `Vigtigt: Faktura ${p.invoices[0].number ?? ""} er stadig ikke betalt`.replace("Faktura  er", "Jeres faktura er") : "Vigtigt: Jeres fakturaer er stadig ikke betalt",
    body: `Hej ${p.firstName}

Jeg skriver igen om ${invoiceList(p.invoices, false)}. Vi har sendt en venlig påmindelse og to rykkere fra vores bogføringssystem, men har desværre stadig ikke modtaget betaling - og vi har ikke hørt fra jer.

Det er ærgerligt, for vi sætter stor pris på samarbejdet og vil meget hellere bruge vores tid på at hjælpe jer end på at rykke for betaling.

Er betalingen ikke modtaget senest ${fmt(p.deadline, false)}, bliver vi desværre nødt til at lukke for ${p.products} og sende sagen videre til inkasso. Det vil medføre ekstra omkostninger for jer, og det vil vi meget gerne undgå.

Er der noget i vejen - med fakturaen, med produktet eller med økonomien lige nu - så ring eller skriv til mig hurtigst muligt, så vi kan finde en løsning sammen inden da.`,
  };
}

/** "jeres tour og hjemmeside" - what gets closed, from the contract's products. */
function productsText(contractProducts: unknown, addOns: unknown[], en: boolean): string {
  // The first contract's products and every signed tillægskontrakt's.
  const all = [contractProducts, ...addOns].map(parseContractProducts);
  const names: string[] = [];
  if (all.some((p) => p?.nextviewTour.selected)) names.push(en ? "your virtual tour" : "jeres virtuelle tour");
  if (all.some((p) => p?.hjemmeside.selected)) names.push(en ? "your website" : "jeres hjemmeside");
  if (!names.length) return en ? "your products with us" : "jeres produkter hos os";
  return names.join(en ? " and " : " og ");
}

const STOPPED_NO_REMINDERS = ["Konkurs", "Lukket/ophørt"];

/** One day's run. Returns what was done (for the cron's log). */
export async function runDunning(now = new Date()): Promise<{ personal: number; dinero: number; tasks: number; failed: number; skipped?: string }> {
  const done = { personal: 0, dinero: 0, tasks: 0, failed: 0 };
  if (!DUNNING_TEXTS_APPROVED || !DUNNING_FROM) return { ...done, skipped: "Betalingspåmindelser er ikke slået til endnu." };
  if (!(await isDineroConfigured())) return { ...done, skipped: "Dinero er ikke sat op." };

  const invoices = await prisma.invoice.findMany({
    where: {
      paidAt: null,
      creditedFull: false,
      debtCollectionAt: null,
      status: { in: ["DRAFT_CREATED", "SENT_MANUALLY"] },
      dineroInvoiceGuid: { not: null },
      sentAt: { gte: DUNNING_FROM },
      dueDate: { lte: new Date(now.getTime() - STEP_WAIT[0] * DAY) },
      dunningStep: { lt: 5 },
      deal: { dunningPaused: false },
    },
    include: {
      bsCollection: { select: { status: true } },
      deal: { select: { id: true, companyName: true, displayName: true, contactName: true, contactEmail: true, invoiceEmail: true, eanNumber: true, ownerId: true, churnedAt: true, stopReason: true, contractProducts: true, addOns: { where: { contractStatus: "SIGNED" }, select: { products: true } } } },
    },
    orderBy: { dueDate: "asc" },
  });

  // What step is due today for each invoice.
  const due = invoices
    .filter((inv) => !inv.dineroInvoiceGuid!.startsWith("TEST-"))
    .filter((inv) => !(inv.deal.churnedAt && STOPPED_NO_REMINDERS.includes(inv.deal.stopReason ?? "")))
    // Collected through Betalingsservice: only when that failed.
    .filter((inv) => !inv.collectViaBs || ["REJECTED", "CANCELLED", "CHARGED_BACK"].includes(inv.bsCollection?.status ?? ""))
    .filter((inv) => {
      const from = inv.dunningStep === 0 ? inv.dueDate! : inv.dunningAt ?? inv.dueDate!;
      return from.getTime() + STEP_WAIT[inv.dunningStep] * DAY <= now.getTime();
    });

  // Steps 1 and 4 are mails per customer; 2 and 3 Dinero's reminders per invoice; 5 a task per customer.
  const byDealStep = new Map<string, typeof due>();
  for (const inv of due) {
    if (inv.dunningStep === 1 || inv.dunningStep === 2) {
      try {
        const r = await sendDineroReminder(inv.dineroInvoiceGuid!, { withFee: true, receiverEmail: inv.deal.invoiceEmail || inv.deal.contactEmail, eanNumber: inv.deal.eanNumber, attPerson: inv.deal.contactName });
        await prisma.invoice.update({ where: { id: inv.id }, data: { dunningStep: inv.dunningStep + 1, dunningAt: now, dunningError: null } });
        await prisma.note.create({ data: { dealId: inv.deal.id, authorId: inv.deal.ownerId, kind: "MANUAL", body: `Rykker ${inv.dunningStep}${r.number ? ` (nr. ${r.number})` : ""} sendt fra Dinero for faktura ${inv.dineroInvoiceNumber ?? ""}.${r.isTest ? " (Testtilstand - intet sendt.)" : ""}` } });
        done.dinero++;
      } catch (err) {
        await prisma.invoice.update({ where: { id: inv.id }, data: { dunningError: err instanceof Error ? err.message.slice(0, 500) : "Ukendt fejl" } });
        done.failed++;
      }
      continue;
    }
    const key = `${inv.deal.id}|${inv.dunningStep}`;
    byDealStep.set(key, [...(byDealStep.get(key) ?? []), inv]);
  }

  for (const [key, group] of byDealStep) {
    const step = Number(key.split("|")[1]);
    const deal = group[0].deal;
    const ids = group.map((g) => g.id);
    if (step === 4) {
      // The deadline in the last reminder is over: an admin decides - close and send to debt collection.
      const admin = await prisma.user.findFirst({ where: { email: CONTRACT_SIGNER.email, disabledAt: null } });
      await prisma.task.create({
        data: {
          title: `Betaling udeblevet: luk og send ${dealName(deal)} til inkasso`,
          description: `Fristen i den sidste påmindelse er overskredet for faktura ${group.map((g) => g.dineroInvoiceNumber ?? "").join(", ")}. Tjek betalingen, og brug "Meld konkurs/stoppet" → "Misligholdt / inkasso" på dealen.`,
          createdById: admin?.id ?? deal.ownerId,
          assigneeId: admin?.id ?? null,
          dealId: deal.id,
          dueDate: now,
        },
      });
      await prisma.invoice.updateMany({ where: { id: { in: ids } }, data: { dunningStep: 5, dunningAt: now, dunningError: null } });
      await logActivity({ type: "DEAL_PAYMENT_OVERDUE", message: `${dealName(deal)} har ikke betalt efter sidste påmindelse - klar til inkasso`, dealId: deal.id }).catch(() => {});
      done.tasks++;
      continue;
    }

    // A personal mail, always from Lasse's own Gmail (CONTRACT_SIGNER) - with a tracking id, so the deal shows if it's opened.
    const en = parseContractProducts(deal.contractProducts)?.language === "en";
    const firstName = (deal.contactName ?? "").trim().split(/\s+/)[0] || (en ? "there" : "");
    const list: Overdue[] = group.map((g) => ({ number: g.dineroInvoiceNumber, amountInclVat: Math.round(g.amount * 1.25 * 100) / 100, dueDate: g.dueDate! }));
    const mail =
      step === 0
        ? firstReminderMail({ firstName, company: deal.displayName || deal.companyName, invoices: list, en })
        : lastReminderMail({ firstName, products: productsText(deal.contractProducts, deal.addOns.map((a) => a.products), en), invoices: list, deadline: addDays(now, 10), en });
    const to = deal.invoiceEmail || deal.contactEmail;
    const trackingId = crypto.randomUUID();
    const sent = to ? await sendReminderMail(deal.id, to, mail, en, trackingId) : { ok: false as const, error: "Kunden har ingen e-mail." };
    if (sent.ok) {
      await prisma.invoice.updateMany({
        where: { id: { in: ids } },
        data: { dunningStep: step + 1, dunningAt: now, dunningError: null, ...(step === 0 ? { dunningFirstMailId: trackingId } : { dunningLastMailId: trackingId }) },
      });
      done.personal++;
    } else {
      await prisma.invoice.updateMany({ where: { id: { in: ids } }, data: { dunningError: `${step === 0 ? "Første" : "Sidste"} påmindelse kunne ikke sendes: ${sent.error}`.slice(0, 500) } });
      done.failed++;
    }
  }
  return done;
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A personal reminder from Lasse: through Resend from his own address, replies to him (his Gmail when Resend isn't set
 * up or fails), signed with his name and phone, with an open tracker - and saved on the deal's mails like one he wrote.
 */
async function sendReminderMail(dealId: string, to: string, mail: { subject: string; body: string }, en: boolean, trackingId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const lasse = await prisma.user.findFirst({ where: { email: CONTRACT_SIGNER.email }, select: { phone: true, emailAccounts: { where: { provider: "GOOGLE" }, take: 1 } } });
    const sign = [en ? "Best regards" : "Med venlig hilsen", CONTRACT_SIGNER.name, "Nextview360", lasse?.phone ? `${en ? "Phone" : "Tlf"}: ${lasse.phone}` : null].filter(Boolean) as string[];
    const bodyText = `${mail.body}\n\n${sign.join("\n")}`;
    const pixel = `<img src="${getAppBaseUrl()}/api/track/email-open/${trackingId}" width="1" height="1" style="display:none" alt="" />`;
    const bodyHtml =
      mail.body
        .split(/\n{2,}/)
        .map((para) => `<p>${escapeHtml(para).replace(/\n/g, "<br>")}</p>`)
        .join("") + `<p>${escapeHtml(sign[0])}<br><b>${escapeHtml(sign[1])}</b>${sign.slice(2).map((l) => `<br>${escapeHtml(l)}`).join("")}</p>${pixel}`;
    const r = await sendSystemMail(lasse?.emailAccounts[0] ?? null, {
      to: [to],
      subject: mail.subject,
      bodyText,
      bodyHtml,
      fromName: `${CONTRACT_SIGNER.name} - Nextview360`,
      fromAddress: CONTRACT_SIGNER.email,
      replyTo: CONTRACT_SIGNER.email,
    });
    await prisma.emailMessage.create({
      data: { dealId, provider: "GOOGLE", messageId: r.via === "resend" ? `resend:${r.id}` : r.id, direction: "OUTBOUND", fromAddress: CONTRACT_SIGNER.email, toAddresses: to, subject: mail.subject, bodyText, sentAt: new Date(), trackingId },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** The step as a short label for the deal page. */
export function dunningLabel(step: number): string | null {
  return ["", "Påmindelse sendt", "Rykker 1 sendt", "Rykker 2 sendt", "Sidste påmindelse sendt", "Klar til inkasso"][step] || null;
}

