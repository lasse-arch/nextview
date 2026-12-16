import "server-only";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { DEEP_STALE_MS } from "@/lib/seo-audit/deep-state";

/*
 * The analysis's second half ("i dybden", lib/seo-audit/deep.ts) is part of every analysis: when the first half is
 * done, the server starts it in a fresh function call (it needs its own 300 seconds) - /api/internal/seo-deep, which
 * only answers "Authorization: Bearer <CRON_SECRET>" (cron-auth.ts). If that can't be reached, the report page starts
 * it instead (the team's own POST /api/seo-audit/[id]/deep). Either way only one start wins (claimDeep).
 */

/** Second halves started an hour across the team, and at the same time (each reads 40 pages and runs three nextviewAI parts). */
const PER_HOUR = 30;
const AT_ONCE = 4;

/** Marks the second half as running if it may start: done first half, nothing running, within the limits. A text = why not. */
export async function claimDeep(id: string): Promise<true | { error: string; status: number }> {
  const audit = await prisma.seoAudit.findUnique({ where: { id }, select: { status: true, deepStatus: true, deepStartedAt: true } });
  if (!audit || audit.status !== "DONE") return { error: "Analysen findes ikke eller er ikke færdig.", status: 404 };
  const fresh = new Date(Date.now() - DEEP_STALE_MS);
  if (audit.deepStatus === "RUNNING" && audit.deepStartedAt && audit.deepStartedAt > fresh) return { error: "Dybdedelen kører allerede.", status: 409 };
  const [lastHour, running] = await Promise.all([
    prisma.seoAudit.count({ where: { deepStartedAt: { gt: new Date(Date.now() - 3_600_000) } } }),
    prisma.seoAudit.count({ where: { deepStatus: "RUNNING", deepStartedAt: { gt: fresh } } }),
  ]);
  if (lastHour >= PER_HOUR) return { error: "Der er lavet mange analyser den sidste time. Prøv igen lidt senere.", status: 429 };
  if (running >= AT_ONCE) return { error: "Vent til en af de analyser, der kører, er færdig.", status: 429 };
  // Only one start wins if two race: the row must still be in the state we read.
  const claimed = await prisma.seoAudit.updateMany({
    where: { id, status: "DONE", OR: [{ deepStatus: null }, { deepStatus: { in: ["DONE", "FAILED"] } }, { deepStartedAt: { lte: fresh } }] },
    data: { deepStatus: "RUNNING", deepError: null, deepStartedAt: new Date(), deepFinishedAt: null },
  });
  return claimed.count ? true : { error: "Dybdedelen kører allerede.", status: 409 };
}

/** Right after the first half: claim and hand the second half to a fresh function call. Failing that, the report page starts it. */
export async function startDeepAfterAudit(id: string): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.APP_BASE_URL) return;
  if ((await claimDeep(id)) !== true) return;
  try {
    const res = await fetch(`${getAppBaseUrl()}/api/internal/seo-deep`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(15_000),
      redirect: "manual",
    });
    if (!res.ok) throw new Error(`svar ${res.status}`);
  } catch (err) {
    console.error("[seo-audit] dybdedelen kunne ikke startes", err instanceof Error ? err.message : err);
    // Let go, so the report page can start it.
    await prisma.seoAudit.updateMany({ where: { id, deepStatus: "RUNNING" }, data: { deepStatus: null, deepStartedAt: null } }).catch(() => {});
  }
}
