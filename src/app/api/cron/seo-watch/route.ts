import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { prisma } from "@/lib/db";
import { WATCH_EVERY_MS, WATCH_STALE_MS } from "@/lib/sites/seo-watch";
import { runSeoCheck } from "@/lib/sites/seo-watch-run";

/*
 * The weekly SEO watch (lib/sites/seo-watch.ts): every second hour, the
 * published site that has waited longest for its watch - and is due (none in
 * the last 6.5 days, none running) - is watched, one per run so it fits in
 * the function's time. That is up to 12 sites a day; the SEO agent rings the
 * bell when it has new suggestions.
 */

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sites = await prisma.site.findMany({
    where: { liveVersion: { not: null } },
    select: { id: true, seoChecks: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, status: true } } },
  });
  const now = Date.now();
  const due = sites
    .filter((s) => {
      const last = s.seoChecks[0];
      if (!last) return true;
      if (last.status === "RUNNING" && now - last.createdAt.getTime() < WATCH_STALE_MS) return false;
      return now - last.createdAt.getTime() > WATCH_EVERY_MS;
    })
    .sort((a, b) => (a.seoChecks[0]?.createdAt.getTime() ?? 0) - (b.seoChecks[0]?.createdAt.getTime() ?? 0));
  const next = due[0];
  if (!next) return NextResponse.json({ ok: true, watched: null, waiting: 0 });
  const row = await prisma.siteSeoCheck.create({ data: { siteId: next.id, trigger: "uge", createdByName: "SEO-agenten" } });
  await runSeoCheck(row.id, "SEO-agenten");
  return NextResponse.json({ ok: true, watched: next.id, waiting: due.length - 1 });
}
