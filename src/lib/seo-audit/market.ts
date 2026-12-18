import "server-only";
import { competitorDomains, dataForSeoReady, domainOverview, googleResults, placeOf, rankedKeywords, searchVolumes, volumeOf, type DomainOverview, type RankedWord, type Rival, type SerpItem } from "@/lib/dataforseo";

/*
 * The SEO analysis's look at the competition (DataForSEO, Google Denmark in
 * Danish): the words the site already gets visits from plus the searches a
 * customer would make (nextviewAI's), who is above it on them in Google's real
 * results, and the sites found on the same searches with their estimated
 * visits from those searches. About 0,30-0,50 kr. an analysis. Without
 * DataForSEO's keys there is no such part, and the analysis is as before.
 *
 * "Ikke i top N" is only said when Google's list really came back (enough
 * organic results) without the site. A list that came back empty or short is
 * asked for once more; if it still fails, the word shows Google's own estimate
 * (DataForSEO Labs) marked as such, or "kunne ikke tjekkes" - never "not found".
 */

export type MarketWord = {
  keyword: string;
  volume: number | null;
  /** The site's place in Google's organic results (null: not among them, or not checked - see `checked`). */
  position: number | null;
  above: { domain: string; title: string; rank: number; portal?: boolean }[];
  /** "google": looked up in Google now; "estimate": Google's data (Labs), the live lookup failed; "failed": couldn't be checked. Absent in analyses from before 16 Dec 2026 (= "google"). */
  checked?: "google" | "estimate" | "failed";
  /** How deep the live list went (the last organic place), for "Ikke i top N". */
  depth?: number;
  /** Google's data (Labs) puts the site here, when it differs from the live lookup. */
  labs?: number | null;
  /** A search on the business's own name. */
  brand?: boolean;
  /** Where the word came from: the site's own Google words, or nextviewAI's customer-like searches. */
  from?: "google" | "ai";
};
export type MarketRival = Rival & { /** A portal or directory (Tripadvisor, Wolt, ...) - shown, but not a competitor like the others. */ portal?: boolean };
export type Market = { own: DomainOverview | null; words: MarketWord[]; rivals: MarketRival[]; source: "google" | "ai-searches"; notes: string[]; /** Rivals' visits are from the shared searches only (from 16 Dec 2026). */ sharedEtv?: boolean };

/** Not competitors: platforms and big sites that are above everyone. */
const NOT_RIVALS = /(^|\.)(google\.[a-z.]+|youtube\.com|facebook\.com|instagram\.com|linkedin\.com|wikipedia\.org|reddit\.com|tiktok\.com|x\.com|twitter\.com|pinterest\.[a-z.]+|apple\.com|trustpilot\.[a-z.]+|krak\.dk|degulesider\.dk|proff\.dk|cvrapi\.dk|virk\.dk|amazon\.[a-z.]+|ebay\.[a-z.]+|pricerunner\.dk)$/;
/** Portals, guides and ordering platforms: they win searches but aren't the customer's competitors in the same way. */
const PORTALS = /(^|\.)(tripadvisor\.[a-z.]+|wolt\.com|just-eat\.dk|justeat\.[a-z.]+|hungry\.dk|foodora\.[a-z.]+|dagensmenu\.dk|restaurant\.dk|thefork\.[a-z.]+|bookatable\.[a-z.]+|dinnerbooking\.com|yelp\.[a-z.]+|booking\.com|hotels\.com|expedia\.[a-z.]+|airbnb\.[a-z.]+|visitdenmark\.[a-z.]+|visit[a-z]+\.dk|migog[a-z]+\.dk|aok\.dk|boligportal\.dk|boliga\.dk|edc\.dk|home\.dk|dba\.dk|guloggratis\.dk|bilbasen\.dk|jobindex\.dk|ofir\.dk|anmeld-haandvaerker\.dk|3byggetilbud\.dk|tjenestetorvet\.dk|lokalebasen\.dk|matas\.dk|findsmiley\.dk|menu\.dk|pricerunner\.[a-z.]+|kelkoo\.[a-z.]+|partner-ads\.[a-z.]+)$/i;
export const isPortal = (domain: string) => PORTALS.test(domain);

const WORDS = 8;
/** Fewer organic results than this, and Google's list is taken as not having come back properly. */
const MIN_ORGANIC = 6;

/** The distinctive part of the site's address (jalsa.dk -> "jalsa"), for telling searches on the name apart. */
function brandOf(host: string): string {
  const label = host.replace(/^www\./, "").split(".")[0] ?? "";
  return label.replace(/[^a-z0-9æøå]/gi, "").toLowerCase();
}
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9æøå]/g, "");
export const isBrandWord = (keyword: string, host: string) => {
  const b = brandOf(host);
  return b.length >= 3 && squash(keyword).includes(b);
};

/** Google's list for one search, asked for twice if it comes back empty or short. Null: it didn't come back. */
async function serp(keyword: string): Promise<SerpItem[] | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { items } = await googleResults(keyword, 100);
      if (items.length >= MIN_ORGANIC) return items;
    } catch {
      // asked once more below
    }
  }
  return null;
}

/** Who is above the site on each word, in Google's first 100 - only "not there" when the list really came back. */
async function above(host: string, words: { keyword: string; volume: number | null; labs: number | null; from: "google" | "ai" }[]): Promise<MarketWord[]> {
  return Promise.all(
    words.map(async (w): Promise<MarketWord> => {
      const base = { keyword: w.keyword, volume: w.volume, brand: isBrandWord(w.keyword, host), from: w.from };
      let items = await serp(w.keyword);
      // Google's data says the site is on page 1 but the live list doesn't have it: look once more before saying so.
      if (items && !placeOf(items, host) && w.labs != null && w.labs <= 10) items = (await serp(w.keyword)) ?? items;
      if (!items) return { ...base, position: w.labs, above: [], checked: w.labs != null ? "estimate" : "failed", labs: w.labs };
      const me = placeOf(items, host);
      const depth = Math.max(...items.map((i) => i.rank));
      const seen = new Set<string>();
      const over = items
        .filter((i) => (me ? i.rank < me.rank : true) && !NOT_RIVALS.test(i.domain) && placeOf([i], host) == null)
        .filter((i) => !seen.has(i.domain) && seen.add(i.domain))
        .slice(0, 5)
        .map((i) => ({ domain: i.domain, title: i.title, rank: i.rank, ...(isPortal(i.domain) ? { portal: true } : {}) }));
      const word: MarketWord = { ...base, position: me?.rank ?? null, above: over, checked: "google", depth, labs: w.labs != null && w.labs !== (me?.rank ?? null) ? w.labs : null };
      // A list that says "not there" while Google's own data has the site on page 1, or with nobody above it, isn't
      // trusted (labels.ts settled): Google's data as an estimate, or "kunne ikke tjekkes" - never "Ikke i top N".
      if (!me && ((w.labs != null && w.labs <= 10) || over.length === 0)) {
        console.warn("[seo-audit] Google-listen passer ikke", { keyword: w.keyword, host, labs: w.labs, domains: items.slice(0, 5).map((i) => i.domain) });
        return { ...word, ...(w.labs != null ? { position: w.labs, checked: "estimate" as const } : { checked: "failed" as const }) };
      }
      return word;
    }),
  );
}

/** The site's own words to check: the searches on its name, then the ones customers find it on without knowing the name. */
function pickWords(host: string, ranked: RankedWord[]): RankedWord[] {
  const useful = ranked.filter((w) => (w.volume ?? 0) > 0);
  const brand = useful.filter((w) => isBrandWord(w.keyword, host));
  const other = useful.filter((w) => !isBrandWord(w.keyword, host));
  const out = [...brand.slice(0, 2), ...other.slice(0, WORDS - 3)];
  for (const w of [...brand.slice(2), ...other.slice(WORDS - 3)]) if (out.length < WORDS - 2) out.push(w);
  return out;
}

/** Phase 1, next to nextviewAI: the site's own words and its competitors from Google's data. */
export async function marketOf(host: string): Promise<Market | null> {
  if (!dataForSeoReady()) return null;
  const notes: string[] = [];
  const [own, ranked, rivals] = await Promise.all([
    domainOverview(host).catch((e) => (notes.push(`Overblik: ${String(e?.message ?? e).slice(0, 100)}`), null)),
    rankedKeywords(host, 60).catch((e) => (notes.push(`Søgeord: ${String(e?.message ?? e).slice(0, 100)}`), [] as RankedWord[])),
    competitorDomains(host, 14).catch((e) => (notes.push(`Konkurrenter: ${String(e?.message ?? e).slice(0, 100)}`), [] as Rival[])),
  ]);
  const top = pickWords(host, ranked);
  const words = top.length ? await above(host, top.map((w) => ({ keyword: w.keyword, volume: w.volume, labs: w.position, from: "google" as const }))) : [];
  const marked: MarketRival[] = rivals.filter((r) => !NOT_RIVALS.test(r.domain)).map((r) => (isPortal(r.domain) ? { ...r, portal: true } : r));
  // Real competitors first, then the portals; at most 10.
  const sorted = [...marked.filter((r) => !r.portal), ...marked.filter((r) => r.portal)].slice(0, 10);
  if (words.some((w) => w.checked !== "google")) notes.push("Google svarede ikke på alle søgninger - de er vist som skøn eller ikke tjekket.");
  return { own, words, rivals: sorted, source: "google", notes, sharedEtv: true };
}

/**
 * Phase 2, with nextviewAI's customer-like searches (fx "indisk takeaway aalborg"): looked up in Google too, so the
 * report isn't only searches on the business's own name. Fills up to 8 words; a site Google's data knows no words for
 * gets only these.
 */
export async function marketFromSearches(host: string, m: Market, queries: string[]): Promise<Market> {
  const have = new Set(m.words.map((w) => squash(w.keyword)));
  const room = Math.max(2, WORDS - m.words.length);
  const qs = [...new Set(queries.map((q) => q.trim().toLowerCase()).filter((q) => q && q.length <= 80))].filter((q) => !have.has(squash(q)) && !isBrandWord(q, host)).slice(0, Math.min(5, room));
  if (!qs.length) return m;
  const vols = await searchVolumes(qs).catch(() => null);
  const extra = await above(host, qs.map((q) => ({ keyword: q, volume: vols ? volumeOf(vols, q) : null, labs: null, from: "ai" as const })));
  const words = [...m.words, ...extra];
  return { ...m, words, source: m.words.length ? m.source : "ai-searches" };
}
