import { NextResponse, after, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { prisma } from "@/lib/db";
import { runDeepAudit } from "@/lib/seo-audit/deep";

export const runtime = "nodejs";
// The second half runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/*
 * POST { id } → { ok }: runs an analysis's second half ("i dybden") that lib/seo-audit/deep-start.ts has already
 * claimed. Internal only: "Authorization: Bearer <CRON_SECRET>". Answers at once, so the caller isn't held.
 */
export async function POST(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" && body.id.length < 40 ? body.id : null;
  if (!id) return NextResponse.json({ error: "id" }, { status: 400 });
  const audit = await prisma.seoAudit.findUnique({ where: { id }, select: { deepStatus: true, createdBy: { select: { name: true } } } });
  if (!audit || audit.deepStatus !== "RUNNING") return NextResponse.json({ error: "not claimed" }, { status: 409 });
  after(() => runDeepAudit(id, audit.createdBy?.name ?? "Arpo"));
  return NextResponse.json({ ok: true });
}
