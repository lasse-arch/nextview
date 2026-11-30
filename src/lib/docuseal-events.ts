/*
 * What a DocuSeal event does to a contract - a deal's or a standalone one:
 * opened, signed (status, "Ydelser" lines, tasks, commission, the signed mail,
 * Drive), declined, expired. Used by the webhook and by the status check that
 * asks DocuSeal itself (contract-sync.ts) when a webhook never arrived.
 */
import { prisma } from "@/lib/db";
import { downloadCompletedPdf } from "@/lib/docuseal";
import { checkPdf, saveContract } from "@/lib/hr-documents";
import { recalcAddOnCommission, recalcCommission } from "@/lib/commission-service";
import { sendContractSignedNotification } from "@/lib/notification-service";
import {
  contractProductsToDealItems,
  type ContractProducts,
} from "@/lib/contract-template-data";
import {
  archiveSignedContractToDrive,
  findArchivingGoogleAccount,
} from "@/lib/contract-drive-archive";
import {
  findOrCreateContractsFolder,
  uploadPdfToDrive,
} from "@/lib/google-drive";
import { isIntegrationEnabled } from "@/lib/integration-settings";
import {
  createDeliveryTasksForSignedContract,
  completeContractFollowUpTasks,
} from "@/lib/task-automation";
import { logActivity } from "@/lib/activity";
import { dealName } from "@/lib/labels";
import { EAN_FIELD, INVOICE_EMAIL_FIELD } from "@/lib/contract-html-template";
import { normalizeEanNumber } from "@/lib/ean";

type DocuSealFieldValue = { field?: string; value?: unknown };

export type DocuSealEvent = {
  event_type?: string;
  timestamp?: string;
  data?: {
    external_id?: string;
    status?: string;
    submission?: { id?: number };
    submission_id?: number;
    /** form.completed: what this submitter filled in. */
    values?: DocuSealFieldValue[];
    /** submission.completed: every submitter, with their values. */
    submitters?: { external_id?: string; values?: DocuSealFieldValue[] }[];
  };
};

/** The invoice e-mail the customer typed into the contract, if any. */
function invoiceEmailFromPayload(payload: DocuSealEvent): string | null {
  const values =
    payload.data?.values ??
    payload.data?.submitters?.find((s) => s.external_id === "customer")
      ?.values ??
    [];
  const raw = values.find((v) => v.field === INVOICE_EMAIL_FIELD)?.value;
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/**
 * The EAN number the customer typed into the contract (optional): the clean
 * 13 digits when valid, "invalid" with what was typed when not, null when empty.
 */
function eanFromPayload(payload: DocuSealEvent): { ean: string } | { invalid: string } | null {
  const values =
    payload.data?.values ??
    payload.data?.submitters?.find((s) => s.external_id === "customer")
      ?.values ??
    [];
  const raw = values.find((v) => v.field === EAN_FIELD)?.value;
  const typed = typeof raw === "string" ? raw.trim().slice(0, 40) : "";
  if (!typed) return null;
  try {
    const ean = normalizeEanNumber(typed);
    return ean ? { ean } : null;
  } catch {
    return { invalid: typed };
  }
}

/**
 * A standalone contract (see standalone-contracts.ts) has no Deal to attach
 * ContractEvent history or run deal-only side effects (commission, "Ydelser"
 * lines, the signed-notification email) to yet - those all happen once it's
 * linked to one instead. This just keeps its own status/dates current and,
 * once fully signed, files it into Drive under its company name.
 */
async function handleStandaloneEvent(
  contract: {
    id: string;
    companyName: string;
    displayName: string | null;
    contractViewedAt: Date | null;
    contractSignedAt: Date | null;
    docusealSubmissionId: string | null;
  },
  type: string,
  isCustomer: boolean,
  changedAt: Date,
) {
  // In the activity feed too, like a deal's contract (the first open and the signature) - just without a deal to link to.
  const name = contract.displayName || contract.companyName;
  if (type === "form.viewed") {
    if (isCustomer && !contract.contractViewedAt) {
      await prisma.standaloneContract.update({
        where: { id: contract.id },
        data: { contractStatus: "VIEWED", contractViewedAt: changedAt },
      });
      await logActivity({ type: "CONTRACT_VIEWED", message: `${name} åbnede kontrakten (uden deal)` });
    }
  } else if (
    (type === "form.completed" && isCustomer) ||
    type === "submission.completed"
  ) {
    if (!contract.contractSignedAt) {
      await prisma.standaloneContract.update({
        where: { id: contract.id },
        data: { contractStatus: "SIGNED", contractSignedAt: changedAt },
      });
      await logActivity({ type: "CONTRACT_SIGNED", message: `${name} underskrev kontrakten (uden deal)` });
    }
    if (type === "submission.completed") {
      try {
        if (
          (await isIntegrationEnabled("GOOGLE_DRIVE")) &&
          contract.docusealSubmissionId
        ) {
          const account = await findArchivingGoogleAccount();
          if (account) {
            const pdf = await downloadCompletedPdf(
              contract.docusealSubmissionId,
            );
            const folderId = await findOrCreateContractsFolder(account);
            const fileName = `${contract.displayName || contract.companyName} - underskrevet kontrakt.pdf`;
            await uploadPdfToDrive(
              account,
              folderId,
              fileName,
              Buffer.from(pdf),
            );
          }
        }
      } catch (err) {
        console.error(
          `Google Drev-arkivering fejlede for standalone-kontrakt ${contract.id}:`,
          err,
        );
      }
    }
  } else if (type === "form.declined") {
    await prisma.standaloneContract.update({
      where: { id: contract.id },
      data: { contractStatus: "DECLINED" },
    });
  } else if (type === "submission.expired" || type === "submission.archived") {
    await prisma.standaloneContract.update({
      where: { id: contract.id },
      data: { contractStatus: "VOIDED" },
    });
  }
}

/**
 * A tillægskontrakt (ContractAddOn, see actions/add-ons.ts): opened, signed (its products into "Ydelser", delivery
 * tasks, commission as a new sale, a note and the feed), declined, expired. Billing starts once it's set live.
 */
async function handleAddOnEvent(
  addOn: { id: string; dealId: string; soldProduct: string; products: unknown; viewedAt: Date | null; signedAt: Date | null; sentById: string },
  type: string,
  isCustomer: boolean,
  changedAt: Date,
) {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: addOn.dealId }, select: { id: true, companyName: true, displayName: true, ownerId: true } });
  if (type === "form.viewed") {
    if (isCustomer && !addOn.viewedAt) {
      await prisma.contractAddOn.update({ where: { id: addOn.id }, data: { contractStatus: "VIEWED", viewedAt: changedAt } });
      await logActivity({ type: "CONTRACT_VIEWED", message: `${dealName(deal)} åbnede tillægskontrakten (${addOn.soldProduct})`, dealId: deal.id });
    }
  } else if ((type === "form.completed" && isCustomer) || type === "submission.completed") {
    // Claimed once - the webhook comes both when the customer signs and when the whole contract is done.
    const claimed = await prisma.contractAddOn.updateMany({ where: { id: addOn.id, signedAt: null }, data: { contractStatus: "SIGNED", signedAt: changedAt } });
    if (claimed.count !== 1) return;
    const products = addOn.products as ContractProducts;
    const items = contractProductsToDealItems(products);
    if (items.length > 0) await prisma.dealItem.createMany({ data: items.map((item) => ({ ...item, dealId: deal.id })) });
    await createDeliveryTasksForSignedContract(deal.id, deal.ownerId, products);
    await prisma.note.create({ data: { dealId: deal.id, authorId: addOn.sentById, kind: "MANUAL", body: `Tillægskontrakten er underskrevet: ${addOn.soldProduct}. Sæt produktet live på dealen, når det er leveret - så faktureres det derfra.` } });
    await logActivity({ type: "CONTRACT_SIGNED", message: `${dealName(deal)} underskrev tillægskontrakten (${addOn.soldProduct})`, dealId: deal.id });
    await recalcAddOnCommission(addOn.id);
  } else if (type === "form.declined") {
    await prisma.contractAddOn.update({ where: { id: addOn.id }, data: { contractStatus: "DECLINED" } });
  } else if ((type === "submission.expired" || type === "submission.archived") && !addOn.signedAt) {
    await prisma.contractAddOn.update({ where: { id: addOn.id }, data: { contractStatus: "VOIDED" } });
  }
}

export async function handleDocuSealEvent(
  payload: DocuSealEvent,
): Promise<void> {
  const type = payload.event_type;
  const submissionId =
    payload.data?.submission?.id ?? payload.data?.submission_id;
  if (!type || !submissionId) return;

  const isCustomer = payload.data?.external_id === "customer";
  const changedAt = payload.timestamp
    ? new Date(payload.timestamp)
    : new Date();

  const deal = await prisma.deal.findUnique({
    where: { docusealSubmissionId: String(submissionId) },
  });
  if (!deal) {
    const addOn = await prisma.contractAddOn.findUnique({ where: { docusealSubmissionId: String(submissionId) } });
    if (addOn) {
      await handleAddOnEvent(addOn, type, isCustomer, changedAt);
      return;
    }
    const standalone = await prisma.standaloneContract.findUnique({
      where: { docusealSubmissionId: String(submissionId) },
    });
    if (standalone) {
      await handleStandaloneEvent(standalone, type, isCustomer, changedAt);
      return;
    }
    // An employment contract (HR): opened, and signed by both - then the start checklist's contract step is done.
    const employee = await prisma.employee.findUnique({ where: { contractSubmissionId: String(submissionId) } });
    if (employee) {
      const byEmployee = payload.data?.external_id === "employee";
      if (type === "form.viewed" && byEmployee && !employee.contractViewedAt)
        await prisma.employee.update({ where: { id: employee.id }, data: { contractViewedAt: changedAt } });
      if (type === "submission.completed" && !employee.contractSignedAt) {
        await prisma.employee.update({ where: { id: employee.id }, data: { contractSignedAt: changedAt } });
        await prisma.hrTask.updateMany({ where: { employeeId: employee.id, phase: "start", label: { startsWith: "Ansættelseskontrakt" }, doneAt: null }, data: { doneAt: changedAt } });
        // The signed PDF is kept with the employee (and in Drev) - not only DocuSeal's copy.
        try {
          const u = await prisma.user.findUniqueOrThrow({ where: { id: employee.userId }, select: { name: true, lastName: true } });
          const pdf = Buffer.from(await downloadCompletedPdf(String(submissionId)));
          if (!checkPdf(pdf)) await saveContract(employee.id, pdf, { signedAt: changedAt, personName: `${u.name}${u.lastName ? ` ${u.lastName}` : ""}` });
        } catch (err) {
          console.error("[docuseal] den underskrevne ansættelseskontrakt kunne ikke gemmes", err instanceof Error ? err.message : err);
        }
      }
    }
    return;
  }

  function logEvent(eventType: string) {
    return prisma.contractEvent.create({
      data: { dealId: deal!.id, type: eventType, occurredAt: changedAt },
    });
  }

  async function markSigned() {
    const invoiceEmail = invoiceEmailFromPayload(payload);
    if (invoiceEmail && invoiceEmail !== deal!.invoiceEmail) {
      await prisma.deal.update({
        where: { id: deal!.id },
        data: { invoiceEmail },
      });
    }
    // The EAN, if they wrote one: saved on the deal (an EAN customer gets e-invoices via NemHandel - never
    // Betalingsservice, as when it's set in Arpo), and a note says so - money changes way, so someone sees it.
    // One that doesn't check out is never saved - only noted, to be asked about.
    const ean = eanFromPayload(payload);
    if (ean && "ean" in ean && ean.ean !== deal!.eanNumber) {
      await prisma.deal.update({ where: { id: deal!.id }, data: { eanNumber: ean.ean, paymentMethod: "INVOICE" } });
      await prisma.note
        .create({ data: { dealId: deal!.id, authorId: deal!.ownerId, kind: "MANUAL", body: `Kunden skrev EAN-nummer ${ean.ean} ved underskriften - gemt på dealen, og betalingen er sat til faktura (e-faktura via NemHandel).${deal!.cvrNumber ? "" : " Husk CVR-nummer: Dinero kræver det for EAN-fakturaer."}` } })
        .catch(() => {});
    } else if (ean && "invalid" in ean && !(await prisma.note.count({ where: { dealId: deal!.id, body: { contains: `"${ean.invalid}" som EAN-nummer` } } }))) {
      // (Once - the webhook comes both when the customer signs and when the whole contract is done.)
      await prisma.note
        .create({ data: { dealId: deal!.id, authorId: deal!.ownerId, kind: "MANUAL", body: `Kunden skrev "${ean.invalid}" som EAN-nummer ved underskriften, men det er ikke et gyldigt EAN-nummer (13 cifre med rigtigt kontrolciffer). Det er ikke gemt - spørg kunden.` } })
        .catch(() => {});
    }
    if (deal!.contractSignedAt) return;
    await prisma.deal.update({
      where: { id: deal!.id },
      data: {
        contractStatus: "SIGNED",
        contractSignedAt: changedAt,
        soldAt: deal!.soldAt ?? changedAt,
        stage: "CONTRACT_SIGNED",
        inLeadInbox: false,
      },
    });
    await logEvent("SIGNED");
    await completeContractFollowUpTasks(deal!.id);
    await logActivity({
      type: "CONTRACT_SIGNED",
      message: `${dealName(deal!)} underskrev kontrakten`,
      dealId: deal!.id,
    });

    // Carry each product on the now-signed contract down into "Ydelser" as
    // its own line - including ones given away for free - so once there are
    // many customers, it's possible to see at a glance who has what.
    if (deal!.contractProducts) {
      const products = deal!.contractProducts as unknown as ContractProducts;
      const items = contractProductsToDealItems(products);
      if (items.length > 0) {
        await prisma.dealItem.createMany({
          data: items.map((item) => ({ ...item, dealId: deal!.id })),
        });
      }
      await createDeliveryTasksForSignedContract(
        deal!.id,
        deal!.ownerId,
        products,
      );
    }

    await recalcCommission(deal!.id);
    await sendContractSignedNotification(deal!.id);
  }

  if (type === "form.viewed") {
    // Only the customer opening it is meaningful here - the director (the
    // other submitter) may auto-preview it, which shouldn't count as "opened".
    // Every open is logged (not just the first) so the hover box can show a
    // history, e.g. the customer opening it several times before signing.
    if (isCustomer) {
      await logEvent("VIEWED");
      if (!deal.contractViewedAt) {
        await prisma.deal.update({
          where: { id: deal.id },
          data: { contractStatus: "VIEWED", contractViewedAt: changedAt },
        });
        // Only the first open, same as contractViewedAt itself - otherwise a
        // customer opening it several times before signing would flood the
        // dashboard feed with repeat entries.
        await logActivity({
          type: "CONTRACT_VIEWED",
          message: `${dealName(deal)} åbnede kontrakten`,
          dealId: deal.id,
        });
      }
    }
  } else if (type === "form.completed" && isCustomer) {
    // The customer's own signature is what "underskrevet" should reflect,
    // not submission.completed - which only fires once every submitter
    // (including our own director) has signed, and could lag behind.
    await markSigned();
  } else if (type === "submission.completed") {
    // Backstop in case form.completed's external_id was ever missing.
    await markSigned();
    // Only now (both submitters done) is the fully-signed PDF actually
    // available to download - best-effort, must never fail the webhook.
    try {
      await archiveSignedContractToDrive(deal.id);
    } catch (err) {
      console.error(`Google Drev-arkivering fejlede for deal ${deal.id}:`, err);
    }
  } else if (type === "form.declined") {
    await prisma.deal.update({
      where: { id: deal.id },
      data: { contractStatus: "DECLINED" },
    });
    await logEvent("DECLINED");
  } else if (type === "submission.expired" || type === "submission.archived") {
    await prisma.deal.update({
      where: { id: deal.id },
      data: { contractStatus: "VOIDED" },
    });
    await logEvent(type === "submission.expired" ? "EXPIRED" : "ARCHIVED");
  }

  return;
}
