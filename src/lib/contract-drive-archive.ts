import "server-only";
import { prisma } from "@/lib/db";

// Kept out of the "use server" actions file so it is not a public server action -
// called by the DocuSeal webhook and by the logged-in manual button.
/**
 * Picks which connected Google account to file contracts under - prefers an
 * admin's, since this is a company-wide filing job, not tied to whichever
 * salesperson happened to own the deal.
 */
export async function findArchivingGoogleAccount() {
  const accounts = await prisma.emailAccount.findMany({
    where: { provider: "GOOGLE" },
    include: { user: true },
  });
  return accounts.find((a) => a.user.role === "ADMIN") ?? accounts[0] ?? null;
}


/**
 * The fully signed contract into the shared "Nextview360 - Underskrevne
 * kontrakter" Drev folder - now done by lib/contract-archive.ts, which also
 * covers tillægskontrakter and contracts whose webhook never arrived. Kept for
 * the manual button; throws with the reason.
 */
export async function archiveSignedContractToDrive(dealId: string): Promise<void> {
  const { archiveContractToDriveManually } = await import("@/lib/contract-archive");
  await archiveContractToDriveManually(dealId);
}
