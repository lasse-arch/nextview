import { prisma } from "@/lib/db";

export type IntegrationKey =
  | "DINERO"
  | "DOCUSEAL"
  | "GOOGLE_DRIVE"
  | "DINERO_TEST_MODE"
  | "DINERO_AUTO_RUN"
  | "CUSTOMER_REPORTS_AUTO_RUN";

export const integrationLabels: Record<IntegrationKey, string> = {
  DINERO: "Dinero",
  DOCUSEAL: "DocuSeal",
  GOOGLE_DRIVE: "Google Drev",
  DINERO_TEST_MODE: "Dinero – testtilstand",
  DINERO_AUTO_RUN: "Dinero – automatisk daglig kørsel",
  CUSTOMER_REPORTS_AUTO_RUN: "Besøgsrapporter – automatisk afsendelse",
};

/** No row yet means the integration has never been explicitly turned off. */
export async function isIntegrationEnabled(key: IntegrationKey): Promise<boolean> {
  const setting = await prisma.integrationSetting.findUnique({ where: { key } });
  return setting?.enabled ?? true;
}

export async function setIntegrationEnabled(key: IntegrationKey, enabled: boolean): Promise<void> {
  await prisma.integrationSetting.upsert({
    where: { key },
    create: { key, enabled },
    update: { enabled },
  });
}

/**
 * Off by default (unlike isIntegrationEnabled's default-on) - a fresh
 * install should never silently stop creating real invoice drafts just
 * because nobody's touched this setting yet.
 */
export async function isDineroTestMode(): Promise<boolean> {
  const setting = await prisma.integrationSetting.findUnique({ where: { key: "DINERO_TEST_MODE" } });
  return setting?.enabled ?? false;
}

/** Settings that hold a text value instead of an on/off switch. */
export type SettingValueKey = "MATTERPORT_SDK_KEY" | "TOUR_PROTOTYPE_GA4_ID" | "BREAKEVEN_MONTHLY_COST";

/**
 * Arpo's own bookkeeping, not settings anyone types in: what the DocuSeal
 * webhook last received (lib/docuseal-webhook-log.ts) and when waiting
 * contracts were last checked with DocuSeal (lib/contract-sync.ts), how the
 * last backup copy to R2 went, how far the tours' files are copied there
 * (lib/offsite-files.ts), how the signed contracts' copies are doing
 * (lib/contract-archive.ts) and when a restore was last tested (lib/backup.ts).
 */
export type InternalStateKey = "DOCUSEAL_WEBHOOK_LOG" | "CONTRACT_SYNC_AT" | "BACKUP_OFFSITE" | "RESTORE_TEST_AT" | "FILES_OFFSITE" | "CONTRACTS_ARCHIVE";

export async function getInternalState(key: InternalStateKey): Promise<string | null> {
  const setting = await prisma.integrationSetting.findUnique({ where: { key } });
  return setting?.value ?? null;
}

export async function setInternalState(key: InternalStateKey, value: string): Promise<void> {
  await prisma.integrationSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function getSettingValue(key: SettingValueKey): Promise<string | null> {
  const setting = await prisma.integrationSetting.findUnique({ where: { key } });
  return setting?.value ?? null;
}

export async function setSettingValue(key: SettingValueKey, value: string | null): Promise<void> {
  await prisma.integrationSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}
