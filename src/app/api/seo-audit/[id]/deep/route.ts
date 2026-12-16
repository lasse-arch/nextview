import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { runDeepAudit } from "@/lib/seo-audit/deep";
import { DEEP_STALE_MS } from "@/lib/seo-audit/deep-state";

export const runtime = "nodejs";
// The extended analysis runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/** Extended analyses the team may start an hour, and at the same time (each reads 40 pages and runs three nextviewAI parts). Every new analysis starts one by itself. */
const PER_HOUR = 12;
const AT_ONCE = 2;

/*
 * POST → { ok }: starts "Udvidet" on a finished analysis (lib/seo-audit/deep.ts).
 * The team only (getCurrentUser). Read-only towards the site.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const { id } = await params;
  const audit = await prisma.seoAudit.findUnique({ where: { id }, select: { id: true, status: true, deepStatus: true, deepStartedAt: true } });
  if (!audit || audit.status !== "DONE") return NextResponse.json({ error: "Analysen findes ikke eller er ikke færdig." }, { status: 404 });
  const fresh = new Date(Date.now() - DEEP_STALE_MS);
  if (audit.deepStatus === "RUNNING" && audit.deepStartedAt && audit.deepStartedAt > fresh) return NextResponse.json({ error: "Den udvidede analyse kører allerede." }, { status: 409 });

  const [lastHour, running] = await Promise.all([
    prisma.seoAudit.count({ where: { deepStartedAt: { gt: new Date(Date.now() - 3_600_000) } } }),
    prisma.seoAudit.count({ where: { deepStatus: "RUNNING", deepStartedAt: { gt: fresh } } }),
  ]);
  if (lastHour >= PER_HOUR) return NextResponse.json({ error: "Der er lavet mange udvidede analyser den sidste time. Prøv igen lidt senere." }, { status: 429 });
  if (running >= AT_ONCE) return NextResponse.json({ error: "Vent til en af de udvidede analyser, der kører, er færdig." }, { status: 429 });

  // Only one start wins if two clicks race: the row must still be in the state we read.
  const claimed = await prisma.seoAudit.updateMany({
    where: { id, status: "DONE", OR: [{ deepStatus: null }, { deepStatus: { in: ["DONE", "FAILED"] } }, { deepStartedAt: { lte: fresh } }] },
    data: { deepStatus: "RUNNING", deepError: null, deepStartedAt: new Date(), deepFinishedAt: null },
  });
  if (!claimed.count) return NextResponse.json({ error: "Den udvidede analyse kører allerede." }, { status: 409 });
  after(() => runDeepAudit(id, user.name));
  return NextResponse.json({ ok: true });
}
