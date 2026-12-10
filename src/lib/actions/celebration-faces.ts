"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";
import { celebrations } from "@/lib/celebrations";

export type Face = { name: string; src: string | null };

/**
 * "Spin mig rundt" on a celebration: the pictures to spin - the seller's own for their million, every active team
 * member's for the team's. Only for a celebration that is on right now, and only for those who see the sales
 * celebrations (as the banner itself). Fetched on the click, so the pictures don't weigh down every page.
 */
export async function celebrationFaces(key: string): Promise<Face[]> {
  const user = await requireUser();
  if (!teamCan(user, "sales") || typeof key !== "string" || key.length > 200) return [];
  const c = (await celebrations(true)).find((x) => x.key === key);
  if (!c || (c.kind !== "salg" && c.kind !== "team")) return [];
  const people = await prisma.user.findMany({
    where: c.kind === "salg" ? { id: c.who ?? "-", disabledAt: null } : { disabledAt: null },
    select: { name: true, avatarUrl: true },
    orderBy: { name: "asc" },
    take: 40,
  });
  return people.map((p) => ({
    name: p.name.trim().split(/\s+/)[0] ?? "",
    src: p.avatarUrl?.startsWith("data:image/") ? p.avatarUrl : null,
  }));
}
