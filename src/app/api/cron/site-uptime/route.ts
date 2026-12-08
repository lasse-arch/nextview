import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { uptimeAll } from "@/lib/sites/uptime";

/*
 * Every 10 minutes: is every published site up (lib/sites/uptime.ts)? Down twice in a row rings the bell, up again
 * rings it too. Only Vercel's cron (CRON_SECRET).
 */

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const r = await uptimeAll(240_000);
  return NextResponse.json({ ok: true, ...r });
}
