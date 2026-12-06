"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { DEFAULT_PROFILES, profileOf } from "@/lib/sites/profiles";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Saves a branch profile (Hjemmesider -> Brancher), or makes a new one. Admins only. */
export async function saveSiteProfile(key: string, raw: unknown): Promise<Result<{ key: string }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const k = String(key ?? "").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(k)) return { ok: false, error: "Nøglen skal være 2-40 små bogstaver, tal eller bindestreger." };
  const data = profileOf(raw);
  if (!data.name.trim()) return { ok: false, error: "Profilen skal have et navn." };
  await prisma.siteProfile.upsert({ where: { key: k }, create: { key: k, data, updatedByName: user.name }, update: { data, updatedByName: user.name } });
  revalidatePath("/arpo/hjemmesider/brancher");
  return { ok: true, key: k };
}

/** Removes a profile; sites that started from it keep their copied checklist. */
export async function deleteSiteProfile(key: string): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const k = String(key ?? "");
  if (k in DEFAULT_PROFILES) return { ok: false, error: "Standardprofilerne kan rettes, men ikke slettes." };
  await prisma.siteProfile.deleteMany({ where: { key: k } });
  revalidatePath("/arpo/hjemmesider/brancher");
  return { ok: true };
}
