import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/*
 * The free text people write in a site's form (SiteLead.message) is where
 * sensitive things end up - a family telling an efterskole about their
 * child, say - so it is kept encrypted in the database (AES-256-GCM). A copy
 * of the database alone does not show it. The key is derived from
 * TOKEN_ENCRYPTION_KEY in Vercel (or, until that is set, AUTH_SECRET), with
 * its own purpose, so it is never the same key as the Gmail tokens'. A stored
 * value says which ("lk1:" / "lk0:"); text from before is still read as it is.
 */

type Version = "lk1" | "lk0";

function keyFor(version: Version): Buffer | null {
  const secret = version === "lk1" ? process.env.TOKEN_ENCRYPTION_KEY : process.env.AUTH_SECRET;
  return secret ? Buffer.from(hkdfSync("sha256", secret, "arpo", "site-lead-text", 32)) : null;
}

const best = (): Version => (process.env.TOKEN_ENCRYPTION_KEY ? "lk1" : "lk0");

/** Seal a lead's free text for the database (null stays null). */
export function sealLeadText(plain: string | null | undefined): string | null {
  if (!plain) return null;
  const version = best();
  const key = keyFor(version);
  if (!key) throw new Error("Hverken TOKEN_ENCRYPTION_KEY eller AUTH_SECRET er sat - beskeden kan ikke gemmes krypteret.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${version}:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

/** Open a stored lead text. Never throws: a value that can't be opened reads as a short notice, not as the raw value. */
export function openLeadText(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const m = /^(lk[01]):([A-Za-z0-9+/=]+)$/.exec(stored);
  if (!m) return stored;
  try {
    const key = keyFor(m[1] as Version);
    if (!key) return "(Beskeden kan ikke læses: nøglen mangler.)";
    const raw = Buffer.from(m[2], "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return "(Beskeden kan ikke læses.)";
  }
}

/** Whether a stored value is still plain text (or sealed with the weaker key). */
export const leadTextNeedsSeal = (stored: string | null | undefined): boolean => Boolean(stored) && !stored!.startsWith(`${best()}:`);
