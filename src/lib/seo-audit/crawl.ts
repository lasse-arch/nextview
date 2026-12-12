import "server-only";
import { BlockedAddress, readLimited, safeFetchTo } from "@/lib/safe-fetch";
import { publicWebUrl } from "@/lib/public-host";
import type { BrowserReader } from "@/lib/seo-audit/browser-read";
import { isBotWall, platformOf, readLastmods, readPage, readRobots, readSitemap, shopOf, type PageFacts, type ShopFacts, type SiteFacts } from "@/lib/seo-audit/checks";

/*
 * Reads a website the way a search engine does: robots.txt, the sitemap,
 * llms.txt, the front page and up to MAX_PAGES pages it links to. Only public
 * addresses (safeFetch checks every redirect and, in production, the IP at
 * connect time), only GET, two at a time, each with a size and time limit.
 * Read-only - nothing is ever sent to the site. As ArpoSEO: a site whose
 * firewall shows a wait page gets a slower crawl and one more try a few
 * seconds later. When run.ts passes a BrowserReader,
 * pages that still show it are opened in a real browser (browser-read.ts);
 * otherwise they are left out and counted.
 */

const UA = "Mozilla/5.0 (compatible; ArpoSEO/1.0; +https://nextview360.dk)";
export const MAX_PAGES = 20;
const PAGE_BYTES = 3_000_000;

type BrowserGotLike = { url: string; text: string };
type Got = { status: number; url: string; text: string; ms: number; bytes: number; type: string; xRobots?: string };

async function get(url: string, max = PAGE_BYTES, timeoutMs = 15_000): Promise<Got | null> {
  const t0 = Date.now();
  try {
    const { res, url: final } = await safeFetchTo(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.5", "Accept-Language": "da,en;q=0.8" }, signal: AbortSignal.timeout(timeoutMs) });
    const body = await readLimited(res, max).catch(() => Buffer.alloc(0));
    return { status: res.status, url: final, text: body.toString("utf8"), ms: Date.now() - t0, bytes: body.length, type: res.headers.get("content-type") ?? "", xRobots: res.headers.get("x-robots-tag") ?? undefined };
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The pace of a crawl: a short gap between pages, a long one once the site has shown a wait page. */
class Pace {
  slow = false;
  wait = () => sleep(this.slow ? 2500 : 250);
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

export type Crawl = { site: SiteFacts; pages: PageFacts[]; start: string; homeText: string; shop: ShopFacts };

/** The whole site read. Throws with a reason in Danish when the front page can't be read at all. */
export async function crawlSite(address: string, maxPages = MAX_PAGES, browser: BrowserReader | null = null): Promise<Crawl> {
  const start = await publicWebUrl(address);
  if (!start) throw new Error("Adressen er ikke en offentlig hjemmeside.");
  let first = await get(start.href);
  if (!first) throw new Error("Adressen er ikke en offentlig hjemmeside.");
  const pace = new Pace();
  if (first.status === 200 && isBotWall(first.text)) {
    pace.slow = true;
    await sleep(5000);
    first = (await get(start.href)) ?? first;
    if (isBotWall(first.text) && browser) first = (await browser.read(start.href)) ?? first;
    if (isBotWall(first.text)) throw new Error(`${start.hostname} viser en ventside ("Et øjeblik") til automatiske besøg i stedet for forsiden, så den kan ikke læses lige nu. Prøv igen om lidt.`);
  }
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
  // What a sitemap says a page is (WordPress/Yoast and others split them: product-sitemap.xml, product_cat-sitemap.xml …).
  const fromProducts = new Set<string>();
  const fromCategories = new Set<string>();
  const sitemapFiles: { url: string; urls: number }[] = [];
  const lastmods: string[] = [];
  for (const sm of (robots.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`]).filter((s) => sameSite(s, host)).slice(0, 2)) {
    const r = await get(sm, 5_000_000, 15_000);
    if (!r || r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.text)) continue;
    sitemapFound = true;
    const locs = readSitemap(r.text);
    if (/<sitemapindex\b/i.test(r.text)) {
      // Product and page sitemaps first (WordPress/Shopify split them by kind).
      const rank = (l: string) => (/product_cat|product-cat|product_tag|pa_|categor|kategori|collection|tag/i.test(l) ? 2 : /product|produkt/i.test(l) ? 0 : /page|side/i.test(l) ? 1 : 3);
      for (const child of locs.filter((l) => sameSite(l, host)).sort((a, b) => rank(a) - rank(b)).slice(0, 4)) {
        const c = await get(child, 5_000_000, 15_000);
        if (c?.status !== 200) continue;
        const urls = readSitemap(c.text);
        sitemapUrls.push(...urls);
        sitemapFiles.push({ url: child.slice(0, 300), urls: urls.length });
        lastmods.push(...readLastmods(c.text));
        if (/product_cat|product-cat|product_tag|product_brand|pa_|categor|kategori|collection|tag/i.test(child)) for (const u of urls) fromCategories.add(norm(u));
        else if (/product|produkt/i.test(child)) for (const u of urls) fromProducts.add(norm(u));
      }
    } else {
      sitemapUrls.push(...locs);
      sitemapFiles.push({ url: sm.slice(0, 300), urls: locs.length });
      lastmods.push(...readLastmods(r.text));
    }
  }
  sitemapUrls = [...new Set(sitemapUrls.filter((u) => sameSite(u, host) && looksLikePage(u)).map(norm))];

  // Which pages: the front page, what it links to (the menu first), then the sitemap.
  const home = norm(first.url);
  // A webshop: a couple of categories and products first, so the shop itself is in what's read (and photographed).
  const all = [...new Set([...linksOn(first.text, first.url, host), ...sitemapUrls])].filter((u) => u !== home);
  const PRODUCT = /\/(products?|produkt(er)?|vare)\/[^/]+$/i;
  const CATEGORY = /\/(collections?|kategori(er)?|category|product-category|shop|butik)(\/[^/]+)?$/i;
  const isProduct = (u: string) => fromProducts.has(norm(u)) || PRODUCT.test(new URL(u).pathname);
  const isCategory = (u: string) => !isProduct(u) && (fromCategories.has(norm(u)) || CATEGORY.test(new URL(u).pathname));
  const cats = all.filter(isCategory);
  const prods = all.filter(isProduct);
  const others = all.filter((u) => !isCategory(u) && !isProduct(u));
  // A mix: a few categories and products, the other pages (about, delivery, contact …), then the rest.
  const queue = [...new Set([...cats.slice(0, 4), ...prods.slice(0, 4), ...others, ...cats, ...prods])].slice(0, maxPages - 1);
  const paced = async (u: string) => {
    await pace.wait();
    const r = await get(u);
    if (r && r.status === 200 && isBotWall(r.text)) pace.slow = true;
    return r;
  };
  const rest = await pool(queue, 2, paced);
  // Products only linked from the categories (common in WooCommerce): a few of them from there.
  if (!rest.some((r) => r && (isProduct(r.url) || /single-product|template-product/i.test(r.text.slice(0, 50_000))))) {
    const fromCats = [...new Set(rest.filter((r) => r && r.status === 200 && isCategory(r.url)).flatMap((r) => linksOn(r!.text, r!.url, host)).filter((u) => isProduct(u) || /\/shop\/[^/]+\/.+/.test(new URL(u).pathname)))].slice(0, 3);
    rest.push(...(await pool(fromCats, 2, paced)));
  }
  // Wait pages get one more try each (at most 6), one at a time, a few seconds apart.
  for (let i = 0, tries = 0; i < rest.length && tries < 6; i++) {
    const r = rest[i];
    if (!r || r.status !== 200 || !isBotWall(r.text)) continue;
    tries++;
    await sleep(4000);
    rest[i] = (await get(r.url)) ?? r;
  }
  // What is still a wait page is opened in the browser, one page at a time.
  if (browser) {
    for (let i = 0; i < rest.length; i++) {
      const r = rest[i];
      if (r && r.status === 200 && isBotWall(r.text)) rest[i] = (await browser.read(r.url)) ?? r;
    }
  }
  let walled = 0;
  const pages: PageFacts[] = [readPage(first.url, first.text, first)];
  const seen = new Set([home]);
  for (const r of rest) {
    if (!r) continue;
    const key = norm(r.url);
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.status === 200 && isBotWall(r.text)) {
      walled++;
      continue;
    }
    if (r.status >= 200 && r.status < 300 && !/html/i.test(r.type)) continue;
    const hint = isProduct(r.url) ? "product" : isCategory(r.url) ? "category" : undefined;
    pages.push(r.status >= 200 && r.status < 300 ? readPage(r.url, r.text, { ...r, hint }) : { ...readPage(r.url, "", r), status: r.status });
  }

  // Which read pages link to which (the link map, and how many links each page gets from the others).
  const texts = new Map<string, Got | BrowserGotLike>([[home, first], ...rest.filter((r): r is Got => r != null).map((r) => [norm(r.url), r] as [string, Got])]);
  const index = new Map(pages.map((p, i) => [norm(p.url), i]));
  const links: [number, number][] = [];
  pages.forEach((p, i) => {
    const got = texts.get(norm(p.url));
    if (!got || !p.status || p.status >= 300) return;
    for (const to of new Set(linksOn(got.text, got.url, host))) {
      const j = index.get(to);
      if (j != null && j !== i) links.push([i, j]);
    }
  });
  pages.forEach((p, i) => (p.inlinks = new Set(links.filter(([, to]) => to === i).map(([from]) => from)).size));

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
    shop: shopOf(platformOf(first.text), pages),
    site: {
      host,
      https: first.url.startsWith("https://"),
      httpRedirects: httpRes && httpRes.status ? httpRes.url.startsWith("https://") : null,
      robots: { found: robotsText != null, sitemaps: robots.sitemaps, blockedAll: robots.blockedAll },
      aiBots: robots.aiBots,
      sitemap: { found: sitemapFound, urls: sitemapUrls.length },
      sitemapFiles,
      lastmod: { with: Math.min(lastmods.length, sitemapUrls.length), of: sitemapUrls.length, newest: lastmods.length ? lastmods.sort()[lastmods.length - 1] : null },
      links: links.slice(0, 600),
      walled,
      llms: { found: Boolean(llmsRes && llmsRes.status === 200 && !/html/i.test(llmsRes.type) && llmsRes.text.trim().length > 20), bytes: llmsRes?.bytes ?? 0 },
    },
  };
}

/** Lighthouse's four scores (0-100). */
export type LighthouseScores = { performance: number | null; accessibility: number | null; bestPractices: number | null; seo: number | null };
/** What Lighthouse says would make the page faster, as Google words it in Danish, with the time it would save. */
export type LighthouseFix = { title: string; savingsMs: number };

export type PageSpeed = {
  /** The performance score on mobile (what the score cards and issues use). */
  score: number;
  lcpMs: number | null;
  cls: number | null;
  inpMs: number | null;
  /** The numbers are from real Chrome visitors (else from the test). */
  field: boolean;
  /** Google Lighthouse in full: the four scores on mobile and on a computer, the test's own times, and the biggest fixes. */
  mobile?: LighthouseScores;
  desktop?: LighthouseScores | null;
  fcpMs?: number | null;
  tbtMs?: number | null;
  speedIndexMs?: number | null;
  fixes?: LighthouseFix[];
};

type PsiJson = {
  lighthouseResult?: {
    categories?: Record<string, { score?: number | null }>;
    audits?: Record<string, { title?: string; numericValue?: number; score?: number | null; metricSavings?: Record<string, number>; details?: { type?: string; overallSavingsMs?: number } }>;
  };
  loadingExperience?: { metrics?: Record<string, { percentile?: number }> };
};

/** One Lighthouse run at Google (PageSpeed Insights, in Danish). */
async function lighthouse(url: string, strategy: "mobile" | "desktop"): Promise<PsiJson | null> {
  const q = new URLSearchParams({ url, strategy, locale: "da" });
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) q.append("category", c);
  if (process.env.PAGESPEED_API_KEY) q.set("key", process.env.PAGESPEED_API_KEY);
  try {
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, { signal: AbortSignal.timeout(90_000) });
    return res.ok ? ((await res.json()) as PsiJson) : null;
  } catch {
    return null;
  }
}

const pct = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v * 100) : null);
const scoresOf = (j: PsiJson | null): LighthouseScores | null => {
  const c = j?.lighthouseResult?.categories;
  if (!c) return null;
  return { performance: pct(c.performance?.score), accessibility: pct(c.accessibility?.score), bestPractices: pct(c["best-practices"]?.score), seo: pct(c.seo?.score) };
};

/**
 * Google Lighthouse (PageSpeed Insights) for the front page on mobile and on a computer - with PAGESPEED_API_KEY when
 * set; null when Google doesn't answer on mobile.
 */
export async function pageSpeed(url: string): Promise<PageSpeed | null> {
  const [j, d] = await Promise.all([lighthouse(url, "mobile"), lighthouse(url, "desktop")]);
  const score = j?.lighthouseResult?.categories?.performance?.score;
  if (!j || typeof score !== "number") return null;
  const f = j.loadingExperience?.metrics;
  const field = Boolean(f?.LARGEST_CONTENTFUL_PAINT_MS?.percentile);
  const a = j.lighthouseResult?.audits ?? {};
  const num = (k: string) => (typeof a[k]?.numericValue === "number" ? Math.round(a[k].numericValue!) : null);
  // The time a fix would save: the older Lighthouse says it as overallSavingsMs on an "opportunity", the newer as
  // metricSavings (LCP or FCP) on its insights - whichever is there.
  const saves = (x: (typeof a)[string]) => Math.max(x.details?.overallSavingsMs ?? 0, x.metricSavings?.LCP ?? 0, x.metricSavings?.FCP ?? 0);
  const fixes = Object.values(a)
    .filter((x) => x.title && typeof x.score === "number" && x.score < 0.9 && saves(x) >= 100)
    .map((x) => ({ title: x.title!.replace(/`/g, "").slice(0, 160), savingsMs: Math.round(saves(x)) }))
    .sort((x, y) => y.savingsMs - x.savingsMs)
    .filter((x, n, all) => all.findIndex((y) => y.title === x.title) === n)
    .slice(0, 6);
  return {
    score: Math.round(score * 100),
    field,
    lcpMs: f?.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? a["largest-contentful-paint"]?.numericValue ?? null,
    cls: f?.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile != null ? f.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : (a["cumulative-layout-shift"]?.numericValue ?? null),
    inpMs: f?.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
    mobile: scoresOf(j)!,
    desktop: scoresOf(d),
    fcpMs: num("first-contentful-paint"),
    tbtMs: num("total-blocking-time"),
    speedIndexMs: num("speed-index"),
    fixes,
  };
}

/** One page read the same way as the site's own (a competitor's front page in the extended analysis); null when it can't be read. */
export async function readOnePage(address: string): Promise<{ page: PageFacts; text: string } | null> {
  const start = await publicWebUrl(address);
  if (!start) return null;
  const r = await get(start.href, PAGE_BYTES, 12_000);
  if (!r || r.status < 200 || r.status >= 300 || !/html/i.test(r.type)) return null;
  const text = r.text.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
  return { page: readPage(r.url, r.text, r), text };
}
