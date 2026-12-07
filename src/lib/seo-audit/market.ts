import "server-only";
import { competitorDomains, dataForSeoReady, domainOverview, googleResults, placeOf, rankedKeywords, searchVolumes, volumeOf, type DomainOverview, type Rival } from "@/lib/dataforseo";

/*
 * The SEO analysis's look at the competition (DataForSEO, Google Denmark in
 * Danish): the words the site already gets visits from, who is above it on
 * them in Google's real results, and the sites found on the same searches with
 * their estimated visits a month. About 0,30 kr. an analysis. Without
 * DataForSEO's keys there is no such part, and the analysis is as before.
 */

export type MarketWord = { keyword: string; volume: number | null; position: number | null; above: { domain: string; title: string; rank: number }[] };
export type Market = { own: DomainOverview | null; words: MarketWord[]; rivals: Rival[]; source: "google" | "ai-searches"; notes: string[] };

/** Not competitors: platforms, directories and big sites that are above everyone. */
const NOT_RIVALS = /(^|\.)(google\.[a-z.]+|youtube\.com|facebook\.com|instagram\.com|linkedin\.com|wikipedia\.org|reddit\.com|tiktok\.com|x\.com|twitter\.com|pinterest\.[a-z.]+|apple\.com|trustpilot\.[a-z.]+|krak\.dk|degulesider\.dk|proff\.dk|cvrapi\.dk|virk\.dk|amazon\.[a-z.]+|ebay\.[a-z.]+|pricerunner\.dk)$/;

const WORDS = 5;

/** Who is above the site on each word, in Google's first 20. */
async function above(host: string, words: { keyword: string; volume: number | null }[]): Promise<MarketWord[]> {
  const out = await Promise.all(
    words.map(async (w) => {
      try {
        const { items } = await googleResults(w.keyword, 20);
        const me = placeOf(items, host);
        const over = items.filter((i) => (me ? i.rank < me.rank : true) && !NOT_RIVALS.test(i.domain) && placeOf([i], host) == null);
        const seen = new Set<string>();
        return { keyword: w.keyword, volume: w.volume, position: me?.rank ?? null, above: over.filter((i) => !seen.has(i.domain) && seen.add(i.domain)).slice(0, 5).map((i) => ({ domain: i.domain, title: i.title, rank: i.rank })) };
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is MarketWord => x != null);
}

/** Phase 1, next to nextviewAI: the site's own words and its competitors from Google's data. */
export async function marketOf(host: string): Promise<Market | null> {
  if (!dataForSeoReady()) return null;
  const notes: string[] = [];
  const [own, ranked, rivals] = await Promise.all([
    domainOverview(host).catch((e) => (notes.push(`Overblik: ${String(e?.message ?? e).slice(0, 100)}`), null)),
    rankedKeywords(host, 20).catch((e) => (notes.push(`Søgeord: ${String(e?.message ?? e).slice(0, 100)}`), [])),
    competitorDomains(host, 8).catch((e) => (notes.push(`Konkurrenter: ${String(e?.message ?? e).slice(0, 100)}`), [])),
  ]);
  const top = ranked.filter((w) => (w.volume ?? 0) > 0).slice(0, WORDS);
  const words = top.length ? await above(host, top.map((w) => ({ keyword: w.keyword, volume: w.volume }))) : [];
  return { own, words, rivals: rivals.filter((r) => !NOT_RIVALS.test(r.domain)), source: "google", notes };
}

/** Phase 2, for a site Google's data doesn't know words for: the searches nextviewAI made, looked up in Google. */
export async function marketFromSearches(host: string, m: Market, queries: string[]): Promise<Market> {
  if (m.words.length || !queries.length) return m;
  const qs = [...new Set(queries.map((q) => q.trim()).filter(Boolean))].slice(0, WORDS);
  const vols = await searchVolumes(qs).catch(() => null);
  const words = await above(host, qs.map((q) => ({ keyword: q, volume: vols ? volumeOf(vols, q) : null })));
  return { ...m, words, source: "ai-searches" };
}
