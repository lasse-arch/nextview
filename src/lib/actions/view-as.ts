"use server";

import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { getCurrentUser, signViewAs, VIEW_AS_COOKIE, VIEW_AS_SECONDS } from "@/lib/auth";
import { homeOf } from "@/lib/team-roles";
import { logActivity } from "@/lib/activity";

/**
 * "Se som" (admins only): Arpo as another team member sees it, for an hour - only looking (lib/auth.ts getTeamUser,
 * proxy.ts). Never as another admin or a closed user. Every start is in the activity log.
 */
export async function startViewAs(userId: string): Promise<{ ok: true; home: string } | { ok: false; error: string }> {
  try {
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return { ok: false, error: "Kun admin kan se Arpo som en anden." };
  const target = await prisma.user.findUnique({ where: { id: String(userId) } });
  if (!target || target.disabledAt) return { ok: false, error: "Brugeren findes ikke eller er deaktiveret." };
  if (target.role === "ADMIN") return { ok: false, error: "Man kan ikke se Arpo som en anden admin." };
  (await cookies()).set(VIEW_AS_COOKIE, await signViewAs(admin.id, target.id), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: VIEW_AS_SECONDS,
  });
  await logActivity({ type: "VIEW_AS", message: `${admin.name} så Arpo som ${target.name}`, actorId: admin.id });
  console.info(`[view-as] ${admin.email} ser Arpo som ${target.email}`);
  // The page opens as a whole new page load (the client), never inside this action - it is "only looking".
  return { ok: true, home: homeOf(target) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Kunne ikke starte." };
  }
}
