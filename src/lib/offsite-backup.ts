import "server-only";
import { r2Put, r2Ready } from "@/lib/r2";

/*
 * A copy of every nightly backup outside Vercel: Cloudflare R2 on an account
 * of its own, so someone who gets into Vercel (or Arpo) can't take the
 * backups with them. The calls themselves are in lib/r2.ts; the tours' files
 * go the same way (lib/offsite-files.ts).
 *
 * Set up (Vercel env, values never in code or chat) - docs/sikkerhed.md:
 *   R2_BACKUP_ACCOUNT_ID         the separate Cloudflare account's id
 *   R2_BACKUP_ACCESS_KEY_ID      an R2 API token scoped to this one bucket,
 *   R2_BACKUP_SECRET_ACCESS_KEY  "Object Read & Write" (not Admin)
 *   R2_BACKUP_BUCKET             e.g. arpo-backup
 *   R2_BACKUP_EU=1               when the bucket is in the EU jurisdiction
 * In Cloudflare: a bucket lock rule (e.g. 35 days) so nothing - not even this
 * key - can delete or overwrite a backup, and a lifecycle rule that removes
 * backups after e.g. 180 days. Arpo itself never deletes anything there.
 */

export const offsiteReady = r2Ready;

/** Puts the backup file in R2; R2's checksum is compared with the file's. Throws with a short reason when it fails. */
export async function putOffsite(key: string, file: Buffer): Promise<void> {
  await r2Put(key, file);
}
