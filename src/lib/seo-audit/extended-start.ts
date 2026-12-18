import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";

/*
 * Starting and carrying on "Udvidet analyse" (extended.ts). The team starts it (POST /api/seo-audit/[id]/extended);
 * when the crawl of the whole site takes longer than one function call, the run hands itself to a fresh call
 * (/api/internal/seo-extended, "Authorization: Bearer <CRON_SECRET>") with its work saved.
 */

/** A run still RUNNING after this long counts as failed (all its rounds together). */
export const EXTENDED_STALE_MS = 25 * 60_000;
/** Extended analyses an hour across the team, and at the same time - each costs money. */
const PER_HOUR = 15;
const AT_ONCE = 3;

export function extendedState(a: { extendedStatus: string | null; extendedStartedAt: Date | null }): "NONE" | "RUNNING" | "DONE" | "FAILED" {
  if (!a.extendedStatus) return "NONE";
  if (a.extendedStatus === "RUNNING" && (!a.extendedStartedAt || Date.now() - a.extendedStartedAt.getTime() > EXTENDED_STALE_MS)) return "FAILED";
  return a.extendedStatus === "DONE" ? "DONE" : a.extendedStatus === "FAILED" ? "FAILED" : "RUNNING";
}

/** Marks it as running if it may start: a finished analysis, nothing running, within the limits. A text = why not. */
export async function claimExtended(id: string): Promise<true | { error: string; status: number }> {
  const a = await prisma.seoAudit.findUnique({ where: { id }, select: { status: true, extendedStatus: true, extendedStartedAt: true } });
  if (!a || a.status !== "DONE") return { error: "Analysen findes ikke eller er ikke færdig.", status: 404 };
  if (extendedState(a) === "RUNNING") return { error: "Den udvidede analyse kører allerede.", status: 409 };
  const fresh = new Date(Date.now() - EXTENDED_STALE_MS);
  const [lastHour, running] = await Promise.all([
    prisma.seoAudit.count({ where: { extendedStartedAt: { gt: new Date(Date.now() - 3_600_000) } } }),
    prisma.seoAudit.count({ where: { extendedStatus: "RUNNING", extendedStartedAt: { gt: fresh } } }),
  ]);
  if (lastHour >= PER_HOUR) return { error: "Der er lavet mange udvidede analyser den sidste time. Prøv igen lidt senere.", status: 429 };
  if (running >= AT_ONCE) return { error: "Vent til en af de udvidede analyser, der kører, er færdig.", status: 429 };
  const claimed = await prisma.seoAudit.updateMany({
    where: { id, status: "DONE", OR: [{ extendedStatus: null }, { extendedStatus: { in: ["DONE", "FAILED"] } }, { extendedStartedAt: { lte: fresh } }] },
    data: { extendedStatus: "RUNNING", extendedError: null, extendedStartedAt: new Date(), extendedFinishedAt: null, extended: Prisma.DbNull },
  });
  return claimed.count ? true : { error: "Den udvidede analyse kører allerede.", status: 409 };
}

/** Hands a run to a fresh function call; if that can't be reached, the run is marked failed (it can be started again). */
export async function continueExtended(id: string): Promise<void> {
  const secret = process.env.CRON_SECRET;
  try {
    if (!secret || !process.env.APP_BASE_URL) throw new Error("ingen intern adresse");
    const res = await fetch(`${getAppBaseUrl()}/api/internal/seo-extended`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(15_000),
      redirect: "manual",
    });
    if (!res.ok) throw new Error(`svar ${res.status}`);
  } catch (err) {
    console.error("[seo-audit] den udvidede analyse kunne ikke fortsætte", err instanceof Error ? err.message : err);
    await prisma.seoAudit.updateMany({ where: { id, extendedStatus: "RUNNING" }, data: { extendedStatus: "FAILED", extendedError: "Gennemgangen af hele siden tog for lang tid. Prøv igen.", extendedFinishedAt: new Date() } }).catch(() => {});
  }
}
