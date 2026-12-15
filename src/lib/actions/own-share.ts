"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { newShareToken, OWN_SHARE_KEY, ownShare, SHARE_DAYS, type OwnShare } from "@/lib/sites/own-share";

/*
 * The team's side of the temporary link to the new nextview360.dk
 * (lib/sites/own-share.ts): see it, make it (or a new one, which stops the
 * old at once), give it 14 more days, or stop it. Admins only.
 */

/** `share` only while the link works; `ended` = when the last one stopped by itself. */
type Result = { ok: true; share: OwnShare | null; ended: string | null } | { ok: false; error: string };

const view = (s: OwnShare | null) => (s && new Date(s.until).getTime() > Date.now() ? { share: s, ended: null } : { share: null, ended: s?.until ?? null });

export async function getOwnShare(): Promise<Result> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  return { ok: true, ...view(await ownShare()) };
}

export async function setOwnShare(to: "new" | "extend" | "off"): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (!["new", "extend", "off"].includes(to)) return { ok: false, error: "Ukendt valg." };
  if (to === "off") {
    await prisma.integrationSetting.deleteMany({ where: { key: OWN_SHARE_KEY } });
    return { ok: true, share: null, ended: null };
  }
  const now = view(await ownShare()).share;
  if (to === "extend" && !now) return { ok: false, error: "Der er intet link at forlænge." };
  const share: OwnShare = { token: to === "extend" && now ? now.token : newShareToken(), until: new Date(Date.now() + SHARE_DAYS * 86_400_000).toISOString(), by: user.name ?? null };
  const value = JSON.stringify(share);
  await prisma.integrationSetting.upsert({ where: { key: OWN_SHARE_KEY }, create: { key: OWN_SHARE_KEY, value }, update: { value } });
  return { ok: true, share, ended: null };
}
