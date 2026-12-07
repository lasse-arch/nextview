import { NextResponse } from "next/server";
import { tooManyFrom } from "@/lib/ip-limit";
import { leadOfTourLink, openTourLink } from "@/lib/sites/tour-link";

export const runtime = "nodejs";

/*
 * GET: a family's own link to the school's virtual tour (lib/sites/tour-link.ts) - noted under their message, then
 * on to the tour. Public (it's opened from a mail), rate limited, and a link that isn't one of ours gets nothing.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };
  if (tooManyFrom(request, "rundvisning", 30)) return new Response("For mange på en gang. Prøv igen om lidt.", { status: 429, headers });
  const lead = leadOfTourLink((await params).token);
  const to = lead ? await openTourLink(lead) : null;
  if (!to) return new Response("Linket virker ikke længere.", { status: 404, headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });
  return NextResponse.redirect(to, { status: 302, headers });
}
