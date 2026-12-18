"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import type { PrelaunchTicks } from "@/lib/sites/prelaunch-shared";

/**
 * "Klar til udgivelse": ticks a point on the to-do list or the launch checklist as done (or skipped), or takes the
 * tick off - shared by the whole team. Admins only, like the Website-builder.
 */
export async function tickPrelaunch(siteId: string, key: string, state: "done" | "skipped" | null): Promise<{ ok: true; ticks: PrelaunchTicks } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (typeof key !== "string" || !/^[a-z0-9]{1,40}$/i.test(key)) return { ok: false, error: "Ukendt punkt." };
  return prisma.$transaction(async (tx) => {
    const site = await tx.site.findUnique({ where: { id: siteId }, select: { prelaunchTicks: true } });
    if (!site) return { ok: false as const, error: "Ukendt hjemmeside." };
    const ticks = { ...((site.prelaunchTicks ?? {}) as PrelaunchTicks) };
    if (state) ticks[key] = { by: user.name, at: new Date().toISOString(), ...(state === "skipped" ? { skipped: true } : {}) };
    else delete ticks[key];
    // Keep the list from growing without end (old reviews' keys).
    const keys = Object.keys(ticks);
    if (keys.length > 600) for (const k of keys.sort((a, b) => ticks[a].at.localeCompare(ticks[b].at)).slice(0, keys.length - 600)) delete ticks[k];
    await tx.site.update({ where: { id: siteId }, data: { prelaunchTicks: ticks } });
    return { ok: true as const, ticks };
  });
}
