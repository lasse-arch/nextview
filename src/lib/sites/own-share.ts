import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";

/*
 * A temporary link to the new nextview360.dk before it is published
 * (/se/<token>/…), for someone outside the team (a freelancer filming the
 * site). Kept as one IntegrationSetting: the token (36 hex characters), when
 * it stops and who made it. Only admins make, extend or stop it
 * (lib/actions/own-share.ts); the page itself is read-only, closed to
 * Google, and stops by itself when the time is up.
 */

export const OWN_SHARE_KEY = "OWN_SITE_SHARE";
export const SHARE_DAYS = 14;
const TOKEN = /^[0-9a-f]{36}$/;

export type OwnShare = { token: string; until: string; by: string | null };

export const newShareToken = () => randomBytes(18).toString("hex");

export async function ownShare(): Promise<OwnShare | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { key: OWN_SHARE_KEY }, select: { value: true } }).catch(() => null);
  if (!row?.value) return null;
  try {
    const v = JSON.parse(row.value) as Partial<OwnShare>;
    return typeof v.token === "string" && TOKEN.test(v.token) && typeof v.until === "string" ? { token: v.token, until: v.until, by: typeof v.by === "string" ? v.by : null } : null;
  } catch {
    return null;
  }
}

/** True only for the current link, before it runs out. */
export async function shareAllows(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !TOKEN.test(token)) return false;
  const share = await ownShare();
  if (!share || !(new Date(share.until).getTime() > Date.now())) return false;
  return timingSafeEqual(Buffer.from(share.token), Buffer.from(token));
}
