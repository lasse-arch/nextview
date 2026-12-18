import "server-only";
import { googleApi, serviceAccountEmail } from "@/lib/google-workspace";
import type { GscReport } from "./seo-watch";

/*
 * Google Search Console for the SEO watch: what people searched for on Google
 * when the site was shown, clicks, and the average place - the last 28 days
 * against the 28 before. No key and no customer login: Arpo's own Google
 * service account (lib/google-workspace.ts, Vercel's OIDC federation) reads
 * with the read-only scope, and only the properties the customer (or we) have
 * added that account to as a user with restricted access. Nothing is written.
 */

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const API = "https://www.googleapis.com/webmasters/v3";

export const searchConsoleAccount = serviceAccountEmail;

const call = <T,>(path: string, body?: object) => googleApi<T>(SCOPE, `${API}${path}`, body);

/** The property for this host the service account may read: the domain property first, then the address with or without www. */
async function propertyFor(host: string): Promise<string | null> {
  return pick(host, (await propertiesSeen()).filter((x) => x.permission !== "siteUnverifiedUser").map((x) => x.url));
}

/** Every Search Console property the service account has been added to, with its permission. */
async function propertiesSeen(): Promise<{ url: string; permission: string }[]> {
  const r = await call<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>("/sites");
  if (!r.ok) throw new Error(`Search Console svarede ${r.status}.`);
  return (r.data?.siteEntry ?? []).map((x) => ({ url: x.siteUrl, permission: x.permissionLevel }));
}

function pick(host: string, mine: string[]): string | null {
  const bare = host.replace(/^www\./, "");
  return (
    mine.find((u) => u === `sc-domain:${bare}`) ??
    mine.find((u) => u === `https://${host}/` || u === `https://${bare}/` || u === `https://www.${bare}/`) ??
    mine.find((u) => u === `http://${host}/` || u === `http://${bare}/`) ??
    null
  );
}

/**
 * Is Arpo connected to this host's Search Console? Only looks the property up (no numbers read): "off" = Arpo has no
 * Google account set up, "no-access" = the account has not been added to a property for this host (account = the
 * address to add), "ok" = connected (property = the one Arpo reads).
 */
export async function searchConsoleLink(host: string): Promise<{ state: "off" } | { state: "no-access"; account: string; host: string; seen: string[] } | { state: "ok"; property: string } | { state: "error"; why?: string }> {
  const account = serviceAccountEmail();
  if (!account) return { state: "off" };
  try {
    const all = await propertiesSeen();
    const property = pick(host, all.filter((x) => x.permission !== "siteUnverifiedUser").map((x) => x.url));
    // What the account can see, so the team can tell a wrong address or a missing yes from Google apart.
    return property ? { state: "ok", property } : { state: "no-access", account, host, seen: all.map((x) => `${x.url.replace(/^sc-domain:/, "Domæne: ")}${x.permission === "siteUnverifiedUser" ? " (ikke bekræftet)" : ""}`).slice(0, 30) };
  } catch (e) {
    return { state: "error", why: e instanceof Error ? e.message.slice(0, 200) : undefined };
  }
}

const day = (d: Date) => d.toISOString().slice(0, 10);
type Row = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

async function rows(property: string, dimension: "query" | "page", from: Date, to: Date): Promise<Row[]> {
  const r = await call<{ rows?: Row[] }>(`/sites/${encodeURIComponent(property)}/searchAnalytics/query`, { startDate: day(from), endDate: day(to), dimensions: [dimension], rowLimit: 250, dataState: "final" });
  if (!r.ok) throw new Error(`Search Console svarede ${r.status}.`);
  return r.data?.rows ?? [];
}

/** The last 28 days (Google's numbers are about three days behind) against the 28 before - or why there are none. */
export async function searchConsoleReport(host: string): Promise<GscReport> {
  if (!serviceAccountEmail()) return { state: "off" };
  let property: string | null;
  try {
    property = await propertyFor(host);
  } catch (err) {
    return { state: "error", error: err instanceof Error ? err.message.slice(0, 200) : "Search Console svarede ikke." };
  }
  if (!property) return { state: "no-access" };
  try {
    const end = new Date(Date.now() - 3 * 86_400_000);
    const start = new Date(end.getTime() - 27 * 86_400_000);
    const prevEnd = new Date(start.getTime() - 86_400_000);
    const prevStart = new Date(prevEnd.getTime() - 27 * 86_400_000);
    const [q, qPrev, p, pPrev] = await Promise.all([rows(property, "query", start, end), rows(property, "query", prevStart, prevEnd), rows(property, "page", start, end), rows(property, "page", prevStart, prevEnd)]);
    const before = (list: Row[]) => new Map(list.map((r) => [r.keys[0], r]));
    const qb = before(qPrev);
    const pb = before(pPrev);
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      state: "ok",
      property,
      from: day(start),
      to: day(end),
      totals: { clicks: q.reduce((a, r) => a + r.clicks, 0), impressions: q.reduce((a, r) => a + r.impressions, 0), prevClicks: qPrev.reduce((a, r) => a + r.clicks, 0), prevImpressions: qPrev.reduce((a, r) => a + r.impressions, 0) },
      queries: q.slice(0, 100).map((r) => ({ query: r.keys[0].slice(0, 120), clicks: r.clicks, impressions: r.impressions, position: round(r.position), prevPosition: qb.has(r.keys[0]) ? round(qb.get(r.keys[0])!.position) : null, prevClicks: qb.get(r.keys[0])?.clicks ?? null })),
      pages: p.slice(0, 50).map((r) => ({ url: r.keys[0].slice(0, 300), clicks: r.clicks, impressions: r.impressions, position: round(r.position), prevClicks: pb.get(r.keys[0])?.clicks ?? null, prevImpressions: pb.get(r.keys[0])?.impressions ?? null })),
    };
  } catch (err) {
    return { state: "error", property, error: err instanceof Error ? err.message.slice(0, 200) : "Search Console svarede ikke." };
  }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One page's clicks, impressions and average place in a window (or the whole site's, without a page) - for a
 * change's before and after (lib/sites/seo-changes.ts). The page is matched with and without www and a trailing /.
 */
export async function gscTotals(property: string, from: Date, to: Date, page?: { host: string; slug: string }): Promise<{ clicks: number; impressions: number; position: number }> {
  const bare = page?.host.replace(/^www\./, "");
  const path = page ? page.slug.replace(/^\/+|\/+$/g, "") : "";
  const filter = page ? [{ filters: [{ dimension: "page", operator: "includingRegex", expression: `^https?://(www\\.)?${escape(bare!)}/${path ? `${escape(path)}/?` : ""}$` }] }] : undefined;
  const r = await call<{ rows?: Row[] }>(`/sites/${encodeURIComponent(property)}/searchAnalytics/query`, { startDate: day(from), endDate: day(to), dimensions: [], dimensionFilterGroups: filter, dataState: "final" });
  if (!r.ok) throw new Error(`Search Console svarede ${r.status}.`);
  const row = r.data?.rows?.[0];
  return { clicks: row?.clicks ?? 0, impressions: row?.impressions ?? 0, position: row ? Math.round(row.position * 10) / 10 : 0 };
}
