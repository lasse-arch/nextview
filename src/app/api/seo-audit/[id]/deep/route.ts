import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runDeepAudit } from "@/lib/seo-audit/deep";
import { claimDeep } from "@/lib/seo-audit/deep-start";

export const runtime = "nodejs";
// The second half runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/*
 * POST → { ok }: starts an analysis's second half ("i dybden", lib/seo-audit/deep.ts) from the report page - when
 * the server's own start (deep-start.ts) didn't happen, or to try again after it failed. The team only
 * (getCurrentUser); limits and the one-start-wins claim in claimDeep. Read-only towards the site.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const { id } = await params;
  const claimed = await claimDeep(String(id));
  if (claimed !== true) return NextResponse.json({ error: claimed.error }, { status: claimed.status });
  after(() => runDeepAudit(String(id), user.name));
  return NextResponse.json({ ok: true });
}
