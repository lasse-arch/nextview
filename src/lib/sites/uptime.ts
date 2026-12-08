import "server-only";
import { prisma } from "@/lib/db";
import { safeFetch } from "@/lib/safe-fetch";
import { ringBell } from "@/lib/team-notifications";
import { launchDayOf } from "./launch-watch";
import { DOWN_AFTER, uptimeStep, type UptimeState } from "./uptime-shared";

/*
 * Is every published site up (api/cron/site-uptime, every 10 minutes): its Cloudflare address, and the customer's own
 * domain once it points to the site ("Domænet peger på den nye side" in Flytning og lancering). Two failed checks in a
 * row open an outage and ring the bell; the first good one closes it and says how long it lasted. A single slow
 * answer is not an alarm. Only public addresses (safeFetch); nothing from the answer is kept but its status.
 */

const LIMIT_MS = 10_000;

type Seen = { ok: boolean; reason: string; ms: number };

async function check(url: string): Promise<Seen> {
  const started = Date.now();
  try {
    const res = await safeFetch(url, { method: "GET", cache: "no-store", signal: AbortSignal.timeout(LIMIT_MS), headers: { "user-agent": "Nextview360-oppetid/1.0" } });
    void res.body?.cancel().catch(() => null);
    const ms = Date.now() - started;
    return res.status < 400 ? { ok: true, reason: `Svarer (${res.status})`, ms } : { ok: false, reason: `Svarer med fejl ${res.status}`, ms };
  } catch (err) {
    const ms = Date.now() - started;
    const name = err instanceof Error ? err.name : "";
    return { ok: false, reason: name === "TimeoutError" || name === "AbortError" ? `svarede ikke inden for ${LIMIT_MS / 1000} sek.` : "kunne ikke nås", ms };
  }
}

/** The addresses to watch: the published site, and the customer's domain once the DNS is moved. */
export async function uptimeTargets(site: { liveUrl: string | null; strategy: unknown; liveVersion: number | null; id: string }): Promise<string[]> {
  const out: string[] = [];
  if (site.liveUrl?.startsWith("https://")) out.push(site.liveUrl.replace(/\/*$/, "/"));
  if (launchDayOf(site.strategy) && site.liveVersion != null) {
    const v = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: site.id, number: site.liveVersion } }, select: { content: true } });
    const domain = String((v?.content as { domain?: unknown } | null)?.domain ?? "").trim().toLowerCase();
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) out.push(`https://${domain}/`);
  }
  return [...new Set(out)];
}

const minutes = (from: Date, to: Date) => Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));

/** One round over every published site. */
export async function uptimeAll(budgetMs = 240_000): Promise<{ sites: number; checked: number; down: number; opened: number; closed: number }> {
  const end = Date.now() + budgetMs;
  const sites = await prisma.site.findMany({ where: { liveVersion: { not: null } }, select: { id: true, name: true, liveUrl: true, liveVersion: true, strategy: true, uptime: true } });
  let checked = 0, down = 0, opened = 0, closed = 0;
  for (const s of sites) {
    if (Date.now() > end) break;
    const targets = await uptimeTargets(s);
    if (!targets.length) continue;
    const before = (s.uptime && typeof s.uptime === "object" ? s.uptime : {}) as Record<string, UptimeState>;
    const now = new Date();
    const results = await Promise.all(targets.map(async (url) => [url, await check(url)] as const));
    const after: Record<string, UptimeState> = {};
    for (const [url, seen] of results) {
      checked++;
      const step = uptimeStep(before[url], seen, now);
      after[url] = step.state;
      if (!seen.ok) down++;
      const href = `/arpo/hjemmesider/${s.id}?fane=udgiv`;
      if (step.open) {
        opened++;
        await prisma.siteOutage.create({ data: { siteId: s.id, url, reason: seen.reason, startedAt: step.since! } });
        await ringBell({ kind: "fejl", title: `${s.name} er nede`, text: `${url} ${seen.reason}, ${DOWN_AFTER} tjek i træk. Vi tjekker igen hvert 10. minut og siger til, når den er oppe.`, href });
      }
      if (step.close) {
        closed++;
        const open = await prisma.siteOutage.findFirst({ where: { siteId: s.id, url, endedAt: null }, orderBy: { startedAt: "desc" } });
        if (open) {
          await prisma.siteOutage.update({ where: { id: open.id }, data: { endedAt: now } });
          await ringBell({ kind: "fejl", title: `${s.name} er oppe igen`, text: `${url} svarer igen efter ${minutes(open.startedAt, now)} min.`, href });
        }
      }
    }
    // An address no longer watched (the domain changed): its open outage is over, without a bell.
    await prisma.siteOutage.updateMany({ where: { siteId: s.id, endedAt: null, url: { notIn: targets } }, data: { endedAt: now } });
    await prisma.site.update({ where: { id: s.id }, data: { uptime: after } });
  }
  return { sites: sites.length, checked, down, opened, closed };
}

export type UptimeView = {
  targets: { url: string; up: boolean | null; checkedAt: string | null; ms: number | null }[];
  /** Share of the last 30 days the site answered (outages over the time watched), null before the first check. */
  pct: number | null;
  outages: { url: string; reason: string; startedAt: string; endedAt: string | null }[];
};

/** For Udgivelse: how each address is now, the last 30 days' uptime and the outages. */
export async function uptimeOf(siteId: string): Promise<UptimeView> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { uptime: true, liveAt: true } });
  const state = (site?.uptime && typeof site.uptime === "object" ? site.uptime : {}) as Record<string, UptimeState>;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const outages = await prisma.siteOutage.findMany({ where: { siteId, OR: [{ endedAt: null }, { endedAt: { gte: since } }] }, orderBy: { startedAt: "desc" }, take: 20 });
  const targets = Object.entries(state).map(([url, s]) => ({ url, up: s.fails >= DOWN_AFTER ? false : s.checkedAt ? true : null, checkedAt: s.checkedAt ?? null, ms: s.ms ?? null }));
  let pct: number | null = null;
  const firstCheck = Object.values(state).map((s) => s.firstAt).filter((x): x is string => Boolean(x)).sort()[0];
  if (firstCheck) {
    const from = Math.max(since.getTime(), new Date(firstCheck).getTime());
    const span = Date.now() - from;
    // Down = any watched address down (the longest per moment is close enough: outages of the two addresses seldom overlap by chance).
    const downMs = outages.reduce((n, o) => n + Math.max(0, (o.endedAt ?? new Date()).getTime() - Math.max(o.startedAt.getTime(), from)), 0);
    pct = span > 0 ? Math.max(0, Math.min(100, 100 - (downMs / span) * 100)) : 100;
  }
  return { targets, pct, outages: outages.map((o) => ({ url: o.url, reason: o.reason, startedAt: o.startedAt.toISOString(), endedAt: o.endedAt?.toISOString() ?? null })) };
}
