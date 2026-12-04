import { createHash, createHmac } from "node:crypto";

/*
 * Plain S3 calls to Cloudflare R2, signed here (AWS Signature V4) - no SDK.
 * Used for the copy of backups and files outside Vercel (lib/offsite-backup.ts,
 * lib/offsite-files.ts) and by scripts/restore-files.ts, so it has no
 * "server-only" and reads its settings from the environment:
 *   R2_BACKUP_ACCOUNT_ID, R2_BACKUP_ACCESS_KEY_ID, R2_BACKUP_SECRET_ACCESS_KEY,
 *   R2_BACKUP_BUCKET, R2_BACKUP_EU=1 (bucket in the EU jurisdiction).
 * The host is built from the account id (checked to be 32 hex characters), so
 * it's always Cloudflare's own address - never one from outside.
 */

const env = () => ({
  account: process.env.R2_BACKUP_ACCOUNT_ID ?? "",
  keyId: process.env.R2_BACKUP_ACCESS_KEY_ID ?? "",
  secret: process.env.R2_BACKUP_SECRET_ACCESS_KEY ?? "",
  bucket: process.env.R2_BACKUP_BUCKET ?? "",
  eu: Boolean(process.env.R2_BACKUP_EU),
});

export function r2Ready(): boolean {
  const e = env();
  return /^[0-9a-f]{32}$/.test(e.account) && Boolean(e.keyId && e.secret) && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(e.bucket);
}

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
/** RFC 3986 encoding, as Signature V4 wants it. */
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

async function r2(method: "PUT" | "GET", key: string, opts: { body?: Buffer; query?: Record<string, string>; headers?: Record<string, string> } = {}): Promise<Response> {
  if (!r2Ready()) throw new Error("R2 er ikke sat op (R2_BACKUP_*).");
  const e = env();
  const host = `${e.account}.${e.eu ? "eu." : ""}r2.cloudflarestorage.com`;
  const path = `/${e.bucket}${key ? `/${key.split("/").map(enc).join("/")}` : ""}`;
  const query = Object.entries(opts.query ?? {})
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .join("&");
  const amzDate = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const payload = sha256(opts.body ?? "");
  const signedHeaders: Record<string, string> = { host, "x-amz-content-sha256": payload, "x-amz-date": amzDate };
  for (const [k, v] of Object.entries(opts.headers ?? {})) signedHeaders[k.toLowerCase()] = v;
  const names = Object.keys(signedHeaders).sort();
  const canonical = [method, path, query, ...names.map((n) => `${n}:${signedHeaders[n]}`), "", names.join(";"), payload].join("\n");
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${e.secret}`, day), "auto"), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(toSign).digest("hex");
  const headers: Record<string, string> = { authorization: `AWS4-HMAC-SHA256 Credential=${e.keyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}` };
  for (const n of names) if (n !== "host") headers[n] = signedHeaders[n];
  return fetch(`https://${host}${path}${query ? `?${query}` : ""}`, {
    method,
    headers,
    ...(opts.body ? { body: new Uint8Array(opts.body) } : {}),
    signal: AbortSignal.timeout(180_000),
  });
}

/**
 * Puts a file in R2 - only if the key isn't there already (a bucket lock forbids
 * overwriting anyway). Checks R2 got exactly these bytes (its ETag is the MD5).
 * Returns "exists" when it was there before.
 */
export async function r2Put(key: string, body: Buffer, contentType = "application/octet-stream"): Promise<"ok" | "exists"> {
  const res = await r2("PUT", key, { body, headers: { "content-type": contentType, "if-none-match": "*" } });
  if (res.status === 412) return "exists";
  if (!res.ok) throw new Error(`R2 afviste upload (${res.status})`);
  const etag = res.headers.get("etag")?.replaceAll('"', "");
  if (etag && etag !== createHash("md5").update(body).digest("hex")) throw new Error("R2 fik ikke den samme fil, som blev sendt");
  return "ok";
}

export async function r2Get(key: string): Promise<Buffer> {
  const res = await r2("GET", key);
  if (!res.ok) throw new Error(`R2 kunne ikke hente ${key} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Every key under a prefix (ListObjectsV2, 1000 at a time). */
export async function r2List(prefix: string): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = [];
  let token: string | undefined;
  do {
    const res = await r2("GET", "", { query: { "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) } });
    if (!res.ok) throw new Error(`R2 kunne ikke liste filerne (${res.status})`);
    const xml = await res.text();
    const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = /<Key>([\s\S]*?)<\/Key>/.exec(m[1])?.[1];
      if (key) out.push({ key: unxml(key), size: Number(/<Size>(\d+)<\/Size>/.exec(m[1])?.[1] ?? 0) });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? unxml(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "") || undefined : undefined;
  } while (token);
  return out;
}
