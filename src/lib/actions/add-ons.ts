"use server";

import { hasSigned } from "@/lib/deal-archive";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { isDocuSealConfigured, createAndSendSubmission, cancelDocuSealSubmission } from "@/lib/docuseal";
import { sendContractSms } from "@/lib/contract-sms";
import { syncContract } from "@/lib/contract-sync";
import { renewalOf, renewalPriceOf, renewalPriceProblem, RENEWAL_TEXT_APPROVED,
  buildContractHtmlData,
  computeMonthlyTotal,
  computeSetupTotal,
  PRODUCT_LABELS,
  CONTRACT_SIGNER,
  tourLocationsProblem,
  type ContractProducts,
} from "@/lib/contract-template-data";
import { buildContractHtml } from "@/lib/contract-html-template";
import { renderContractPdf } from "@/lib/contract-pdf-renderer";
import { logActivity } from "@/lib/activity";
import { dealName } from "@/lib/labels";
import { contactNameProblem } from "@/lib/contact-name";

/*
 * "Tilføj produkt": a tillægskontrakt (ContractAddOn) for a customer whose contract is already signed - e.g. a website
 * on top of their tour. The same contract template with only the added product(s), its own binding, sent through
 * DocuSeal like the first (signed by CONTRACT_SIGNER and the contact person). No new deal: once signed, it's billed on
 * the same customer from the day the product goes live, and the seller gets commission of it as a new sale
 * (docuseal-events.ts, invoice-service.ts, commission-service.ts). Team members with sales access only (requireUser);
 * what changes money afterwards (live date, end) is the deal's seller or an admin.
 */

type Result = { ok: true } | { ok: false; error: string };
const fail = (err: unknown, fallback: string): { ok: false; error: string } => ({ ok: false, error: err instanceof Error ? err.message : fallback });
const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** `replaces`: "Ret og send igen" - the unsigned tillægskontrakt this corrects (withdrawn like any waiting one, and said so in a note). */
export async function buildAndSendAddOn(dealId: string, products: ContractProducts, replaces?: string): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  try {
    const sender = await requireUser();
    if (!(await isDocuSealConfigured())) throw new Error("DocuSeal er ikke konfigureret eller er slået fra under Indstillinger.");
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: String(dealId) }, include: { owner: true } });
    if (!hasSigned(deal)) throw new Error("Et produkt kan tilføjes, når kundens første kontrakt er underskrevet. Send den almindelige kontrakt først.");
    if (deal.churnedAt) throw new Error("Kunden er stoppet - genaktivér dealen først.");
    if (!deal.cvrNumber) throw new Error("Udfyld CVR-nummer før kontrakten kan sendes.");
    const nameProblem = contactNameProblem(deal.contactName);
    if (nameProblem || !deal.contactName) throw new Error(nameProblem ?? "Dealen mangler et kontaktpersonnavn.");
    if (!deal.contactEmail) throw new Error("Dealen mangler en kontakt-e-mail.");
    if (!deal.contactPhone) throw new Error("Dealen mangler et telefonnummer.");

    const selectedKeys = (Object.keys(PRODUCT_LABELS) as (keyof typeof PRODUCT_LABELS)[]).filter((key) => products[key]?.selected);
    if (selectedKeys.length === 0) throw new Error("Vælg det produkt, der skal tilføjes.");
    const locationsProblem = tourLocationsProblem(products);
    if (locationsProblem) throw new Error(locationsProblem);
    if (!products.bindingMonths || products.bindingMonths <= 0 || products.bindingMonths > 120) throw new Error("Angiv en gyldig bindingsperiode.");
    if (products.renewalMonths != null && (!Number.isInteger(products.renewalMonths) || products.renewalMonths <= 0 || products.renewalMonths > 120)) throw new Error("Angiv en gyldig forlængelse (1-120 måneder).");
    if (renewalOf(products) && !RENEWAL_TEXT_APPROVED) throw new Error("Teksten om en forlængelse, der er kortere end bindingen, venter på godkendelse - send med samme forlængelse som bindingen indtil da.");
    const renewalPriceErr = renewalPriceProblem(products);
    if (renewalPriceErr) throw new Error(renewalPriceErr);
    if (products.autoRenew !== false && (!products.noticeMonths || products.noticeMonths <= 0 || products.noticeMonths > 36)) throw new Error("Angiv et gyldigt opsigelsesvarsel.");
    const monthly = computeMonthlyTotal(products);
    const setup = computeSetupTotal(products);
    if (monthly < 0 || setup < 0) throw new Error("Priserne kan ikke være negative.");

    // Only one add-on waiting for a signature at a time - an older unsigned one is withdrawn first.
    const waiting = await prisma.contractAddOn.findMany({ where: { dealId: deal.id, contractStatus: { in: ["SENT", "VIEWED"] } } });
    // Correcting one: only the deal's seller, the one who sent it, or an admin (as for withdrawing it).
    const corrected = replaces ? waiting.find((w) => w.id === String(replaces)) : undefined;
    if (replaces && !corrected) throw new Error("Tillægskontrakten, du retter, er ikke længere sendt - den er måske underskrevet eller trukket tilbage.");
    if (corrected && sender.role !== "ADMIN" && sender.id !== deal.ownerId && sender.id !== corrected.sentById) throw new Error("Kun dealens sælger, den der sendte den, eller en admin kan rette den.");
    for (const w of waiting) {
      if (w.docusealSubmissionId) await cancelDocuSealSubmission(w.docusealSubmissionId).catch(() => {});
      await prisma.contractAddOn.delete({ where: { id: w.id } });
    }
    if (corrected) await prisma.note.create({ data: { dealId: deal.id, authorId: sender.id, kind: "MANUAL", body: `Tillægskontrakten (${corrected.soldProduct}) blev rettet og sendt igen af ${sender.name}. Den gamle er trukket tilbage.` } });

    const sellerFullName = [sender.name, sender.lastName].filter(Boolean).join(" ");
    const htmlData = buildContractHtmlData(
      {
        companyName: deal.companyName,
        displayName: deal.displayName,
        cvrNumber: deal.cvrNumber,
        contactName: deal.contactName,
        contactEmail: deal.contactEmail,
        contactPhone: deal.contactPhone,
        address: deal.address,
        owner: { name: sellerFullName, email: sender.email, phone: sender.phone },
      },
      products
    );
    const pdfBuffer = await renderContractPdf(buildContractHtml(htmlData, products.language));
    const soldProduct = selectedKeys.map((key) => PRODUCT_LABELS[key]).join(", ");
    const documentName = `Nextview360 x ${deal.displayName || deal.companyName} - ${soldProduct}`;
    const submission = await createAndSendSubmission({
      fileName: `${documentName}.pdf`,
      fileBuffer: pdfBuffer,
      documentName,
      submitters: [
        { role: "Company", name: CONTRACT_SIGNER.name, email: CONTRACT_SIGNER.email, externalId: "director" },
        { role: "Customer", name: deal.contactName, email: deal.contactEmail, externalId: "customer" },
      ],
      metadata: { dealId: deal.id, addOn: "1" },
    });

    await prisma.contractAddOn.create({
      data: {
        dealId: deal.id,
        products: products as object,
        soldProduct,
        saleAmount: monthly,
        establishmentFee: setup,
        bindingMonths: products.bindingMonths,
        renewalMonths: renewalOf(products),
        renewalAmount: renewalPriceOf(products),
        noticePeriodMonths: products.autoRenew === false ? 0 : products.noticeMonths,
        autoRenew: products.autoRenew !== false,
        establishmentOnApproval: Boolean(products.establishmentOnApproval),
        docusealSubmissionId: String(submission.id),
        contractStatus: "SENT",
        sentById: sender.id,
      },
    });
    const n = (v: number) => new Intl.NumberFormat("da-DK", { maximumFractionDigits: 0 }).format(v);
    await logActivity({
      type: "CONTRACT_SENT",
      message: `${sender.name} sendte en tillægskontrakt til ${dealName(deal)}: ${soldProduct} (Etablering: ${n(setup)}, MRR: ${n(monthly)}, Binding: ${products.bindingMonths} måneder)`,
      actorId: sender.id,
      dealId: deal.id,
    });
    // The same signing link on the contact person's phone (lib/contract-sms.ts).
    const warning = await sendContractSms({
      dealId: deal.id,
      submissionId: String(submission.id),
      contactName: deal.contactName,
      phone: deal.contactPhone,
      seller: sender,
      en: products.language === "en",
    });
    revalidatePath(`/arpo/deals/${deal.id}`);
    return { ok: true, warning };
  } catch (err) {
    return fail(err, "Tillægskontrakten kunne ikke sendes.");
  }
}

/** The add-on, and that the one asking is the deal's seller, the one who sent it, or an admin. */
async function ownAddOn(addOnId: string) {
  const user = await requireUser();
  const addOn = await prisma.contractAddOn.findUniqueOrThrow({ where: { id: String(addOnId) }, include: { deal: { select: { id: true, ownerId: true, companyName: true, displayName: true } } } });
  if (user.role !== "ADMIN" && user.id !== addOn.deal.ownerId && user.id !== addOn.sentById) throw new Error("Kun dealens sælger eller en admin.");
  return { user, addOn };
}

/** Withdraws a sent, not yet signed tillægskontrakt (its signing link stops working). Same "slet" confirmation as a contract. */
export async function withdrawAddOn(addOnId: string, confirmation: string): Promise<Result> {
  try {
    const { user, addOn } = await ownAddOn(addOnId);
    if (confirmation.trim().toLowerCase() !== "slet") throw new Error('Skriv "slet" for at bekræfte.');
    if (addOn.contractStatus === "SIGNED") throw new Error("Tillægskontrakten er underskrevet og kan ikke trækkes tilbage.");
    if (addOn.docusealSubmissionId && (addOn.contractStatus === "SENT" || addOn.contractStatus === "VIEWED")) await cancelDocuSealSubmission(addOn.docusealSubmissionId);
    await prisma.contractAddOn.delete({ where: { id: addOn.id } });
    await prisma.note.create({ data: { dealId: addOn.dealId, authorId: user.id, kind: "MANUAL", body: `Tillægskontrakten (${addOn.soldProduct}) blev trukket tilbage af ${user.name}.` } });
    revalidatePath(`/arpo/deals/${addOn.dealId}`);
    return { ok: true };
  } catch (err) {
    return fail(err, "Tillægskontrakten kunne ikke trækkes tilbage.");
  }
}

/**
 * "Live": the day the added product went live - its monthly price is billed from here, for its binding. Can be moved
 * (or cleared) only while none of its periods has been invoiced yet.
 */
export async function setAddOnLive(addOnId: string, ymd: string | null): Promise<Result> {
  try {
    const { user, addOn } = await ownAddOn(addOnId);
    if (addOn.contractStatus !== "SIGNED") throw new Error("Tillægskontrakten er ikke underskrevet endnu.");
    if (ymd !== null && !isYmd(ymd)) throw new Error("Vælg en dato.");
    const invoiced = await prisma.invoice.count({ where: { addOnId: addOn.id, quarterIndex: { gte: 1 }, status: { notIn: ["PENDING", "FAILED"] } } });
    if (invoiced) throw new Error("Der er allerede faktureret fra live-datoen - den kan ikke flyttes. Skriv til en admin.");
    const liveAt = ymd ? new Date(`${ymd}T00:00:00Z`) : null;
    if (liveAt && addOn.signedAt && liveAt.toISOString().slice(0, 10) < addOn.signedAt.toISOString().slice(0, 10)) throw new Error("Live-datoen kan ikke ligge før underskriften.");
    await prisma.contractAddOn.update({ where: { id: addOn.id }, data: { liveAt } });
    const when = liveAt ? new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(liveAt) : null;
    await prisma.note.create({ data: { dealId: addOn.dealId, authorId: user.id, kind: "MANUAL", body: when ? `${addOn.soldProduct} er live fra ${when} - faktureres derfra i ${addOn.bindingMonths} måneders binding.` : `Live-datoen for ${addOn.soldProduct} er fjernet.` } });
    revalidatePath(`/arpo/deals/${addOn.dealId}`);
    return { ok: true };
  } catch (err) {
    return fail(err, "Live-datoen kunne ikke gemmes.");
  }
}

/** Admin: the add-on stops (opsagt) - billed until and including this day, never past it. Null takes it back. */
export async function setAddOnEnd(addOnId: string, ymd: string | null): Promise<Result> {
  try {
    const { user, addOn } = await ownAddOn(addOnId);
    if (user.role !== "ADMIN") throw new Error("Kun en admin kan stoppe et produkt.");
    if (ymd !== null && !isYmd(ymd)) throw new Error("Vælg en dato.");
    const endDate = ymd ? new Date(`${ymd}T00:00:00Z`) : null;
    await prisma.contractAddOn.update({ where: { id: addOn.id }, data: { endDate } });
    await prisma.note.create({ data: { dealId: addOn.dealId, authorId: user.id, kind: "MANUAL", body: endDate ? `${addOn.soldProduct} stopper ${new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(endDate)} (sat af ${user.name}).` : `${addOn.soldProduct} stopper alligevel ikke (sat af ${user.name}).` } });
    revalidatePath(`/arpo/deals/${addOn.dealId}`);
    return { ok: true };
  } catch (err) {
    return fail(err, "Slutdatoen kunne ikke gemmes.");
  }
}

/** "Tjek status hos DocuSeal" for a tillægskontrakt, when a webhook never arrived. */
export async function checkAddOnStatus(addOnId: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  try {
    const { addOn } = await ownAddOn(addOnId);
    if (!addOn.docusealSubmissionId || (addOn.contractStatus !== "SENT" && addOn.contractStatus !== "VIEWED")) throw new Error("Der er ingen sendt, uunderskrevet tillægskontrakt.");
    const r = await syncContract({ submissionId: addOn.docusealSubmissionId, viewedAt: addOn.viewedAt });
    revalidatePath(`/arpo/deals/${addOn.dealId}`);
    return { ok: true, text: { signed: "Kunden har skrevet under.", declined: "Kunden har afvist tillægskontrakten.", viewed: "Kunden har åbnet den, men ikke skrevet under endnu.", unchanged: "Ikke underskrevet endnu." }[r] };
  } catch (err) {
    return fail(err, "Status kunne ikke hentes.");
  }
}
