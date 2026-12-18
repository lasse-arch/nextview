import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { runPrelaunch } from "@/lib/sites/prelaunch";
import type { PrelaunchResult, PrelaunchTicks, PrelaunchView } from "@/lib/sites/prelaunch-shared";

export const runtime = "nodejs";
// The review runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/*
 * "Tjek og ret" for one site (lib/sites/prelaunch.ts):
 *   GET   the latest review and the team's ticks (the editor asks while one runs),
 *   POST  starts a review of the draft now (only new or changed texts are read
 *         by nextviewAI, unless the body is {fresh: true}).
 * Admins only, like the Website-builder. Nothing is published: Arpo builds the
 * pages in memory. One at a time per site, at most one per site every 10
 * minutes, and 6 an hour for the whole team (each asks nextviewAI).
 */

const STALE_MS = 6 * 60_000;
const PER_HOUR = 6;

async function viewOf(siteId: string): Promise<PrelaunchView> {
  const [row, site] = await Promise.all([prisma.sitePrelaunch.findFirst({ where: { siteId }, orderBy: { createdAt: "desc" } }), prisma.site.findUnique({ where: { id: siteId }, select: { prelaunchTicks: true } })]);
  const stale = row?.status === "RUNNING" && Date.now() - row.createdAt.getTime() > STALE_MS;
  return {
    run: row
      ? { id: row.id, status: stale ? "FAILED" : row.status, error: stale ? "Gennemgangen blev ikke færdig. Prøv igen." : row.error, result: (row.result as PrelaunchResult | null) ?? null, costUsd: row.costUsd, createdByName: row.createdByName, createdAt: row.createdAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null }
      : null,
    ticks: ((site?.prelaunchTicks ?? {}) as PrelaunchTicks) || {},
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  return NextResponse.json(await viewOf((await params).id), { headers: { "cache-control": "private, no-store" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await guardSiteAdmin();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const { id } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { id: true } });
  if (!site) return NextResponse.json({ error: "Ukendt hjemmeside." }, { status: 404 });
  const [running, recent, lastHour] = await Promise.all([
    prisma.sitePrelaunch.count({ where: { siteId: id, status: "RUNNING", createdAt: { gt: new Date(Date.now() - STALE_MS) } } }),
    prisma.sitePrelaunch.count({ where: { siteId: id, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } }),
    prisma.sitePrelaunch.count({ where: { createdAt: { gt: new Date(Date.now() - 3_600_000) } } }),
  ]);
  if (running) return NextResponse.json({ error: "Der kører allerede en gennemgang." }, { status: 429 });
  if (recent) return NextResponse.json({ error: "Siden er lige gennemgået. Vent ti minutter." }, { status: 429 });
  if (lastHour >= PER_HOUR) return NextResponse.json({ error: "Der er lavet mange gennemgange den sidste time. Prøv igen lidt senere." }, { status: 429 });
  // {fresh: true} = read every text again instead of only the new or changed ones.
  const fresh = ((await request.json().catch(() => null)) as { fresh?: unknown } | null)?.fresh === true;
  const row = await prisma.sitePrelaunch.create({ data: { siteId: id, createdByName: user.name } });
  after(() => runPrelaunch(row.id, user.name, fresh));
  return NextResponse.json({ id: row.id });
}
