import "server-only";
import { prisma } from "@/lib/db";
import { DEFAULT_PROFILES, profileOf, type ProfileData } from "./profiles";

export type SiteProfile = ProfileData & { key: string };

/**
 * Every branch profile, the defaults written in the first time (so they can be
 * edited under Hjemmesider -> Brancher); one we change in code later does not
 * overwrite what the team has edited.
 */
export async function siteProfiles(): Promise<SiteProfile[]> {
  const rows = await prisma.siteProfile.findMany({ select: { key: true, data: true } });
  const missing = Object.entries(DEFAULT_PROFILES).filter(([k]) => !rows.some((r) => r.key === k));
  if (missing.length) {
    await prisma.siteProfile.createMany({ data: missing.map(([key, data]) => ({ key, data: data as object })), skipDuplicates: true });
    return siteProfiles();
  }
  const order = Object.keys(DEFAULT_PROFILES);
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : 999);
  return rows.map((r) => ({ key: r.key, ...profileOf(r.data) })).sort((a, b) => rank(a.key) - rank(b.key) || a.name.localeCompare(b.name, "da"));
}
