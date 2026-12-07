import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { monthName, lastWholeMonth, writeDueReports } from "@/lib/sites/monthly-report";
import { ringBell } from "@/lib/team-notifications";

/*
 * The 4th to the 8th of each month: last month's report written as a draft for
 * every published site that has none yet (lib/sites/monthly-report.ts) - from
 * the 4th, because Google's numbers are a few days behind; the later days pick
 * up what didn't fit. Nothing reaches a customer before the team approves it.
 * Only Vercel's cron (CRON_SECRET).
 */

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const r = await writeDueReports();
  if (r.written) await ringBell({ kind: "tips", title: "Månedsrapporter klar til at blive læst", text: `${r.written} ${r.written === 1 ? "rapport" : "rapporter"} for ${monthName(lastWholeMonth())} er skrevet. Læs dem og godkend under Hjemmesider, Månedsrapport.`, href: "/arpo/hjemmesider" });
  return NextResponse.json({ ok: true, ...r });
}
