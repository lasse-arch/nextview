import "server-only";
import { createHash, createHmac } from "node:crypto";

/*
 * A copy of every nightly backup outside Vercel: Cloudflare R2 on an account
 * of its own, so someone who gets into Vercel (or Arpo) can't take the
 * backups with them. Plain S3 calls signed here (AWS Signature V4) - no SDK.
 *
 * Set up (Vercel env, values never in code or chat):
 *   R2_BACKUP_ACCOUNT_ID         the separate Cloudflare account's id
 *   R2_BACKUP_ACCESS_KEY_ID      an R2 API token scoped to this one bucket,
 *   R2_BACKUP_SECRET_ACCESS_KEY  "Object Read & Write" (not Admin)
 *   R2_BACKUP_BUCKET             e.g. arpo-backup
 *   R2_BACKUP_EU=1               when the bucket is in the EU jurisdiction
 * In Cloudflare: a bucket lock rule (e.g. 35 days) so nothing - not even this
 * key - can delete or overwrite a backup, and a lifecycle rule that removes
 * them after e.g. 180 days. Arpo itself never deletes anything there.
 *
 * The host is built from the account id (checked to be 32 hex characters), so
 * this is a fixed Cloudflare address, never one from outside - plain fetch.
 */

const env = () => ({
  account: process.env.R2_BACKUP_ACCOUNT_ID ?? "",
  keyId: process.env.R2_BACKUP_ACCESS_KEY_ID ?? "",
  secret: process.env.R2_BACKUP_SECRET_ACCESS_KEY ?? "",
  bucket: process.env.R2_BACKUP_BUCKET ?? "",
  eu: Boolean(process.env.R2_BACKUP_EU),
});

export function offsiteReady(): boolean {
  const e = env();
  return /^[0-9a-f]{32}$/.test(e.account) && Boolean(e.keyId && e.secret) && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(e.bucket);
}

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();

/** A signed request for one object in the bucket. */
function signed(method: "PUT" | "GET", key: string, body?: Buffer): { url: string; headers: Record<string, string> } {
  const e = env();
  const host = `${e.account}.${e.eu ? "eu." : ""}r2.cloudflarestorage.com`;
  const path = `/${e.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const amzDate = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const payload = body ? sha256(body) : sha256("");
  const headers: Record<string, string> = { host, "x-amz-content-sha256": payload, "x-amz-date": amzDate };
  const names = Object.keys(headers).sort();
  const canonical = [method, path, "", ...names.map((n) => `${n}:${headers[n]}`), "", names.join(";"), payload].join("\n");
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${e.secret}`, day), "auto"), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(toSign).digest("hex");
  const { host: _host, ...rest } = headers;
  void _host;
  return {
    url: `https://${host}${path}`,
    headers: { ...rest, authorization: `AWS4-HMAC-SHA256 Credential=${e.keyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}` },
  };
}

/**
 * Puts the backup file in R2 and reads it back to check it arrived whole
 * (same SHA-256). Throws with a short reason when it didn't.
 */
export async function putOffsite(key: string, file: Buffer): Promise<void> {
  const put = signed("PUT", key, file);
  const res = await fetch(put.url, { method: "PUT", headers: { ...put.headers, "content-type": "application/octet-stream" }, body: new Uint8Array(file), signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`R2 afviste upload (${res.status})`);
  const get = signed("GET", key);
  const back = await fetch(get.url, { headers: get.headers, signal: AbortSignal.timeout(120_000) });
  if (!back.ok) throw new Error(`R2 kunne ikke læse filen tilbage (${back.status})`);
  if (sha256(Buffer.from(await back.arrayBuffer())) !== sha256(file)) throw new Error("Filen i R2 er ikke den samme som backuppen");
}
