import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { launchWatchAll } from "@/lib/sites/launch-watch";

/*
 * Every morning, after the day's places are measured (site-ranks at 04:40):
 * the first 30 days after a site's domain was moved - a word that has fallen
 * more than it normally moves, and addresses visitors ask for that the new
 * site doesn't have, to the bell - and on day 32 the before-and-after report
 * as a draft (lib/sites/launch-watch.ts). Only Vercel's cron (CRON_SECRET).
 */

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const r = await launchWatchAll(270_000);
  return NextResponse.json({ ok: true, ...r });
}
