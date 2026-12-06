import "server-only";
import { BlockedAddress, readLimited, safeFetchTo } from "@/lib/safe-fetch";
import { publicWebUrl } from "@/lib/public-host";
import { readPage, readRobots, readSitemap, type PageFacts, type SiteFacts } from "@/lib/seo-audit/checks";

/*
 * Reads a website the way a search engine does: robots.txt, the sitemap,
 * llms.txt, the front page and up to MAX_PAGES pages it links to. Only public
 * addresses (safeFetch checks every redirect and, in production, the IP at
 * connect time), only GET, a few at a time, each with a size and time limit.
 * Read-only - nothing is ever sent to the site.
 */

const UA = "Mozilla/5.0 (compatible; ArpoSEO/1.0; +https://nextview360.dk)";
export const MAX_PAGES = 20;
const PAGE_BYTES = 3_000_000;

type Got = { status: number; url: string; text: string; ms: number; bytes: number; type: string };

async function get(url: string, max = PAGE_BYTES, timeoutMs = 15_000): Promise<Got | null> {
  const t0 = Date.now();
  try {
    const { res, url: final } = await safeFetchTo(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.5", "Accept-Language": "da,en;q=0.8" }, signal: AbortSignal.timeout(timeoutMs) });
    const body = await readLimited(res, max).catch(() => Buffer.alloc(0));
    return { status: res.status, url: final, text: body.toString("utf8"), ms: Date.now() - t0, bytes: body.length, type: res.headers.get("content-type") ?? "" };
  } catch (err) {
    if (err instanceof BlockedAddress) return null;
    return { status: 0, url, text: "", ms: Date.now() - t0, bytes: 0, type: "" };
  }
}

const sameSite = (a: string, host: string) => {
  try {
    return new URL(a).hostname.replace(/^www\./, "") === host;
  } catch {
    return false;
  }
};
/** One address per page: no #, no tracking parameters, no trailing slash difference. */
const norm = (u: string) => {
  const url = new URL(u);
  url.hash = "";
  for (const k of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$)/i.test(k)) url.searchParams.delete(k);
  return url.href.replace(/\/$/, "");
};
const looksLikePage = (u: string) => !/\.(pdf|jpe?g|png|gif|webp|svg|mp4|mov|zip|docx?|xlsx?|pptx?|ics|xml|txt|css|js)(\?|$)/i.test(u);

function linksOn(html: string, base: string, host: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const href = (m[1] ?? m[2] ?? "").trim();
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript|data):/i.test(href)) continue;
    try {
      const abs = new URL(href, base).href;
      if (sameSite(abs, host) && looksLikePage(abs)) out.push(norm(abs));
    } catch {
      /* not a link */
    }
  }
  return out;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

export type Crawl = { site: SiteFacts; pages: PageFacts[]; start: string; homeText: string };

/** The whole site read. Throws with a reason in Danish when the front page can't be read at all. */
export async function crawlSite(address: string): Promise<Crawl> {
  const start = await publicWebUrl(address);
  if (!start) throw new Error("Adressen er ikke en offentlig hjemmeside.");
  const first = await get(start.href);
  if (!first) throw new Error("Adressen er ikke en offentlig hjemmeside.");
  if (first.status === 0) throw new Error(`${start.hostname} svarer ikke.`);
  if (first.status >= 400) throw new Error(`${start.hostname} svarede ${first.status}.`);
  const origin = new URL(first.url).origin;
  const host = new URL(first.url).hostname.replace(/^www\./, "");

  const [robotsRes, llmsRes, httpRes] = await Promise.all([
    get(`${origin}/robots.txt`, 500_000, 10_000),
    get(`${origin}/llms.txt`, 500_000, 10_000),
    get(`http://${new URL(first.url).host}/`, 50_000, 10_000),
  ]);
  const robotsText = robotsRes && robotsRes.status === 200 && !/html/i.test(robotsRes.type) ? robotsRes.text : null;
  const robots = readRobots(robotsText);

  // The sitemap: from robots.txt, else the usual address - one level of sitemap index followed.
  let sitemapUrls: string[] = [];
  let sitemapFound = false;
  for (const sm of (robots.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`]).filter((s) => sameSite(s, host)).slice(0, 2)) {
    const r = await get(sm, 5_000_000, 15_000);
    if (!r || r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.text)) continue;
    sitemapFound = true;
    const locs = readSitemap(r.text);
    if (/<sitemapindex\b/i.test(r.text)) {
      for (const child of locs.filter((l) => sameSite(l, host)).slice(0, 3)) {
        const c = await get(child, 5_000_000, 15_000);
        if (c?.status === 200) sitemapUrls.push(...readSitemap(c.text));
      }
    } else sitemapUrls.push(...locs);
  }
  sitemapUrls = [...new Set(sitemapUrls.filter((u) => sameSite(u, host) && looksLikePage(u)).map(norm))];

  // Which pages: the front page, what it links to (the menu first), then the sitemap.
  const home = norm(first.url);
  const queue = [...new Set([...linksOn(first.text, first.url, host), ...sitemapUrls])].filter((u) => u !== home).slice(0, MAX_PAGES - 1);
  const rest = await pool(queue, 4, (u) => get(u));
  const pages: PageFacts[] = [readPage(first.url, first.text, first)];
  const seen = new Set([home]);
  for (const r of rest) {
    if (!r) continue;
    const key = norm(r.url);
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.status >= 200 && r.status < 300 && !/html/i.test(r.type)) continue;
    pages.push(r.status >= 200 && r.status < 300 ? readPage(r.url, r.text, r) : { ...readPage(r.url, "", r), status: r.status });
  }

  const homeText = first.text
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);

  return {
    start: first.url,
    homeText,
    pages,
    site: {
      host,
      https: first.url.startsWith("https://"),
      httpRedirects: httpRes && httpRes.status ? httpRes.url.startsWith("https://") : null,
      robots: { found: robotsText != null, sitemaps: robots.sitemaps, blockedAll: robots.blockedAll },
      aiBots: robots.aiBots,
      sitemap: { found: sitemapFound, urls: sitemapUrls.length },
      llms: { found: Boolean(llmsRes && llmsRes.status === 200 && !/html/i.test(llmsRes.type) && llmsRes.text.trim().length > 20), bytes: llmsRes?.bytes ?? 0 },
    },
  };
}

export type PageSpeed = { score: number; lcpMs: number | null; cls: number | null; inpMs: number | null; field: boolean };

/** Google PageSpeed (mobile) for the front page - with PAGESPEED_API_KEY when set; null when Google doesn't answer. */
export async function pageSpeed(url: string): Promise<PageSpeed | null> {
  const q = new URLSearchParams({ url, strategy: "mobile", category: "performance" });
  if (process.env.PAGESPEED_API_KEY) q.set("key", process.env.PAGESPEED_API_KEY);
  try {
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      lighthouseResult?: { categories?: { performance?: { score?: number } }; audits?: Record<string, { numericValue?: number }> };
      loadingExperience?: { metrics?: Record<string, { percentile?: number }> };
    };
    const score = j.lighthouseResult?.categories?.performance?.score;
    if (typeof score !== "number") return null;
    const f = j.loadingExperience?.metrics;
    const field = Boolean(f?.LARGEST_CONTENTFUL_PAINT_MS?.percentile);
    const a = j.lighthouseResult?.audits ?? {};
    return {
      score: Math.round(score * 100),
      field,
      lcpMs: f?.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? a["largest-contentful-paint"]?.numericValue ?? null,
      cls: f?.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile != null ? f.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : (a["cumulative-layout-shift"]?.numericValue ?? null),
      inpMs: f?.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
    };
  } catch {
    return null;
  }
}
