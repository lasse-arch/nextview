"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createBackup } from "@/lib/backup";
import { setInternalState } from "@/lib/integration-settings";

/** "Tag backup nu" on Health - the same as the nightly one. Admins only. */
export async function backupNow(): Promise<{ ok: true; size: number; tables: number; rows: number; offsite: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false, error: "Kun admin." };
  const r = await createBackup();
  revalidatePath("/arpo/health");
  return r.ok ? { ok: true, size: r.size, tables: r.tables, rows: r.rows, offsite: r.offsite } : { ok: false, error: r.error };
}

/** "Markér som testet" on Health, after a backup was put back into an empty database and checked (docs/sikkerhed.md). Admins only. */
export async function markRestoreTested(): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false };
  await setInternalState("RESTORE_TEST_AT", new Date().toISOString());
  revalidatePath("/arpo/health");
  return { ok: true };
}
