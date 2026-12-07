import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { rankAllSites } from "@/lib/sites/site-ranks";

/*
 * Once a day: every live site's search words searched on google.dk through
 * DataForSEO (lib/sites/site-ranks.ts), one row per word and day. Does nothing
 * without DataForSEO's keys. Only Vercel's cron (CRON_SECRET).
 */

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const r = await rankAllSites();
  return NextResponse.json({ ok: true, ...r });
}
