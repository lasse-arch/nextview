import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { prisma } from "@/lib/db";
import { siteResults } from "@/lib/sites/results";
import type { SiteContent } from "@/lib/sites/content";
import { ringBell } from "@/lib/team-notifications";

/*
 * The Website-builder speaks up by itself: once a week, for each published
 * site, Arpo reads the last 30 days' numbers (lib/sites/results.ts - no AI, so
 * it costs nothing) and, when there are suggestions the admins haven't been
 * told about yet, rings the bell with a link straight to the site's Resultater.
 * The same suggestion is not repeated every week: Site.tipsTold remembers which
 * were told and when (by their title without its numbers, which move from week
 * to week), and one still there after 8 weeks is told again.
 */

export const maxDuration = 300;

const KNOWN_DAYS = 56;
/** "Mange stopper før blok 4 på Forsiden" and "... 31% ..." are the same suggestion. */
const keyOf = (title: string) => title.replace(/\d+/g, "#").toLowerCase();

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sites = await prisma.site.findMany({ where: { liveVersion: { not: null } }, select: { id: true, name: true, liveVersion: true, tipsTold: true } });
  const rung: string[] = [];
  for (const s of sites) {
    try {
      const live = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: s.id, number: s.liveVersion! } }, select: { content: true } });
      const r = await siteResults(s.id, (live?.content ?? null) as unknown as SiteContent | null);
      const warn = r.insights.filter((x) => x.level === "warn");
      if (!warn.length) continue;
      const now = Date.now();
      const told: Record<string, string> = {};
      // Only what was told within the last 8 weeks still counts as known.
      for (const [k, at] of Object.entries((s.tipsTold ?? {}) as Record<string, string>)) if (now - Date.parse(at) < KNOWN_DAYS * 86_400_000) told[k] = at;
      const fresh = warn.filter((x) => !told[keyOf(x.title)]);
      if (!fresh.length) continue;
      await ringBell({
        kind: "tips",
        title: `${fresh.length === 1 ? "Et nyt forslag" : `${fresh.length} nye forslag`} til hjemmesiden ${s.name}`,
        text: fresh.map((x) => x.title).join(". "),
        href: `/arpo/hjemmesider/${s.id}?fane=resultater`,
        tourSlug: `site:${s.id}`,
        audience: "admin",
      });
      for (const x of fresh) told[keyOf(x.title)] = new Date(now).toISOString();
      await prisma.site.update({ where: { id: s.id }, data: { tipsTold: told } });
      rung.push(s.id);
    } catch (err) {
      console.error("[site-tips]", s.id, err instanceof Error ? err.message : err);
    }
  }
  return NextResponse.json({ sites: sites.length, rung });
}
