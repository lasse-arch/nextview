import { cronAuthorized } from "@/lib/cron-auth";
import { NextResponse, type NextRequest } from "next/server";
import { sendDueFamilyMails } from "@/lib/sites/family-mail";

// Ønsk et besøg: the reminder the day before a visit and the thank-you the day after (sites with the mails on).
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await sendDueFamilyMails());
}
