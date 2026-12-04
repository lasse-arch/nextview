import "server-only";
import { prisma } from "@/lib/db";
import { isIntegrationEnabled } from "@/lib/integration-settings";
import { downloadFullySignedPdf } from "@/lib/docuseal";
import { driveFileExists, findOrCreateContractsFolder, uploadPdfToDrive } from "@/lib/google-drive";
import { findArchivingGoogleAccount } from "@/lib/contract-drive-archive";
import { r2Put, r2Ready } from "@/lib/r2";

/*
 * Every fully signed contract - the deal's own, ones without a deal and
 * tillægskontrakter - gets a copy outside DocuSeal: in Google Drev
 * ("Nextview360 - Underskrevne kontrakter") and in R2 on the separate
 * Cloudflare account (lib/r2.ts). Done right away when DocuSeal reports the
 * last signature, and every few hours (/api/cron/files-offsite) for anything
 * still missing - a webhook that never arrived, a signature caught by the
 * status check, Google or R2 down for a while. driveArchivedAt / offsiteAt
 * say what's done. Ansættelseskontrakter are kept in the database with the
 * employee (lib/hr-documents.ts, also to Drev), so the nightly backup has them.
 */

export type ContractKind = "deal" | "standalone" | "addon";

/** Contracts signed before this were named without a date in Drev - looked for under that name too, so they aren't copied twice. */
const DATED_NAMES_FROM = new Date("2026-12-05T00:00:00Z");

type Item = { kind: ContractKind; id: string; submissionId: string; signedAt: Date; label: string; product?: string; driveArchivedAt: Date | null; offsiteAt: Date | null };

const day = (d: Date) => d.toISOString().slice(0, 10);
const slug = (s: string) => s.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "kontrakt";

function names(i: Item): string[] {
  if (i.kind === "addon") return [`${i.label} - tillægskontrakt ${i.product ?? ""} ${day(i.signedAt)}.pdf`.replace(/\s+/g, " ")];
  const dated = `${i.label} - underskrevet kontrakt ${day(i.signedAt)}.pdf`;
  return i.signedAt < DATED_NAMES_FROM ? [dated, `${i.label} - underskrevet kontrakt.pdf`] : [dated];
}

async function mark(i: Item, data: { driveArchivedAt?: Date; offsiteAt?: Date }) {
  if (i.kind === "deal") await prisma.deal.update({ where: { id: i.id }, data });
  else if (i.kind === "standalone") await prisma.standaloneContract.update({ where: { id: i.id }, data });
  else await prisma.contractAddOn.update({ where: { id: i.id }, data });
}

/**
 * Copies one contract where it's missing. "waiting" while not everyone has signed yet.
 * `forceDrive`: the manual button on the deal - copies to Drev again even if it was done.
 */
async function archive(i: Item, opts: { forceDrive?: boolean } = {}): Promise<"done" | "waiting"> {
  const drive = (await isIntegrationEnabled("GOOGLE_DRIVE")) && (opts.forceDrive || !i.driveArchivedAt);
  const offsite = r2Ready() && !i.offsiteAt;
  if (!drive && !offsite) return "done";
  const pdf = await downloadFullySignedPdf(i.submissionId);
  if (!pdf) return "waiting";
  const errors: string[] = [];
  if (drive) {
    try {
      const account = await findArchivingGoogleAccount();
      if (!account) throw new Error("Ingen Google-konto med Drev-adgang. Forbind Gmail under Indstillinger → E-mail.");
      const folderId = await findOrCreateContractsFolder(account);
      const [name, ...older] = names(i);
      if (opts.forceDrive || !(await driveFileExists(account, folderId, [name, ...older]))) await uploadPdfToDrive(account, folderId, name, pdf);
      await mark(i, { driveArchivedAt: new Date() });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  if (offsite) {
    try {
      await r2Put(`contracts/${i.kind}/${slug(i.label)}-${i.id}.pdf`, pdf, "application/pdf");
      await mark(i, { offsiteAt: new Date() });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  if (errors.length) throw new Error(errors.join(" / "));
  return "done";
}

const dealSelect = { id: true, docusealSubmissionId: true, contractSignedAt: true, companyName: true, displayName: true, driveArchivedAt: true, offsiteAt: true } as const;

function fromDeal(kind: "deal" | "standalone", d: { id: string; docusealSubmissionId: string | null; contractSignedAt: Date | null; companyName: string; displayName: string | null; driveArchivedAt: Date | null; offsiteAt: Date | null }): Item | null {
  if (!d.docusealSubmissionId || !d.contractSignedAt) return null;
  return { kind, id: d.id, submissionId: d.docusealSubmissionId, signedAt: d.contractSignedAt, label: d.displayName || d.companyName, driveArchivedAt: d.driveArchivedAt, offsiteAt: d.offsiteAt };
}

async function item(kind: ContractKind, id: string): Promise<Item | null> {
  if (kind === "deal") return fromDeal("deal", await prisma.deal.findUniqueOrThrow({ where: { id }, select: dealSelect }));
  if (kind === "standalone") return fromDeal("standalone", await prisma.standaloneContract.findUniqueOrThrow({ where: { id }, select: dealSelect }));
  const a = await prisma.contractAddOn.findUniqueOrThrow({ where: { id }, include: { deal: { select: { companyName: true, displayName: true } } } });
  if (!a.docusealSubmissionId || !a.signedAt) return null;
  return { kind, id: a.id, submissionId: a.docusealSubmissionId, signedAt: a.signedAt, label: a.deal.displayName || a.deal.companyName, product: a.soldProduct, driveArchivedAt: a.driveArchivedAt, offsiteAt: a.offsiteAt };
}

/** Right after DocuSeal reports the last signature - best effort, never fails the webhook (the sweep tries again). */
export async function archiveContractNow(kind: ContractKind, id: string): Promise<void> {
  try {
    const i = await item(kind, id);
    if (i) await archive(i);
  } catch (err) {
    console.error(`[kontrakt-arkiv] ${kind} ${id}:`, err instanceof Error ? err.message : err);
  }
}

/** The "Arkivér i Drev" button on the deal: copies again and says why if it can't. */
export async function archiveContractToDriveManually(dealId: string): Promise<void> {
  if (!(await isIntegrationEnabled("GOOGLE_DRIVE"))) throw new Error("Google Drev-arkivering er slået fra under Indstillinger.");
  const i = await item("deal", dealId);
  if (!i) throw new Error("Dealen har ingen underskrevet kontrakt at arkivere.");
  if ((await archive(i, { forceDrive: true })) === "waiting") throw new Error("Kontrakten er ikke underskrevet af alle endnu.");
}

export type ContractArchiveStatus = { at: string; done: number; waiting: number; missing: number; error: string | null };

/** Every signed contract still missing a copy, a batch at a time (/api/cron/files-offsite). */
export async function archiveMissingContracts(budgetMs = 60_000): Promise<ContractArchiveStatus> {
  const started = Date.now();
  const drive = await isIntegrationEnabled("GOOGLE_DRIVE");
  const offsite = r2Ready();
  const status: ContractArchiveStatus = { at: new Date().toISOString(), done: 0, waiting: 0, missing: 0, error: null };
  if (!drive && !offsite) return status;
  const missing = [...(drive ? [{ driveArchivedAt: null }] : []), ...(offsite ? [{ offsiteAt: null }] : [])];
  const signed = { docusealSubmissionId: { not: null }, contractSignedAt: { not: null }, OR: missing };
  const [deals, standalone, addOns] = await Promise.all([
    prisma.deal.findMany({ where: signed, select: dealSelect, orderBy: { contractSignedAt: "asc" } }),
    prisma.standaloneContract.findMany({ where: signed, select: dealSelect, orderBy: { contractSignedAt: "asc" } }),
    prisma.contractAddOn.findMany({ where: { docusealSubmissionId: { not: null }, signedAt: { not: null }, OR: missing }, select: { id: true }, orderBy: { signedAt: "asc" } }),
  ]);
  const todo: Item[] = [
    ...deals.map((d) => fromDeal("deal", d)),
    ...standalone.map((d) => fromDeal("standalone", d)),
    ...(await Promise.all(addOns.map((a) => item("addon", a.id)))),
  ].filter((i): i is Item => i !== null);
  for (const i of todo) {
    if (Date.now() - started > budgetMs) break;
    try {
      if ((await archive(i)) === "waiting") status.waiting++;
      else status.done++;
    } catch (err) {
      status.error = `${i.label}: ${(err instanceof Error ? err.message : String(err)).slice(0, 160)}`;
    }
  }
  status.missing = todo.length - status.done;
  return status;
}
