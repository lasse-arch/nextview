import { NextResponse, after, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { prisma } from "@/lib/db";
import { runExtended } from "@/lib/seo-audit/extended";
import { continueExtended } from "@/lib/seo-audit/extended-start";

export const runtime = "nodejs";
export const maxDuration = 300;

/*
 * POST { id } → { ok }: carries on an extended analysis that is already running (its work is saved on the row).
 * Internal only: "Authorization: Bearer <CRON_SECRET>". Answers at once, so the caller isn't held.
 */
export async function POST(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" && body.id.length < 40 ? body.id : null;
  if (!id) return NextResponse.json({ error: "id" }, { status: 400 });
  const audit = await prisma.seoAudit.findUnique({ where: { id }, select: { extendedStatus: true, createdBy: { select: { name: true } } } });
  if (!audit || audit.extendedStatus !== "RUNNING") return NextResponse.json({ error: "not running" }, { status: 409 });
  after(async () => {
    if ((await runExtended(id, audit.createdBy?.name ?? "Arpo")) === "continue") await continueExtended(id);
  });
  return NextResponse.json({ ok: true });
}
