/*
 * Søgeord før en ny side: Beskyt, Løft og Nyt (Strategi, lib/actions/site-keywords.ts).
 * - Beskyt: what the current site is already found on in the top 3, or gets clicks from. Must come along to the new
 *   site, on the same address or with a 301, or the visits are lost on moving day.
 * - Løft: what it is found on at place 4-30, where people search. A better page can move it up.
 * - Nyt: what the competitors are found on in the top 10 and the customer not at all. New pages or sections.
 * Pure, so it can be tested without DataForSEO or Google.
 */

export type OwnWord = { keyword: string; volume: number | null; position: number; url: string };
export type ConsoleWord = { query: string; clicks: number; impressions: number; position: number };
export type RivalWords = { domain: string; words: OwnWord[] };

export type PlanWord = {
  keyword: string;
  volume: number | null;
  /** The customer's place on Google (1-based), null = not found. */
  position: number | null;
  /** Clicks from Google in the last 28 days (Search Console), null = not known. */
  clicks: number | null;
  /** The customer's page that is found on it (its path). */
  page: string | null;
  /** For Nyt: the competitors found on it. */
  rivals?: string[];
};

export type KeywordPlan = {
  at: string;
  domain: string;
  /** Search Console was read too. */
  console: boolean;
  rivals: string[];
  beskyt: PlanWord[];
  loeft: PlanWord[];
  nyt: PlanWord[];
  notes: string[];
};

const MAX = 20;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const pathOf = (url: string) => {
  try {
    const u = new URL(url);
    return (u.pathname + u.search).slice(0, 200) || "/";
  } catch {
    return null;
  }
};
/** "advokat-hansen.dk" -> "advokathansen": a word holding it is the competitor's own name. */
const brand = (domain: string) => domain.replace(/^www\./, "").replace(/\.[a-z.]+$/, "").replace(/[^a-z0-9æøå]/g, "");

export function classifyKeywords(own: OwnWord[], consoleWords: ConsoleWord[] | null, rivals: RivalWords[]): Pick<KeywordPlan, "beskyt" | "loeft" | "nyt"> {
  const mine = new Map<string, PlanWord & { impressions: number }>();
  for (const w of own) {
    const k = norm(w.keyword);
    if (!k) continue;
    const at = mine.get(k);
    if (!at || (at.position ?? 999) > w.position) mine.set(k, { keyword: k, volume: w.volume, position: w.position, clicks: at?.clicks ?? null, page: pathOf(w.url), impressions: at?.impressions ?? 0 });
  }
  for (const q of consoleWords ?? []) {
    const k = norm(q.query);
    if (!k) continue;
    const at = mine.get(k);
    const pos = Math.max(1, Math.round(q.position));
    if (at) {
      at.clicks = q.clicks;
      at.impressions = q.impressions;
      if (at.position == null) at.position = pos;
    } else mine.set(k, { keyword: k, volume: null, position: pos, clicks: q.clicks, page: null, impressions: q.impressions });
  }
  const strip = ({ impressions: _i, ...w }: PlanWord & { impressions: number }): PlanWord => (void _i, w);
  const all = [...mine.values()];
  const isBeskyt = (w: (typeof all)[number]) => (w.position != null && w.position <= 3) || (w.clicks ?? 0) >= 5;
  const beskyt = all
    .filter(isBeskyt)
    .sort((a, b) => (b.clicks ?? 0) - (a.clicks ?? 0) || (b.volume ?? 0) - (a.volume ?? 0) || (a.position ?? 99) - (b.position ?? 99))
    .slice(0, MAX)
    .map(strip);
  const loeft = all
    .filter((w) => !isBeskyt(w) && w.position != null && w.position >= 4 && w.position <= 30 && ((w.volume ?? 0) >= 10 || w.impressions >= 50))
    .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0) || b.impressions - a.impressions || (a.position ?? 99) - (b.position ?? 99))
    .slice(0, MAX)
    .map(strip);

  const brands = rivals.map((r) => brand(r.domain)).filter((b) => b.length >= 4);
  const theirs = new Map<string, PlanWord>();
  for (const r of rivals)
    for (const w of r.words) {
      const k = norm(w.keyword);
      if (!k || mine.has(k) || w.position > 10 || (w.volume ?? 0) < 20) continue;
      const flat = k.replace(/[^a-z0-9æøå]/g, "");
      if (brands.some((b) => flat.includes(b))) continue;
      const at = theirs.get(k);
      if (at) at.rivals = [...new Set([...(at.rivals ?? []), r.domain])];
      else theirs.set(k, { keyword: k, volume: w.volume, position: null, clicks: null, page: null, rivals: [r.domain] });
    }
  const nyt = [...theirs.values()].sort((a, b) => (b.rivals?.length ?? 0) - (a.rivals?.length ?? 0) || (b.volume ?? 0) - (a.volume ?? 0)).slice(0, MAX);
  return { beskyt, loeft, nyt };
}

export function isKeywordPlan(v: unknown): v is KeywordPlan {
  const o = v as KeywordPlan | null;
  return Boolean(o && typeof o === "object" && typeof o.at === "string" && Array.isArray(o.beskyt) && Array.isArray(o.loeft) && Array.isArray(o.nyt));
}
