import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runExtended } from "@/lib/seo-audit/extended";
import { claimExtended, continueExtended } from "@/lib/seo-audit/extended-start";

export const runtime = "nodejs";
// The extended analysis runs after the answer (after()), within this function's time; longer runs carry on in a fresh call.
export const maxDuration = 300;

/*
 * POST → { ok }: starts "Udvidet analyse" (lib/seo-audit/extended.ts) on a finished analysis. The team only
 * (getCurrentUser); it costs money, so limits per hour and at once, and one start wins (claimExtended).
 * Read-only towards the site.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const { id } = await params;
  const claimed = await claimExtended(String(id));
  if (claimed !== true) return NextResponse.json({ error: claimed.error }, { status: claimed.status });
  after(async () => {
    if ((await runExtended(String(id), user.name)) === "continue") await continueExtended(String(id));
  });
  return NextResponse.json({ ok: true });
}
