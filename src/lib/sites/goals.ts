import "server-only";
import { prisma } from "@/lib/db";
import { siteDashboard } from "./customer-stats";
import { goalReached, isGoalKind, type GoalView } from "./goals-shared";
import type { SiteContent } from "./content";

/*
 * A site's goals with where they stand now (goals-shared.ts). A place is the newest day's place on Google from the
 * daily measurement (SiteRank, the last 3 days); a number is the site's own counts over the last 30 days. An active
 * goal that has been reached is marked as reached here, the first time anyone looks. The caller has checked who is
 * asking: the team (guardSiteAdmin) or a customer on the site's own deal with the stats role.
 */

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** The newest place for each word (null = not in the first 30), from the last 3 days. */
export async function placesNow(siteId: string, words: string[]): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  if (!words.length) return out;
  const rows = await prisma.siteRank.findMany({ where: { siteId, query: { in: words }, day: { gte: new Date(Date.now() - 3 * DAY) } }, orderBy: { day: "desc" }, select: { query: true, position: true } });
  for (const r of rows) if (!out.has(r.query)) out.set(r.query, r.position);
  return out;
}

/** The goals, newest first: `customer` leaves out stopped ones and those reached more than 90 days ago. */
export async function goalsOf(siteId: string, content: SiteContent | null, customer = false): Promise<GoalView[]> {
  const rows = await prisma.siteGoal.findMany({
    where: customer ? { siteId, OR: [{ status: "aktiv" }, { status: "naaet", reachedAt: { gte: new Date(Date.now() - 90 * DAY) } }] } : { siteId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const goals = rows.filter((r) => isGoalKind(r.kind));
  if (!goals.length) return [];
  const places = await placesNow(siteId, goals.filter((g) => g.kind === "placering" && g.query).map((g) => g.query!));
  const counting = goals.some((g) => g.kind !== "placering");
  const dash = counting ? await siteDashboard(siteId, content, { from: ymd(new Date(Date.now() - 30 * DAY)), to: ymd(new Date(Date.now() - DAY)) }, { front: "", phone: "", mail: "", form: "" }).catch(() => null) : null;
  const views = goals.map((r): GoalView => {
    const current = r.kind === "placering" ? (places.get(r.query ?? "") ?? null) : !dash ? null : r.kind === "henvendelser" ? dash.leads : r.kind === "handlinger" ? dash.actions : dash.visits;
    return {
      id: r.id,
      kind: r.kind as GoalView["kind"],
      query: r.query,
      target: r.target,
      start: r.startValue,
      current,
      note: r.note,
      status: (["aktiv", "naaet", "stoppet"].includes(r.status) ? r.status : "aktiv") as GoalView["status"],
      reachedAt: r.reachedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  });
  // Reached: marked once, so it stays reached even if the number falls back later.
  const reached = views.filter((g) => g.status === "aktiv" && (g.kind !== "placering" || places.has(g.query ?? "")) && (g.kind === "placering" || dash) && goalReached(g));
  if (reached.length) {
    const now = new Date();
    await prisma.siteGoal.updateMany({ where: { id: { in: reached.map((g) => g.id) }, status: "aktiv" }, data: { status: "naaet", reachedAt: now } }).catch(() => null);
    for (const g of reached) Object.assign(g, { status: "naaet", reachedAt: now.toISOString() });
  }
  return views;
}

/** A goal's value right now (its starting point when it is set). */
export async function valueNow(siteId: string, kind: GoalView["kind"], query: string | null): Promise<number | null> {
  if (kind === "placering") return (await placesNow(siteId, query ? [query] : [])).get(query ?? "") ?? null;
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { liveVersion: true } });
  const live = site?.liveVersion != null ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: site.liveVersion } }, select: { content: true } }) : null;
  const dash = await siteDashboard(siteId, (live?.content ?? null) as unknown as SiteContent | null, { from: ymd(new Date(Date.now() - 30 * DAY)), to: ymd(new Date(Date.now() - DAY)) }, { front: "", phone: "", mail: "", form: "" }).catch(() => null);
  if (!dash) return null;
  return kind === "henvendelser" ? dash.leads : kind === "handlinger" ? dash.actions : dash.visits;
}
