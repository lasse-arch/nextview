import { cronAuthorized } from "@/lib/cron-auth";
import { NextResponse, type NextRequest } from "next/server";
import { checkLiveTours } from "@/lib/tour-smoke";

/** Daily: every live tour on tour.nextview360.dk is opened in a browser - one that doesn't start rings the bell (lib/tour-smoke.ts). */
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const r = await checkLiveTours();
  if (!r) return NextResponse.json({ ok: false, error: "Browseren kunne ikke starte" }, { status: 500 });
  return NextResponse.json({ ok: true, checked: r.checked, bad: r.bad.map((b) => b.slug) });
}
