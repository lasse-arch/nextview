"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { valueNow } from "@/lib/sites/goals";
import { isGoalKind, MAX_GOAL_NOTE, MAX_GOALS } from "@/lib/sites/goals-shared";

/*
 * The team sets a customer site's goals (lib/sites/goals.ts): add one with what we are doing now, change the line or
 * the target, stop it or delete it. Admins only; every goal is looked up together with its site. The customer reads
 * them in /kunde and can't change them.
 */

type Result = { ok: true } | { ok: false; error: string };

const clean = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function targetOk(kind: string, target: number): string | null {
  if (!Number.isInteger(target)) return "Målet skal være et helt tal.";
  if (kind === "placering") return target >= 1 && target <= 30 ? null : "Placeringen skal være mellem 1 og 30.";
  return target >= 1 && target <= 1_000_000 ? null : "Tallet skal være mindst 1.";
}

export async function addSiteGoal(siteId: string, input: { kind: string; query?: string; target: number; note: string }): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const id = String(siteId);
  const kind = String(input?.kind);
  if (!isGoalKind(kind)) return { ok: false, error: "Ukendt slags mål." };
  const query = kind === "placering" ? clean(input.query, 80) : null;
  if (kind === "placering" && !query) return { ok: false, error: "Vælg søgeordet." };
  const target = Number(input.target);
  const bad = targetOk(kind, target);
  if (bad) return { ok: false, error: bad };
  const site = await prisma.site.findUnique({ where: { id }, select: { id: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  if ((await prisma.siteGoal.count({ where: { siteId: id, status: "aktiv" } })) >= MAX_GOALS) return { ok: false, error: `Højst ${MAX_GOALS} aktive mål ad gangen. Stop et, før du sætter et nyt.` };
  const startValue = await valueNow(id, kind, query).catch(() => null);
  await prisma.siteGoal.create({ data: { siteId: id, kind, query, target, startValue, note: clean(input.note, MAX_GOAL_NOTE), createdByName: user.name } });
  return { ok: true };
}

export async function updateSiteGoal(siteId: string, goalId: string, input: { note?: string; target?: number; status?: string }): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const goal = await prisma.siteGoal.findFirst({ where: { id: String(goalId), siteId: String(siteId) }, select: { id: true, kind: true, status: true } });
  if (!goal) return { ok: false, error: "Målet findes ikke." };
  const data: { note?: string; target?: number; status?: string; reachedAt?: null } = {};
  if (input.note !== undefined) data.note = clean(input.note, MAX_GOAL_NOTE);
  if (input.target !== undefined) {
    const bad = targetOk(goal.kind, Number(input.target));
    if (bad) return { ok: false, error: bad };
    data.target = Number(input.target);
  }
  if (input.status !== undefined) {
    if (input.status !== "aktiv" && input.status !== "stoppet") return { ok: false, error: "Ukendt status." };
    if (input.status === "aktiv" && goal.status !== "aktiv" && (await prisma.siteGoal.count({ where: { siteId: String(siteId), status: "aktiv" } })) >= MAX_GOALS) return { ok: false, error: `Højst ${MAX_GOALS} aktive mål ad gangen.` };
    data.status = input.status;
    if (input.status === "aktiv") data.reachedAt = null;
  }
  await prisma.siteGoal.update({ where: { id: goal.id }, data });
  return { ok: true };
}

export async function deleteSiteGoal(siteId: string, goalId: string): Promise<Result> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const done = await prisma.siteGoal.deleteMany({ where: { id: String(goalId), siteId: String(siteId) } });
  return done.count ? { ok: true } : { ok: false, error: "Målet findes ikke." };
}
