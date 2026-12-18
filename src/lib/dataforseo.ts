import "server-only";
import { prisma } from "@/lib/db";
import { readLimited, safeFetch } from "@/lib/safe-fetch";

/*
 * DataForSEO (api.dataforseo.com): Google's real results, search volumes and
 * competitors' estimated traffic, for Denmark in Danish. The API login and API
 * password live only in Vercel (DATAFORSEO_LOGIN, DATAFORSEO_PASSWORD) and go
 * in the Basic header - never in a URL, a log or an error message. Every call
 * is paid per task, so callers ask for what they need and volumes are kept 30
 * days (KeywordVolume). Without the keys everything here says "not set up"
 * and the callers carry on without it.
 */

const API = "https://api.dataforseo.com/v3";
/** Denmark, Danish. */
const DK = { location_code: 2208, language_code: "da" } as const;
const VOLUME_DAYS = 30;

export function dataForSeoReady(): boolean {
  return Boolean(process.env.DATAFORSEO_LOGIN && process.env.DATAFORSEO_PASSWORD);
}

export class DataForSeoError extends Error {}

/*
 * Out of money: DataForSEO answers 402, or a 402xx status code / a message about funds, balance or payment, when the
 * account is empty - and every placing, volume and competitor check stops. Arpo keeps that it happened (an
 * IntegrationSetting, the time it was first seen) so the admins see a red notice at the top of Arpo (layout.tsx) until
 * a call goes through again, which clears it. Nothing about the account or the keys is kept, only the time.
 */
const NO_FUNDS_KEY = "DATAFORSEO_NO_FUNDS";
const NO_FUNDS_TEXT = "Der er ikke flere penge på DataForSEO-kontoen. Fyld op på app.dataforseo.com - indtil da opdateres placeringer og søgevolumen ikke.";
const isNoFunds = (code: number, message: string) => code === 402 || (code >= 40200 && code < 40300) || /fund|balance|payment|insufficient|money/i.test(message);
/** Known in this server: the notice is there (skips a write on every call that goes through). */
let noFundsKnown: boolean | null = null;

async function markNoFunds(): Promise<never> {
  noFundsKnown = true;
  await prisma.integrationSetting.upsert({ where: { key: NO_FUNDS_KEY }, create: { key: NO_FUNDS_KEY, value: new Date().toISOString() }, update: {} }).catch(() => {});
  throw new DataForSeoError(NO_FUNDS_TEXT);
}

async function clearNoFunds() {
  if (noFundsKnown === false) return;
  noFundsKnown = false;
  await prisma.integrationSetting.deleteMany({ where: { key: NO_FUNDS_KEY } }).catch(() => {});
}

/** Since when DataForSEO has been out of money (null: it isn't, as far as Arpo knows). For the notice in Arpo. */
export async function dataForSeoOutOfFunds(): Promise<Date | null> {
  if (!dataForSeoReady()) return null;
  const row = await prisma.integrationSetting.findUnique({ where: { key: NO_FUNDS_KEY }, select: { value: true } }).catch(() => null);
  const at = row?.value ? new Date(row.value) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

type Task<T> = { id?: string; status_code: number; status_message: string; cost?: number; result: T[] | null };
type Envelope<T> = { status_code: number; status_message: string; cost?: number; tasks?: Task<T>[] };

/** One live task. Throws DataForSeoError with a short Danish reason (never the credentials). */
export async function call<T>(path: string, task: object | null, timeoutMs = 60_000): Promise<{ result: T[]; cost: number; id: string | null }> {
  const login = process.env.DATAFORSEO_LOGIN;
  const password = process.env.DATAFORSEO_PASSWORD;
  if (!login || !password) throw new DataForSeoError("DataForSEO er ikke sat op (DATAFORSEO_LOGIN og DATAFORSEO_PASSWORD i Vercel).");
  let res: Response;
  try {
    res = await safeFetch(`${API}${path}`, {
      method: task ? "POST" : "GET",
      headers: { Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`, ...(task ? { "Content-Type": "application/json" } : {}) },
      ...(task ? { body: JSON.stringify([task]) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
      maxRedirects: 0,
    });
  } catch {
    throw new DataForSeoError("DataForSEO svarede ikke.");
  }
  if (res.status === 401) throw new DataForSeoError("DataForSEO afviste login (tjek API-login og API-password i Vercel).");
  if (res.status === 402) return markNoFunds();
  const body = await readLimited(res, 20_000_000).catch(() => Buffer.alloc(0));
  let env: Envelope<T>;
  try {
    env = JSON.parse(body.toString("utf8")) as Envelope<T>;
  } catch {
    throw new DataForSeoError(`DataForSEO svarede ${res.status}.`);
  }
  const t = env.tasks?.[0];
  if (isNoFunds(Number(env.status_code), String(env.status_message ?? "")) || (t && isNoFunds(Number(t.status_code), String(t.status_message ?? "")))) return markNoFunds();
  if (env.status_code !== 20000 || !t) throw new DataForSeoError(`DataForSEO: ${String(env.status_message ?? res.status).slice(0, 120)}`);
  // 20100: a queued task was created (task_post) - its result is fetched later with its id.
  if (t.status_code !== 20000 && t.status_code !== 20100) throw new DataForSeoError(`DataForSEO: ${String(t.status_message).slice(0, 120)}`);
  await clearNoFunds();
  return { result: t.result ?? [], cost: Number(t.cost ?? env.cost ?? 0), id: t.id ?? null };
}

// ---- Google's results ----

export type SerpItem = { rank: number; domain: string; url: string; title: string };

/** The organic results for a search on google.dk (desktop), the first `depth` (paid per 10). */
export async function googleResults(keyword: string, depth = 30): Promise<{ items: SerpItem[]; cost: number }> {
  type R = { items?: { type: string; rank_group: number; domain?: string; url?: string; title?: string }[] | null };
  const { result, cost } = await call<R>("/serp/google/organic/live/regular", { keyword: keyword.slice(0, 200), ...DK, device: "desktop", depth });
  const items = (result[0]?.items ?? [])
    .filter((i) => i.type === "organic" && i.url)
    .map((i) => ({ rank: i.rank_group, domain: (i.domain ?? "").replace(/^www\./, "").toLowerCase(), url: i.url!, title: (i.title ?? "").slice(0, 200) }));
  return { items, cost };
}

/** Where `host` (or a subdomain of it) is in the results, the first hit. */
export function placeOf(items: SerpItem[], host: string): SerpItem | null {
  const h = bare(host).replace(/:\d+$/, "");
  if (!h) return null;
  const hostOf = (i: SerpItem) => {
    // The result's own address too, in case Google's list names the domain differently (or not at all).
    let u = "";
    try {
      u = new URL(i.url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {}
    return [i.domain, u].filter(Boolean);
  };
  return items.find((i) => hostOf(i).some((d) => d === h || d.endsWith(`.${h}`))) ?? null;
}

// ---- On a phone, from the customer's town ----

/** Google's places in Denmark (postcodes and towns), kept 30 days in SiteCache - the list itself costs nothing. */
const PLACES_KEY = "dataforseo:serp-locations:dk";
type Place = { code: number; name: string; type: string };

async function danishPlaces(): Promise<Place[]> {
  const kept = await prisma.siteCache.findUnique({ where: { url: PLACES_KEY } });
  if (kept && Date.now() - kept.fetchedAt.getTime() < VOLUME_DAYS * 86_400_000) {
    try {
      return JSON.parse(kept.text) as Place[];
    } catch {
      /* fetch again */
    }
  }
  type R = { location_code: number; location_name: string; location_type: string };
  const { result } = await call<R>("/serp/google/locations/dk", null);
  const list = result.filter((r) => r.location_code && r.location_name).map((r) => ({ code: r.location_code, name: r.location_name, type: r.location_type }));
  if (list.length) {
    const text = JSON.stringify(list);
    await prisma.siteCache.upsert({ where: { url: PLACES_KEY }, create: { url: PLACES_KEY, text }, update: { text, fetchedAt: new Date() } }).catch(() => {});
  }
  return list;
}

/** Google's English names for the towns Danes write in Danish. */
const TOWN_NAMES: Record<string, string> = { "københavn": "copenhagen", "kobenhavn": "copenhagen", "århus": "aarhus", "ålborg": "aalborg" };
const townKey = (t: string) => {
  const k = t.trim().toLowerCase().replace(/\s+(c|k|n|s|v|ø|sv|nv)$/i, "");
  return TOWN_NAMES[k] ?? k;
};

/** Where a business is, as Google knows the place: its postcode first, then its town. Null when Google has neither. */
export async function placeFor(address: { zip?: string; city?: string } | null | undefined): Promise<{ code: number; name: string } | null> {
  if (!address || (!address.zip && !address.city)) return null;
  const places = await danishPlaces();
  const zip = (address.zip ?? "").replace(/\D/g, "");
  const byZip = zip.length === 4 ? places.find((p) => p.type === "Postal Code" && p.name.split(",")[0] === zip) : undefined;
  if (byZip) return { code: byZip.code, name: byZip.name };
  const town = address.city ? townKey(address.city) : "";
  const byTown = town ? (places.find((p) => p.type === "City" && p.name.split(",")[0].toLowerCase() === town) ?? places.find((p) => p.type === "Municipality" && p.name.split(",")[0].toLowerCase() === town)) : undefined;
  return byTown ? { code: byTown.code, name: byTown.name } : null;
}

export type PhoneResult = {
  /** The customer's place on the phone's first page, null = not there. */
  position: number | null;
  url: string | null;
  map: { shown: boolean; position: number | null };
  ai: { shown: boolean; cited: boolean };
};

/**
 * One search on a phone (Android) from a place (Google's location code, or all of Denmark), the first page only, with
 * Google's AI answer loaded: where the customer is, whether the map results are there and the customer among them,
 * and whether the AI answer is there and uses or names the customer. Costs 2 searches (the AI answer is one more).
 */
export async function phoneResult(keyword: string, place: number | null, host: string, name: string): Promise<{ result: PhoneResult; cost: number }> {
  type R = { items?: PhoneItem[] | null };
  const { result, cost } = await call<R>("/serp/google/organic/live/advanced", {
    keyword: keyword.slice(0, 200),
    location_code: place ?? DK.location_code,
    language_code: DK.language_code,
    device: "mobile",
    os: "android",
    depth: 10,
    load_async_ai_overview: true,
  });
  return { result: readPhone(result[0]?.items ?? [], host, name), cost };
}

type PhoneItem = { type: string; rank_group?: number; domain?: string; url?: string; title?: string; items?: unknown[] | null };

/** Reads one phone search's items (DataForSEO's advanced result) for the customer's host and name. */
export function readPhone(items: PhoneItem[], host: string, name: string): PhoneResult {
  const h = host.replace(/^www\./, "").toLowerCase();
  const ours = (d: string | undefined) => {
    const x = (d ?? "").replace(/^www\./, "").toLowerCase();
    return Boolean(x) && (x === h || x.endsWith(`.${h}`));
  };
  const plain = (s: string) => s.toLowerCase().replace(/[^a-zæøå0-9]+/g, " ").trim();
  const ourName = plain(name);
  const hit = items.find((i) => i.type === "organic" && ours(i.domain));
  const pack = items.filter((i) => i.type === "local_pack");
  const packHit = pack.findIndex((i) => ours(i.domain) || (ourName.length > 3 && plain(i.title ?? "").includes(ourName)));
  const overview = items.find((i) => i.type === "ai_overview");
  let cited = false;
  // The sources are deep in the answer (references, links); any domain or url of ours counts, and so does the name in its text.
  const walk = (v: unknown, depth: number): void => {
    if (cited || depth > 8 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const o = v as Record<string, unknown>;
    if (typeof o.domain === "string" && ours(o.domain)) cited = true;
    else if (typeof o.url === "string" && ours(hostOfUrl(o.url))) cited = true;
    else if (ourName.length > 3 && typeof o.text === "string" && plain(o.text).includes(ourName)) cited = true;
    for (const x of Object.values(o)) walk(x, depth + 1);
  };
  if (overview) walk(overview, 0);
  return { position: hit?.rank_group ?? null, url: hit?.url ?? null, map: { shown: pack.length > 0, position: packHit >= 0 ? packHit + 1 : null }, ai: { shown: Boolean(overview), cited } };
}

function hostOfUrl(u: string): string {
  try {
    return new URL(u).hostname;
  } catch {
    return "";
  }
}

// ---- Search volume ----

export type Volume = { keyword: string; volume: number | null; cpc: number | null; competition: string | null; monthly: { year: number; month: number; volume: number }[] };

const lower = (k: string) => k.trim().toLowerCase().replace(/\s+/g, " ");

/** Monthly searches on Google in Denmark for each word - from the 30-day store, the rest in one paid call. */
export async function searchVolumes(keywords: string[]): Promise<Map<string, Volume>> {
  const words = [...new Set(keywords.map(lower).filter((k) => k && k.length <= 80 && k.split(" ").length <= 10))].slice(0, 1000);
  const out = new Map<string, Volume>();
  if (!words.length) return out;
  const kept = await prisma.keywordVolume.findMany({ where: { keyword: { in: words }, fetchedAt: { gt: new Date(Date.now() - VOLUME_DAYS * 86_400_000) } } });
  for (const k of kept) out.set(k.keyword, { keyword: k.keyword, volume: k.volume, cpc: k.cpc, competition: k.competition, monthly: (k.monthly as Volume["monthly"] | null) ?? [] });
  const missing = words.filter((w) => !out.has(w));
  if (!missing.length || !dataForSeoReady()) return out;
  type R = { keyword: string; search_volume: number | null; cpc: number | null; competition: string | null; monthly_searches: { year: number; month: number; search_volume: number }[] | null };
  const { result } = await call<R>("/keywords_data/google_ads/search_volume/live", { keywords: missing, ...DK });
  for (const r of result) {
    const v: Volume = { keyword: lower(r.keyword), volume: r.search_volume ?? null, cpc: r.cpc ?? null, competition: r.competition ?? null, monthly: (r.monthly_searches ?? []).slice(0, 12).map((m) => ({ year: m.year, month: m.month, volume: m.search_volume })) };
    out.set(v.keyword, v);
    await prisma.keywordVolume
      .upsert({ where: { keyword: v.keyword }, create: { keyword: v.keyword, volume: v.volume, cpc: v.cpc, competition: v.competition, monthly: v.monthly, fetchedAt: new Date() }, update: { volume: v.volume, cpc: v.cpc, competition: v.competition, monthly: v.monthly, fetchedAt: new Date() } })
      .catch(() => {});
  }
  // Google has no number for some words - kept as unknown so they aren't asked again for 30 days.
  for (const w of missing.filter((w) => !out.has(w))) {
    out.set(w, { keyword: w, volume: null, cpc: null, competition: null, monthly: [] });
    await prisma.keywordVolume.upsert({ where: { keyword: w }, create: { keyword: w }, update: { volume: null, fetchedAt: new Date() } }).catch(() => {});
  }
  return out;
}

/** The volumes already fetched (no paid call) - for pages that only show them. */
export async function storedVolumes(keywords: string[]): Promise<Record<string, number | null>> {
  const words = [...new Set(keywords.map(lower).filter(Boolean))].slice(0, 200);
  if (!words.length) return {};
  const rows = await prisma.keywordVolume.findMany({ where: { keyword: { in: words } }, select: { keyword: true, volume: true } });
  return Object.fromEntries(rows.map((r) => [r.keyword, r.volume]));
}

export const volumeOf = (m: Map<string, Volume>, k: string) => m.get(lower(k))?.volume ?? null;

// ---- A domain's place on Google (DataForSEO Labs) ----

export type RankedWord = { keyword: string; volume: number | null; position: number; url: string; etv: number };

/** The words a domain is found on in Google Denmark, the ones that give it most visits first. */
export async function rankedKeywords(domain: string, limit = 20): Promise<RankedWord[]> {
  type R = { items?: { keyword_data?: { keyword?: string; keyword_info?: { search_volume?: number | null } }; ranked_serp_element?: { serp_item?: { rank_group?: number; url?: string; etv?: number } } }[] | null };
  const { result } = await call<R>("/dataforseo_labs/google/ranked_keywords/live", {
    target: bare(domain),
    ...DK,
    item_types: ["organic"],
    limit,
    order_by: ["ranked_serp_element.serp_item.etv,desc"],
  });
  return (result[0]?.items ?? [])
    .map((i) => ({ keyword: i.keyword_data?.keyword ?? "", volume: i.keyword_data?.keyword_info?.search_volume ?? null, position: i.ranked_serp_element?.serp_item?.rank_group ?? 0, url: i.ranked_serp_element?.serp_item?.url ?? "", etv: Math.round(i.ranked_serp_element?.serp_item?.etv ?? 0) }))
    .filter((w) => w.keyword && w.position > 0);
}

/**
 * A site found on the same searches: `etv` = its estimated visits a month from the searches it shares with the
 * customer's site (comparable with the customer), `etvAll` = from all its searches (a portal like Tripadvisor has
 * millions - not comparable).
 */
export type Rival = { domain: string; shared: number; avgPosition: number; etv: number; words: number; etvAll?: number };

/** The domains found on the same Google searches as this one, with their estimated visits a month from those searches. */
export async function competitorDomains(domain: string, limit = 10): Promise<Rival[]> {
  type M = { organic?: { etv?: number; count?: number } };
  type R = { items?: { domain?: string; avg_position?: number; intersections?: number; metrics?: M; full_domain_metrics?: M }[] | null };
  const target = bare(domain);
  const { result } = await call<R>("/dataforseo_labs/google/competitors_domain/live", { target, ...DK, item_types: ["organic"], limit: limit + 1, exclude_top_domains: true });
  return (result[0]?.items ?? [])
    .filter((i) => i.domain && bare(i.domain) !== target)
    .slice(0, limit)
    .map((i) => ({ domain: bare(i.domain!), shared: i.intersections ?? 0, avgPosition: Math.round((i.avg_position ?? 0) * 10) / 10, etv: Math.round(i.metrics?.organic?.etv ?? 0), words: i.full_domain_metrics?.organic?.count ?? 0, etvAll: Math.round(i.full_domain_metrics?.organic?.etv ?? 0) }));
}

export type DomainOverview = { etv: number; words: number; top3: number; top10: number };

/** A domain's estimated visits from Google a month, and how many words it is in the top 3 and top 10 on. */
export async function domainOverview(domain: string): Promise<DomainOverview | null> {
  type R = { items?: { metrics?: { organic?: { etv?: number; count?: number; pos_1?: number; pos_2_3?: number; pos_4_10?: number } } }[] | null };
  const { result } = await call<R>("/dataforseo_labs/google/domain_rank_overview/live", { target: bare(domain), ...DK });
  const o = result[0]?.items?.[0]?.metrics?.organic;
  if (!o) return null;
  const top3 = (o.pos_1 ?? 0) + (o.pos_2_3 ?? 0);
  return { etv: Math.round(o.etv ?? 0), words: o.count ?? 0, top3, top10: top3 + (o.pos_4_10 ?? 0) };
}

const bare = (d: string) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
