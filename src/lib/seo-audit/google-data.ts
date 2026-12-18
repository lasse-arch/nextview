import "server-only";
import { call, dataForSeoReady, placeFor, rankedKeywords, searchVolumes, volumeOf, DataForSeoError } from "@/lib/dataforseo";

/*
 * Google's own data for the analysis (DataForSEO), measured the way the customer's customers see it:
 *  1. placements on up to WORDS searches, on a phone and on a computer, down to place 100, from where the customers are:
 *     a local business from its own town (and on a phone from all of Denmark too), a business selling to all of
 *     Denmark (a webshop, an efterskole) from all of Denmark (and on a phone from its own town too),
 *     with whether the search shows Google's map box and an AI answer, and who the AI answer cites;
 *  2. Google Maps on the most important searches: the customer's place and the businesses above, and the Google
 *     profiles (stars, reviews, photos, category) of the customer and the three most seen competitors, with their
 *     newest reviews (what customers praise and complain about, and whether the owner answers);
 *  3. the gaps: searches the competitors are on Google's first page for and the customer isn't;
 *  4. 12 months of Google's estimate of visits from searches, the customer against the competitors;
 *  5. links from other sites to the customer and the competitors, and the strongest sites linking to the
 *     competitors but not to the customer.
 * Every call's price is counted; no more is asked for once MAX_USD is spent. A part that fails is left out with a
 * note (never shown as "0" or "not found"). Runs inside the analysis's second half (deep.ts), next to the crawl.
 */

/** How much one analysis may spend on Google's data, in dollars (DataForSEO bills in dollars). About 35 kr. */
export const MAX_USD = 5;
/** Searches measured live (phone and computer). */
const WORDS = 30;
/** Searches looked up in Google Maps (the most searched of WORDS). */
const MAP_WORDS = 12;
const DEPTH = 100;
const DENMARK = 2208;

export type Placement = {
  keyword: string;
  volume: number | null;
  brand: boolean;
  /** Place in Google's organic results from `GoogleData.place` (null: not in the first DEPTH; undefined: couldn't be measured). */
  mobile?: number | null;
  desktop?: number | null;
  /** The same on a phone from `GoogleData.other` (the other way round: all of Denmark for a local business, the town for a national one). */
  other?: number | null;
  /** Google shows its map box with three businesses on this search (phone); `inPack`: the customer is one of them. */
  pack?: boolean;
  inPack?: boolean;
  /** Google shows an AI answer (phone); `aiCites`: it cites the customer's site; `aiSources`: the sites it cites. */
  ai?: boolean;
  aiCites?: boolean;
  aiSources?: string[];
  /** Place in Google Maps (null: not in the first 100; undefined: not looked up). */
  maps?: number | null;
  /** The first organic result that isn't the customer (phone). */
  top?: string;
};
export type Profile = {
  name: string;
  domain: string | null;
  own: boolean;
  rating: number | null;
  reviews: number | null;
  category: string | null;
  photos: number | null;
  claimed: boolean | null;
  /** Share of the newest reviews the owner answered (0-1), null when none were read. */
  answered: number | null;
  /** How many searches (of the map searches) it is in Maps' top 3 on. */
  top3: number;
};
export type Review = { rating: number | null; text: string; when: string | null; answered: boolean };
export type Gap = { keyword: string; volume: number | null; rival: string; rank: number };
export type History = { domain: string; own: boolean; months: { month: string; etv: number; words: number }[] };
export type Links = { domain: string; own: boolean; referringDomains: number; backlinks: number; rank: number };
export type LinkChance = { domain: string; rank: number; linksTo: string[] };

export type GoogleData = {
  at: string;
  /** Where the searches were made from: the town's name as Google knows it, or "Danmark". */
  place: string;
  /** Who the customers are: from the area ("lokal") or all of Denmark ("hele landet") - decides `place`. */
  reach?: "lokal" | "hele landet";
  /** Where the second measurement (`Placement.other`, phone) was made from; null when there was none. */
  other?: string | null;
  words: Placement[];
  profiles: Profile[];
  /** The customer's newest reviews (for nextviewAI's summary; the customer can see them in Google too). */
  reviews: Review[];
  gaps: Gap[];
  history: History[];
  links: Links[];
  linkChances: LinkChance[];
  /** What it cost in dollars (DataForSEO's own count), apart from picking the searches (the site's Google words and their searches a month: a few cents). */
  costUsd: number;
  notes: string[];
};

const bare = (d: string) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
const sameSite = (domain: string | null | undefined, host: string) => {
  const d = bare(domain ?? "");
  const h = bare(host);
  return Boolean(d) && (d === h || d.endsWith(`.${h}`));
};
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9æøå]/g, "");
/** The business's name in a Maps title ("Jalsa Indian Restaurant" for "Jalsa"). */
const sameName = (title: string, name: string) => {
  const t = squash(title);
  const n = squash(name);
  return n.length >= 4 && (t.includes(n) || n.includes(t));
};

/** At most `n` at a time. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

/** The cited sites anywhere inside an AI answer (references, links) - its shape varies, so it is walked. */
function citedDomains(node: unknown, out = new Set<string>(), depth = 0): Set<string> {
  if (!node || typeof node !== "object" || depth > 8) return out;
  if (Array.isArray(node)) {
    for (const x of node) citedDomains(x, out, depth + 1);
    return out;
  }
  const o = node as Record<string, unknown>;
  if (typeof o.domain === "string" && o.domain) out.add(bare(o.domain));
  for (const v of Object.values(o)) if (v && typeof v === "object") citedDomains(v, out, depth + 1);
  return out;
}

/** Where the analysis's searches are made from: the customer's postcode or town, else all of Denmark. */
export async function placeOfAddress(address: string | null | undefined): Promise<{ code: number; name: string }> {
  const m = address?.match(/(\d{4})\s+([^,\n]+)/);
  const got = m ? await placeFor({ zip: m[1], city: m[2].trim() }).catch(() => null) : null;
  return got ? { code: got.code, name: got.name.split(",")[0] } : { code: DENMARK, name: "Danmark" };
}

export async function googleDataOf(input: {
  host: string;
  name: string;
  address: string | null;
  /** Searches to measure besides the site's own Google words: nextviewAI's customer-like searches. */
  searches: string[];
  /** Competitors already found (Google's data), real ones first. */
  rivals: string[];
  /** Sells to all of Denmark (a webshop, an efterskole, a højskole): measured from all of Denmark first. */
  national: boolean;
  /** Stop asking for more when this many ms have passed. */
  timeoutMs: number;
}): Promise<GoogleData | null> {
  if (!dataForSeoReady()) return null;
  const started = Date.now();
  const late = () => Date.now() - started > input.timeoutMs;
  const host = bare(input.host);
  const notes: string[] = [];
  let spent = 0;
  const room = () => spent < MAX_USD && !late();
  /** One paid call, counted; null (with a note) when it fails or the budget is spent. */
  const paid = async <T>(what: string, path: string, task: object | null, timeoutMs = 60_000): Promise<{ result: T[]; id: string | null } | null> => {
    if (!room()) {
      if (!notes.includes("Loftet for Google-data blev nået - resten er ikke hentet.")) notes.push("Loftet for Google-data blev nået - resten er ikke hentet.");
      return null;
    }
    try {
      // Never past the deadline: the analysis's nextviewAI parts need the rest of the function's time.
      const r = await call<T>(path, task, Math.max(5_000, Math.min(timeoutMs, input.timeoutMs + 10_000 - (Date.now() - started))));
      spent += r.cost;
      return r;
    } catch (err) {
      const msg = err instanceof DataForSeoError ? err.message : "svarede ikke";
      if (notes.length < 12) notes.push(`${what}: ${msg.slice(0, 140)}`);
      return null;
    }
  };

  const town = await placeOfAddress(input.address);
  const hasTown = town.code !== DENMARK;
  const national = input.national || !hasTown;
  const denmark = { code: DENMARK, name: "Danmark" };
  // Measured first from where the customers are, then on a phone from the other (if there is a town at all).
  const main = national ? denmark : town;
  const second = hasTown ? (national ? town : denmark) : null;
  // Maps is about the area, so from the town when it is known.
  const loc = { location_code: town.code, language_code: "da" };
  const country = { location_code: DENMARK, language_code: "da" };

  // ---- The searches: the site's own Google words (by searches) and nextviewAI's customer-like ones ----
  const own = await rankedKeywords(host, 100).catch(() => []);
  const brand = (k: string) => {
    const b = squash(host.split(".")[0] ?? "");
    return b.length >= 3 && squash(k).includes(b);
  };
  const picked = new Map<string, { keyword: string; volume: number | null; brand: boolean }>();
  const add = (k: string, v: number | null) => {
    const key = k.trim().toLowerCase();
    if (key && key.length <= 80 && !picked.has(key)) picked.set(key, { keyword: key, volume: v, brand: brand(key) });
  };
  const useful = own.filter((w) => (w.volume ?? 0) > 0).sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  for (const w of useful.filter((w) => brand(w.keyword)).slice(0, 2)) add(w.keyword, w.volume);
  for (const q of input.searches.slice(0, 10)) add(q, null);
  for (const w of useful.filter((w) => !brand(w.keyword))) if (picked.size < WORDS) add(w.keyword, w.volume);
  for (const q of input.searches.slice(10)) if (picked.size < WORDS) add(q, null);
  const words = [...picked.values()].slice(0, WORDS);
  const unknown = words.filter((w) => w.volume == null).map((w) => w.keyword);
  if (unknown.length) {
    const vols = await searchVolumes(unknown).catch(() => null);
    if (vols) for (const w of words) if (w.volume == null) w.volume = volumeOf(vols, w.keyword);
  }

  // ---- 1. Placements: phone and computer, from where the customers are, to place 100, with the map box and the AI answer ----
  type Item = { type: string; rank_group?: number; domain?: string; url?: string; title?: string; items?: unknown[] };
  const serp = async (keyword: string, device: "mobile" | "desktop", where: number, ai: boolean) => {
    const r = await paid<{ items?: Item[] | null }>("Placeringer", "/serp/google/organic/live/advanced", { keyword: keyword.slice(0, 200), location_code: where, language_code: "da", device, depth: DEPTH, ...(ai ? { load_async_ai_overview: true } : {}) }, 90_000);
    return r ? (r.result[0]?.items ?? []) : null;
  };
  // Started now and awaited at the end: Maps, the profiles, the gaps, the history and the links run meanwhile.
  const placementsP: Promise<Placement[]> = pool(words, 10, async (w) => {
    const [m, d, o] = await Promise.all([serp(w.keyword, "mobile", main.code, true), serp(w.keyword, "desktop", main.code, false), second ? serp(w.keyword, "mobile", second.code, false) : Promise.resolve(null)]);
    const rankIn = (items: Item[] | null) => (items ? (items.find((i) => i.type === "organic" && sameSite(i.domain, host))?.rank_group ?? null) : undefined);
    const out: Placement = { keyword: w.keyword, volume: w.volume, brand: w.brand, mobile: rankIn(m), desktop: rankIn(d), ...(second ? { other: rankIn(o) } : {}) };
    if (m) {
      const pack = m.find((i) => i.type === "local_pack" || i.type === "map");
      const packs = m.filter((i) => i.type === "local_pack");
      out.pack = Boolean(pack) || packs.length > 0;
      out.inPack = packs.some((i) => sameSite(i.domain, host) || sameName(i.title ?? "", input.name));
      const ai = m.filter((i) => i.type.includes("ai_overview"));
      out.ai = ai.length > 0;
      if (out.ai) {
        const cited = [...citedDomains(ai)].filter(Boolean);
        out.aiCites = cited.some((c) => sameSite(c, host));
        out.aiSources = cited.slice(0, 6);
      }
      out.top = m.find((i) => i.type === "organic" && !sameSite(i.domain, host))?.domain?.replace(/^www\./, "");
    }
    return out;
  });

  // ---- 2. Google Maps: the most searched words, the customer's place, and who is above ----
  type MapItem = { type: string; rank_group?: number; title?: string; domain?: string; url?: string; rating?: { value?: number; votes_count?: number } | null; category?: string; cid?: string; place_id?: string; is_claimed?: boolean };
  const mapRank = new Map<string, number | null>();
  const mapWords = [...words].filter((p) => !p.brand).sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)).slice(0, MAP_WORDS);
  const seen = new Map<string, { item: MapItem; top3: number; best: number }>();
  let me: MapItem | null = null;
  await pool(mapWords, 6, async (p) => {
    const r = await paid<{ items?: MapItem[] | null }>("Google Maps", "/serp/google/maps/live/advanced", { keyword: p.keyword.slice(0, 200), ...loc, depth: 100 });
    if (!r) return;
    const items = (r.result[0]?.items ?? []).filter((i) => i.type === "maps_search");
    const mine = items.find((i) => sameSite(i.domain, host) || sameName(i.title ?? "", input.name));
    mapRank.set(p.keyword, mine?.rank_group ?? null);
    if (mine && !me) me = mine;
    for (const i of items.slice(0, 10)) {
      if (i === mine || !i.cid) continue;
      const k = i.cid;
      const s = seen.get(k) ?? { item: i, top3: 0, best: 99 };
      if ((i.rank_group ?? 99) <= 3) s.top3++;
      s.best = Math.min(s.best, i.rank_group ?? 99);
      seen.set(k, s);
    }
  });
  // The customer's profile when no search found it: their name in Maps.
  if (!me && input.name) {
    const r = await paid<{ items?: MapItem[] | null }>("Google-profil", "/serp/google/maps/live/advanced", { keyword: input.name.slice(0, 200), ...loc, depth: 20 });
    me = (r?.result[0]?.items ?? []).find((i) => i.type === "maps_search" && (sameSite(i.domain, host) || sameName(i.title ?? "", input.name))) ?? null;
  }
  const rivalsInMaps = [...seen.values()].sort((a, b) => b.top3 - a.top3 || a.best - b.best).slice(0, 3);
  const meTop3 = [...mapRank.values()].filter((n) => n != null && n <= 3).length;

  // Their profiles in full, and their newest reviews (a queued task: posted now, fetched below).
  type Info = { title?: string; category?: string; rating?: { value?: number; votes_count?: number } | null; total_photos?: number; is_claimed?: boolean; domain?: string; url?: string };
  type ReviewItem = { rating?: { value?: number } | null; review_text?: string | null; original_review_text?: string | null; timestamp?: string; time_ago?: string; owner_answer?: string | null };
  const targets: { item: MapItem; own: boolean; top3: number }[] = [...(me ? [{ item: me as MapItem, own: true, top3: meTop3 }] : []), ...rivalsInMaps.map((r) => ({ item: r.item, own: false, top3: r.top3 }))];
  const reviewTasks = await pool(targets, 4, async (t) => {
    if (!t.item.cid) return null;
    const r = await paid<unknown>("Anmeldelser", "/business_data/google/reviews/task_post", { cid: t.item.cid, ...loc, depth: t.own ? 40 : 20, sort_by: "newest", priority: 2 });
    return r?.id ?? null;
  });
  const infos = await pool(targets, 4, async (t) => {
    const key = t.item.cid ? `cid:${t.item.cid}` : t.item.place_id ? `place_id:${t.item.place_id}` : null;
    if (!key) return null;
    const r = await paid<{ items?: Info[] | null }>("Google-profil", "/business_data/google/my_business_info/live", { keyword: key, ...loc });
    return r?.result[0]?.items?.[0] ?? null;
  });
  // Reviews come back within about a minute when asked for with priority.
  const reviewsOf = async (id: string | null): Promise<ReviewItem[] | null> => {
    if (!id) return null;
    for (let i = 0; i < 12 && !late(); i++) {
      await new Promise((r) => setTimeout(r, 5_000));
      try {
        const r = await call<{ items?: ReviewItem[] | null }>(`/business_data/google/reviews/task_get/${encodeURIComponent(id)}`, null, 15_000);
        if (r.result.length) return r.result[0]?.items ?? [];
      } catch {
        // not ready yet
      }
    }
    return null;
  };

  // ---- 3, 4, 5 while the reviews are made: the gaps, the history, the links ----
  const rivalSites = [...new Set([...input.rivals.map(bare), ...rivalsInMaps.map((r) => bare(r.item.domain ?? "")).filter(Boolean)])].filter((d) => d && !sameSite(d, host)).slice(0, 3);
  type GapItem = { keyword_data?: { keyword?: string; keyword_info?: { search_volume?: number | null } }; first_domain_serp_element?: { rank_group?: number } };
  type HistItem = { year?: number; month?: number; metrics?: { organic?: { etv?: number; count?: number } } };
  type Summary = { backlinks?: number; referring_domains?: number; rank?: number };
  type RefItem = { domain?: string; rank?: number };
  const from = new Date();
  from.setMonth(from.getMonth() - 12);
  const dateFrom = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-01`;
  const all = [host, ...rivalSites];

  const [gapLists, hist, sums, refs, reviewLists] = await Promise.all([
    pool(rivalSites, 3, async (rival) => {
      // intersections:false = the words target1 (the competitor) is on and target2 (the customer) isn't.
      const r = await paid<{ items?: GapItem[] | null }>("Huller", "/dataforseo_labs/google/domain_intersection/live", { target1: rival, target2: host, intersections: false, ...country, limit: 200, order_by: ["keyword_data.keyword_info.search_volume,desc"] });
      return (r?.result[0]?.items ?? []).map((i) => ({ keyword: i.keyword_data?.keyword ?? "", volume: i.keyword_data?.keyword_info?.search_volume ?? null, rival, rank: i.first_domain_serp_element?.rank_group ?? 99 }));
    }),
    pool(all, 4, async (d) => {
      const r = await paid<{ items?: HistItem[] | null }>("Udvikling", "/dataforseo_labs/google/historical_rank_overview/live", { target: d, ...country, date_from: dateFrom });
      const months = (r?.result[0]?.items ?? [])
        .filter((i) => i.year && i.month)
        .map((i) => ({ month: `${i.year}-${String(i.month).padStart(2, "0")}`, etv: Math.round(i.metrics?.organic?.etv ?? 0), words: i.metrics?.organic?.count ?? 0 }))
        .sort((a, b) => a.month.localeCompare(b.month));
      return r ? { domain: d, own: d === host, months } : null;
    }),
    pool(all, 4, async (d) => {
      const r = await paid<Summary>("Links udefra", "/backlinks/summary/live", { target: d, include_subdomains: true, rank_scale: "one_thousand" });
      const x = r?.result[0];
      return x ? { domain: d, own: d === host, referringDomains: x.referring_domains ?? 0, backlinks: x.backlinks ?? 0, rank: x.rank ?? 0 } : null;
    }),
    pool(all, 4, async (d) => {
      const r = await paid<{ items?: RefItem[] | null }>("Links udefra", "/backlinks/referring_domains/live", { target: d, limit: 200, order_by: ["rank,desc"], include_subdomains: true, rank_scale: "one_thousand" });
      return r ? { domain: d, items: r.result[0]?.items ?? [] } : null;
    }),
    Promise.all(reviewTasks.map(reviewsOf)),
  ]);

  const profiles: Profile[] = targets.map((t, i) => {
    const info = infos[i];
    const revs = reviewLists[i];
    const rating = info?.rating ?? t.item.rating ?? null;
    return {
      name: info?.title ?? t.item.title ?? "",
      domain: bare(info?.domain ?? t.item.domain ?? "") || null,
      own: t.own,
      rating: rating?.value ?? null,
      reviews: rating?.votes_count ?? null,
      category: info?.category ?? t.item.category ?? null,
      photos: info?.total_photos ?? null,
      claimed: info?.is_claimed ?? t.item.is_claimed ?? null,
      answered: revs && revs.length ? revs.filter((x) => (x.owner_answer ?? "").trim()).length / revs.length : null,
      top3: t.top3,
    };
  });
  if (!me) notes.push(`Virksomhedens Google-profil blev ikke fundet i Google Maps (søgt på "${input.name}" og hjemmesiden).`);
  const ownIndex = targets.findIndex((t) => t.own);
  const reviews: Review[] = ownIndex >= 0 && reviewLists[ownIndex]
    ? reviewLists[ownIndex]!.map((x) => ({ rating: x.rating?.value ?? null, text: (x.review_text ?? x.original_review_text ?? "").trim().slice(0, 1200), when: x.timestamp ?? x.time_ago ?? null, answered: Boolean((x.owner_answer ?? "").trim()) })).filter((x) => x.text)
    : [];

  // The gaps: competitors on Google's first page, the customer not in its top 20 (Google's data) - most searched first.
  const ownRanks = new Map(own.map((w) => [w.keyword.toLowerCase(), w.position]));
  const gapSeen = new Set<string>();
  const gaps: Gap[] = gapLists
    .flat()
    .filter((g) => g.keyword && g.rank <= 10 && (g.volume ?? 0) >= 10 && !brand(g.keyword) && (ownRanks.get(g.keyword.toLowerCase()) ?? 99) > 20)
    .filter((g) => !squash(g.keyword).includes(squash(g.rival.split(".")[0] ?? "")))
    .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
    .filter((g) => !gapSeen.has(g.keyword.toLowerCase()) && gapSeen.add(g.keyword.toLowerCase()))
    .slice(0, 25);

  // Link chances: strong sites linking to a competitor but not to the customer.
  const ownRefs = new Set((refs.find((r) => r?.domain === host)?.items ?? []).map((x) => bare(x.domain ?? "")));
  const chances = new Map<string, LinkChance>();
  for (const r of refs) {
    if (!r || r.domain === host) continue;
    for (const x of r.items) {
      const d = bare(x.domain ?? "");
      if (!d || ownRefs.has(d) || sameSite(d, host)) continue;
      const c = chances.get(d) ?? { domain: d, rank: x.rank ?? 0, linksTo: [] };
      if (!c.linksTo.includes(r.domain)) c.linksTo.push(r.domain);
      chances.set(d, c);
    }
  }
  const linkChances = [...chances.values()].sort((a, b) => b.linksTo.length - a.linksTo.length || b.rank - a.rank).slice(0, 15);

  const placements = await placementsP;
  for (const p of placements) if (mapRank.has(p.keyword)) p.maps = mapRank.get(p.keyword);
  if (placements.some((p) => p.mobile === undefined || p.desktop === undefined)) notes.push("Google svarede ikke på alle søgninger - de står som ikke målt.");
  return {
    at: new Date().toISOString(),
    place: main.name,
    reach: national ? "hele landet" : "lokal",
    other: second?.name ?? null,
    words: placements,
    profiles,
    reviews,
    gaps,
    history: hist.filter((h): h is History => h != null && h.months.length > 0),
    links: sums.filter((x): x is Links => x != null),
    linkChances,
    costUsd: Math.round(spent * 10000) / 10000,
    notes,
  };
}
