import { NextResponse } from "next/server";
import { guardSiteAdmin } from "@/lib/sites/access";

/** POST: a form sent from the preview - answered like the real one, but nothing is kept or sent. Admins only. */
export async function POST() {
  if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  return NextResponse.json({ ok: true, preview: true });
}
