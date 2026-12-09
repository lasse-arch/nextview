import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { sitesWithMetaAds, syncSiteAds } from "@/lib/sites/ad-sync";

/* Each night: the ads Arpo made in Meta, their numbers per day copied into SiteAdDay (lib/sites/ad-sync.ts). Read only. */

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const done: { site: string; ok: boolean; rows?: number }[] = [];
  for (const id of await sitesWithMetaAds()) {
    const r = await syncSiteAds(id).catch(() => ({ ok: false as const, error: "fejl" }));
    done.push({ site: id, ok: r.ok, rows: r.ok ? r.rows : undefined });
  }
  return NextResponse.json({ ok: true, done });
}
