import { cronAuthorized } from "@/lib/cron-auth";
import { NextResponse, type NextRequest } from "next/server";
import { sendDueFamilyMails } from "@/lib/sites/family-mail";
import { sealOldLeadTexts } from "@/lib/sites/leads-db";

// Ønsk et besøg: the reminder the day before a visit and the thank-you the day after (sites with the mails on).
// Also seals the forms' messages still stored as plain text (lib/sites/lead-crypt.ts).
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sealed = await sealOldLeadTexts().catch((err) => (console.error("sealOldLeadTexts", err instanceof Error ? err.message : err), 0));
  return NextResponse.json({ ...(await sendDueFamilyMails()), sealed });
}
