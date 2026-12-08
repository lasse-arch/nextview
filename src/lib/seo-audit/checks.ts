/*
 * SEO/GEO analysis, the part that needs no network: a page's HTML read into
 * facts, the site's robots.txt read for the AI crawlers, and the facts turned
 * into findings and scores. Pure functions (tested in checks.test.ts) - the
 * fetching is in crawl.ts, nextviewAI's part in ai.ts. The HTML comes from
 * someone else's site, so it is only ever read as text here, and every value
 * kept is cut to a sane length.
 */

export type PageFacts = {
  url: string;
  status: number;
  ms: number;
  bytes: number;
  title: string;
  description: string;
  h1: string[];
  h2: number;
  questions: number;
  canonical: string;
  robots: string;
  lang: string;
  viewport: boolean;
  og: { title: boolean; description: boolean; image: boolean };
  schema: string[];
  /** From Organization/LocalBusiness JSON-LD: what AI answers and Google can quote as facts. */
  org: { name?: string; phone?: boolean; address?: boolean; sameAs: number } | null;
  images: number;
  imagesNoAlt: number;
  words: number;
  internalLinks: number;
  hreflang: number;
  /** Little text in the HTML itself but scripts that build the page: AI crawlers (that don't run JavaScript) see almost nothing. */
  clientRendered: boolean;
  /** What kind of page, for a webshop: a product, a category (list of products), the basket - or anything else. */
  kind: "product" | "category" | "cart" | "page";
  /** Product JSON-LD on the page: how many, and whether they carry a price and stock status (Google Shopping, AI shopping answers). */
  products: { count: number; price: boolean; availability: boolean };
  /** Links in the header/menu - how big the navigation is. */
  navLinks: number;
  /** What a shopper looks for, found in the page's words and markup. */
  signals: {
    search: boolean;
    breadcrumbs: boolean;
    reviews: boolean;
    shipping: boolean;
    returns: boolean;
    payment: boolean;
    addToCart: boolean;
    /** Filters (size, colour, price …) on a list of products. */
    filters: boolean;
    /** Sorting (price, newest …) on a list of products. */
    sorting: boolean;
    /** Free shipping (or free delivery over an amount) said on the page. */
    freeShipping: boolean;
    /** When it arrives: "1-3 hverdage", "sendes i dag" … */
    deliveryTime: boolean;
    /** In stock / sold out said on the page. */
    stock: boolean;
    /** A size guide (clothes, shoes). */
    sizeGuide: boolean;
    /** Sizes to choose between on the page (clothes, shoes) - where a size guide is expected. */
    sizes: boolean;
    /** A phone number or a chat to ask. */
    contact: boolean;
    /** Stars or reviews on this page itself (not only a Trustpilot link in the footer). */
    productReviews: boolean;
  };
  /** A wait or "are you a robot" page (Cloudflare, LiteSpeed, captcha …) instead of the page itself. */
  botWall: boolean;
  // For the AI Search report (absent in analyses from before 8 Dec 2026):
  /** Images with alt="" (decorative - fine) as against no alt at all (imagesNoAlt). */
  imagesEmptyAlt?: number;
  /** Bullet/numbered lists and tables in the page's text. */
  lists?: number;
  tables?: number;
  /** Who wrote it: an author meta tag, rel=author, an author in the JSON-LD or a Person. */
  author?: boolean;
  /** The newest date the page states (dateModified/datePublished, article:modified_time, <time datetime>), YYYY-MM-DD. */
  dated?: string | null;
  /** Limits on quoting the page in results and AI answers: nosnippet/max-snippet (meta or header) and data-nosnippet sections. */
  snippet?: { nosnippet: boolean; maxSnippet: number | null; dataNosnippet: number };
  /** The X-Robots-Tag header, when the page sends one. */
  xRobots?: string;
  /** How many of the other pages read link here (set by the crawl). */
  inlinks?: number;
  /** Who is behind the site, as said on the page: a CVR number, an e-mail address, a link to an about page and to a contact page. */
  sender?: { cvr: boolean; email: boolean; about: boolean; contact: boolean };
};

export type ShopFacts = { isShop: boolean; platform: string | null };

export type SiteFacts = {
  host: string;
  https: boolean;
  httpRedirects: boolean | null;
  robots: { found: boolean; sitemaps: string[]; blockedAll: boolean };
  aiBots: { bot: string; who: string; allowed: boolean }[];
  sitemap: { found: boolean; urls: number };
  llms: { found: boolean; bytes: number };
  /** Pages that kept showing a wait or "are you a robot" page instead of the page (left out of the findings). */
  walled?: number;
  /** The sitemap files read and how many addresses each had (a sitemap index's children). */
  sitemapFiles?: { url: string; urls: number }[];
  /** lastmod in the sitemap: how many addresses have one, and the newest (YYYY-MM-DD). */
  lastmod?: { with: number; of: number; newest: string | null };
  /** Internal links between the pages read, as [from, to] indexes into pages (for the link map). */
  links?: [number, number][];
};

export type Area = "seo" | "geo" | "tech" | "content" | "shop";
export type Severity = "high" | "medium" | "low";
export type Issue = { id: string; area: Area; severity: Severity; title: string; detail: string; pages: string[] };
export type Scores = { seo: number; geo: number; tech: number; content: number; total: number; ai: number | null; shop?: number | null };

/** The crawlers behind AI answers - who reads the site for ChatGPT, Claude, Perplexity, Gemini and Apple. */
export const AI_BOTS: { bot: string; who: string }[] = [
  { bot: "GPTBot", who: "OpenAI (træning)" },
  { bot: "OAI-SearchBot", who: "ChatGPT-søgning" },
  { bot: "ChatGPT-User", who: "ChatGPT, når en bruger spørger" },
  { bot: "ClaudeBot", who: "Anthropic (træning)" },
  { bot: "Claude-SearchBot", who: "Claude-søgning" },
  { bot: "PerplexityBot", who: "Perplexity" },
  { bot: "Google-Extended", who: "Gemini" },
  { bot: "Applebot-Extended", who: "Apple Intelligence" },
  { bot: "CCBot", who: "Common Crawl (bruges af mange AI-modeller)" },
];

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n) % 0x110000))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16) % 0x110000));
const strip = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string) => decode(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((x) => x != null) ?? "").trim();
const tags = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];
const inner = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "gi"))].map((m) => strip(m[1]));
const meta = (html: string, key: string) => {
  const t = tags(html, "meta").find((m) => attr(m, "name").toLowerCase() === key || attr(m, "property").toLowerCase() === key);
  return t ? attr(t, "content") : "";
};

/** schema.org types in a JSON-LD value (with @graph and nested items), and the business's facts if it's there. */
function readJsonLd(value: unknown, types: Set<string>, org: { v: PageFacts["org"]; products?: PageFacts["products"]; author?: boolean; dates?: string[] }, depth = 0) {
  if (depth > 6 || value == null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const v of value.slice(0, 50)) readJsonLd(v, types, org, depth + 1);
    return;
  }
  const o = value as Record<string, unknown>;
  const t = o["@type"];
  const list = (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string").map((x) => x.replace(/^https?:\/\/schema\.org\//, "").slice(0, 40));
  for (const x of list) types.add(x);
  if (o.author != null || list.includes("Person")) org.author = true;
  for (const k of ["dateModified", "datePublished"]) if (typeof o[k] === "string") (org.dates ??= []).push(o[k] as string);
  if (list.includes("Product") || list.includes("ProductGroup")) {
    const p = (org.products ??= { count: 0, price: false, availability: false });
    p.count++;
    const offers = [o.offers, (o.offers as Record<string, unknown> | undefined)?.offers].flat().filter((x): x is Record<string, unknown> => x != null && typeof x === "object");
    if (offers.some((x) => x.price != null || x.lowPrice != null)) p.price = true;
    if (offers.some((x) => typeof x.availability === "string")) p.availability = true;
  }
  // The business: any typed thing with a name and a phone or an address (Florist, Dentist, LegalService …) - not a
  // person, a place or a page. The most complete one wins.
  const NOT_ORG = /^(Person|PostalAddress|Place|City|Country|AdministrativeArea|GeoCoordinates|WebSite|WebPage|CollectionPage|AboutPage|ContactPage|BreadcrumbList|ListItem|ItemList|Offer|AggregateOffer|Product|Brand|Question|Answer|FAQPage|ImageObject|Review|Rating|AggregateRating|OpeningHoursSpecification|SearchAction|EntryPoint)$/;
  const isOrg = list.length > 0 && list.every((x) => !NOT_ORG.test(x)) && typeof o.name === "string" && (o.telephone != null || o.address != null || /Organization|Business|Store|Service|Corporation/.test(list.join(" ")));
  if (isOrg) {
    const sameAs = Array.isArray(o.sameAs) ? o.sameAs.length : typeof o.sameAs === "string" ? 1 : 0;
    const found = { name: cut(String(o.name), 120), phone: typeof o.telephone === "string" && o.telephone.length > 5, address: o.address != null, sameAs };
    const rank = (v: NonNullable<PageFacts["org"]>) => Number(v.phone) + Number(v.address) + Math.min(v.sameAs, 1);
    if (!org.v || rank(found) > rank(org.v)) org.v = found;
  }
  for (const [k, v] of Object.entries(o)) if (k !== "@context" && typeof v === "object") readJsonLd(v, types, org, depth + 1);
}

/** One page's HTML as facts. `url` is where it ended up (after redirects). */
export function readPage(url: string, html: string, meta2: { status: number; ms: number; bytes: number; hint?: "product" | "category"; xRobots?: string }): PageFacts {
  const host = new URL(url).hostname.replace(/^www\./, "");
  const head = html.slice(0, 200_000);
  const body = html.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ");
  const text = strip(body.replace(/<head\b[\s\S]*?<\/head>/i, " "));
  const words = text ? text.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length : 0;
  const types = new Set<string>();
  const org: { v: PageFacts["org"]; products?: PageFacts["products"]; author?: boolean; dates?: string[] } = { v: null };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      readJsonLd(JSON.parse(m[1].trim()), types, org);
    } catch {
      types.add("(ugyldig JSON-LD)");
    }
  }
  const imgs = tags(body, "img");
  let internal = 0;
  for (const a of tags(body, "a")) {
    const href = attr(a, "href");
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) continue;
    try {
      if (new URL(href, url).hostname.replace(/^www\./, "") === host) internal++;
    } catch {
      /* not a link */
    }
  }
  const scripts = (html.match(/<script\b[^>]*\bsrc=/gi) ?? []).length;
  const headings = [...inner(body, "h2"), ...inner(body, "h3")];
  const canonicalTag = tags(head, "link").find((l) => attr(l, "rel").toLowerCase() === "canonical");
  const lower = text.toLowerCase();
  const nav = [...body.matchAll(/<(nav|header)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]).join(" ");
  const products = org.products ?? { count: 0, price: false, availability: false };
  const path = new URL(url).pathname.toLowerCase();
  const signals = {
    search:
      /<input\b[^>]*(type\s*=\s*["']?search|name\s*=\s*["']?(q|s|search|query|soeg|sog)["'\s>])/i.test(body) ||
      /role\s*=\s*["']search/i.test(body) ||
      /<a\b[^>]*href\s*=\s*["'][^"']*\/(search|soeg|sog)(\?|["'/])/i.test(body) ||
      /aria-label\s*=\s*["'][^"']*\b(søg|search)/i.test(body) ||
      /predictive-search|search-modal|header__search|search-form|searchform|clerk-search|hellosearch|doofinder|addsearch/i.test(html) ||
      // Search that is drawn by script (headless shops): the site says so in its
      // schema, or ships a search component the page loads.
      /"@type"\s*:\s*"SearchAction"/.test(html) ||
      /\b(bento-search|search-(bar|box|overlay|drawer|button|dialog)|SearchBar|SearchOverlay|SearchDrawer)\b/.test(html),
    breadcrumbs: types.has("BreadcrumbList") || /breadcrumb/i.test(body),
    reviews: types.has("AggregateRating") || types.has("Review") || /trustpilot|anmeldelse|kundeanmeld|reviews?\b/i.test(html),
    shipping: /fri fragt|gratis fragt|levering|fragt|forsendelse|free shipping|delivery/i.test(lower),
    returns: /retur|fortrydelsesret|bytte|returns?\b/i.test(lower),
    payment: /mobilepay|klarna|dankort|visa|mastercard|apple pay|google pay|viabill|paypal/i.test(html),
    addToCart: /læg i kurv|tilføj til kurv|læg i indkøbskurv|køb nu|add to cart|add to bag|in den warenkorb/i.test(lower),
    filters: /facet|filter\.v\.|data-filter|\bwpf[_-]|berocket|\bwoof\b|yith-wcan|filter-group|collection-filters|filter-drawer|product-filter|\bfilter__|js-filter|\?filter_|[?&]pa_[a-z]/i.test(body) || /\b(filtrer|filtre|filter)\b/i.test(lower),
    sorting: /name\s*=\s*["'](orderby|sort_by|sort)["']|[?&](sort_by|orderby)=|\bsortér|\bsorter efter|\bsort by\b/i.test(body),
    freeShipping: /(fri|gratis) (fragt|levering|forsendelse)|free (shipping|delivery)/i.test(lower),
    deliveryTime: /\d+\s*[-–]\s*\d+\s*(hverdage|arbejdsdage|dage)|\b\d+\s*(hverdage|arbejdsdage)|levering (i morgen|næste dag)|sendes (i dag|samme dag|indenfor|inden for)|leveringstid|levertid|bestil inden/i.test(lower),
    stock: products.availability || /på lager|udsolgt|få på lager|lagerstatus|in stock|sold out/i.test(lower),
    sizeGuide: /størrelsesguide|størrelses-guide|størrelsesskema|størrelsestabel|size ?guide|size ?chart|pasformsguide|find din størrelse/i.test(lower),
    sizes: /\b(XS|S|M|L|XL|XXL)\b.{0,40}\b(XS|S|M|L|XL|XXL)\b/.test(text) && /størrelse|size/i.test(lower),
    contact: /href\s*=\s*["']tel:/i.test(body) || /tawk\.to|zendesk|intercom|crisp\.chat|livechat|freshchat|gorgias|tidio|messenger-chat|chat-widget/i.test(html),
    productReviews: types.has("AggregateRating") || types.has("Review") || /star-rating|stjerner|rating__|jdgm-|yotpo|stamped|trustpilot-widget|loox|okendo|reviews-io|anmeldelser\s*\(\d+\)/i.test(body),
  };
  // The shop system's own marks on the page: WooCommerce/Shopify body classes, og:type.
  const bodyClass = attr(tags(html, "body")[0] ?? "", "class");
  const ogType = meta(head, "og:type").toLowerCase();
  const kind: PageFacts["kind"] =
    /\/(cart|kurv|basket|indkobskurv|indkoebskurv|checkout)(\/|$)/.test(path) || /woocommerce-cart|template-cart/.test(bodyClass) ? "cart"
    : /single-product|template-product|product-template/.test(bodyClass) || ogType === "product" || ogType === "og:product" ? "product"
    : /tax-product_cat|tax-product_tag|tax-pa_|post-type-archive-product|template-collection|woocommerce-shop/.test(bodyClass) ? "category"
    : meta2.hint ? meta2.hint
    : products.count === 1 || /\/(products?|produkt(er)?|vare)\/[^/]+/.test(path) || (signals.addToCart && products.count > 0 && products.count < 3) ? "product"
    : /\/(collections?|kategori(er)?|category|product-category|shop|butik)(\/|$)/.test(path) || types.has("CollectionPage") || products.count >= 3 ? "category"
    : "page";
  // The AI Search report's facts.
  const robotsAll = `${meta(head, "robots")} ${meta(head, "googlebot")} ${meta2.xRobots ?? ""}`.toLowerCase();
  const maxSnip = /max-snippet\s*:\s*(-?\d+)/.exec(robotsAll);
  const dates = [
    ...(org.dates ?? []),
    meta(head, "article:modified_time"),
    meta(head, "article:published_time"),
    ...tags(body, "time").map((t) => attr(t, "datetime")),
  ]
    .map((d) => /^(\d{4}-\d{2}-\d{2})/.exec(d.trim())?.[1])
    .filter((d): d is string => Boolean(d) && d! >= "2000-01-01" && d! <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10))
    .sort();
  const hrefs = tags(body, "a").map((a) => attr(a, "href").toLowerCase());
  const ext = {
    imagesEmptyAlt: imgs.filter((i) => /\salt\s*=\s*(""|'')/i.test(i)).length,
    lists: Math.max(0, tags(body, "ul").length + tags(body, "ol").length - tags(nav, "ul").length - tags(nav, "ol").length),
    tables: tags(body, "table").length,
    author: Boolean(org.author || meta(head, "author") || tags(html, "link").some((l) => attr(l, "rel").toLowerCase() === "author") || /\srel\s*=\s*["']?author/i.test(body)),
    dated: dates.length ? dates[dates.length - 1] : null,
    snippet: { nosnippet: /\bnosnippet\b/.test(robotsAll), maxSnippet: maxSnip ? Number(maxSnip[1]) : null, dataNosnippet: (body.match(/\sdata-nosnippet\b/gi) ?? []).length },
    xRobots: meta2.xRobots ? cut(meta2.xRobots, 100) : undefined,
    sender: {
      cvr: /\b(cvr|cvr-nr|cvr\.?\s*nr)\.?\s*:?\s*(dk)?\s*\d{2}\s?\d{2}\s?\d{2}\s?\d{2}\b/i.test(text),
      email: hrefs.some((h) => h.startsWith("mailto:")) || /[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text),
      about: hrefs.some((h) => /\/(om-os|om|about|about-us|hvem-er-vi|virksomheden)(\/|$|\?|#)/.test(h)),
      contact: hrefs.some((h) => /\/(kontakt|kontakt-os|contact|contact-us)(\/|$|\?|#)/.test(h)),
    },
  };
  return {
    ...ext,
    url,
    status: meta2.status,
    ms: meta2.ms,
    bytes: meta2.bytes,
    title: cut(inner(head, "title")[0] ?? "", 200),
    description: cut(meta(head, "description"), 400),
    h1: inner(body, "h1").map((h) => cut(h, 160)).slice(0, 5),
    h2: inner(body, "h2").length,
    questions: headings.filter((h) => h.trim().endsWith("?")).length,
    canonical: canonicalTag ? cut(attr(canonicalTag, "href"), 300) : "",
    robots: cut(meta(head, "robots").toLowerCase(), 100),
    lang: cut(attr(tags(html, "html")[0] ?? "", "lang"), 20),
    viewport: Boolean(meta(head, "viewport")),
    og: { title: Boolean(meta(head, "og:title")), description: Boolean(meta(head, "og:description")), image: Boolean(meta(head, "og:image")) },
    schema: [...types].slice(0, 20),
    org: org.v,
    images: imgs.length,
    imagesNoAlt: imgs.filter((i) => !/\salt\s*=/i.test(i)).length,
    words,
    internalLinks: internal,
    hreflang: tags(head, "link").filter((l) => attr(l, "rel").toLowerCase() === "alternate" && attr(l, "hreflang")).length,
    clientRendered: words < 80 && scripts >= 2 && /<div[^>]+id=["'](root|app|__next|__nuxt)["']/i.test(html),
    kind,
    products,
    navLinks: tags(nav, "a").length,
    signals,
    botWall: isBotWall(html, words),
  };
}

/** A wait or "are you a robot" page from a firewall (Cloudflare, LiteSpeed, SiteGround, Imunify, captcha …) instead of the page itself. */
export function isBotWall(html: string, words?: number): boolean {
  const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "").trim();
  if (/^(et øjeblik|one moment,? please|just a moment|attention required|checking your browser|vent venligst|please wait|access denied|verifying you are human|security check|ddos-guard)/i.test(decode(title))) return true;
  const n = words ?? strip(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")).split(/\s+/).length;
  return n < 80 && /cf-chl|challenge-platform|sgcaptcha|imunify|lsrecaptcha|captcha_incorrect|g-recaptcha|hcaptcha|turnstile|bot verification/i.test(html);
}

/** robots.txt: is each AI crawler let in (a "Disallow: /" in its own group, or in * when it has none, shuts it out)? */
export function readRobots(text: string | null): { sitemaps: string[]; blockedAll: boolean; aiBots: SiteFacts["aiBots"] } {
  const groups: { agents: string[]; disallowAll: boolean; allowRoot: boolean }[] = [];
  const sitemaps: string[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of (text ?? "").split(/\r?\n/).slice(0, 5000)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "sitemap") {
      if (/^https?:\/\//i.test(value) && sitemaps.length < 10) sitemaps.push(cut(value, 300));
      continue;
    }
    if (key === "user-agent") {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], disallowAll: false, allowRoot: false }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "disallow" && value === "/") current.disallowAll = true;
    if (key === "allow" && value === "/") current.allowRoot = true;
  }
  const blocked = (agent: string) => {
    const own = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.toLowerCase().includes(a)));
    const rules = own.length ? own : groups.filter((g) => g.agents.includes("*"));
    return rules.some((g) => g.disallowAll && !g.allowRoot);
  };
  return { sitemaps, blockedAll: blocked("*"), aiBots: AI_BOTS.map((b) => ({ ...b, allowed: !blocked(b.bot) })) };
}

/** Which shop or site system a page is built with, from its HTML. */
export function platformOf(html: string): string | null {
  const h = html.slice(0, 600_000);
  if (/cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(h)) return "Shopify";
  if (/woocommerce/i.test(h)) return "WooCommerce";
  if (/Magento_|mage\/cookies|\/static\/version\d+\/frontend/i.test(h)) return "Magento";
  if (/prestashop/i.test(h)) return "PrestaShop";
  if (/dandomain|smartweb|\/upload_dir\/shop/i.test(h)) return "DanDomain/SmartWeb";
  if (/shoporama/i.test(h)) return "Shoporama";
  if (/wixstatic\.com|_wixCssImports|wix-code/i.test(h)) return "Wix";
  if (/squarespace/i.test(h)) return "Squarespace";
  if (/webflow\.(com|io)|data-wf-page/i.test(h)) return "Webflow";
  if (/bigcommerce/i.test(h)) return "BigCommerce";
  if (/wp-content|wp-includes/i.test(h)) return "WordPress";
  return null;
}

const SHOP_PLATFORMS = new Set(["Shopify", "WooCommerce", "Magento", "PrestaShop", "DanDomain/SmartWeb", "Shoporama", "BigCommerce"]);

/** Is it a webshop: a shop system, or products and a basket on the pages read. */
export function shopOf(platform: string | null, pages: PageFacts[]): ShopFacts {
  const productish = pages.filter((p) => p.kind === "product" || p.kind === "category").length;
  return { platform, isShop: (platform != null && SHOP_PLATFORMS.has(platform)) || productish >= 2 || pages.some((p) => p.signals.addToCart && p.products.count > 0) };
}

/** The `<lastmod>` dates (YYYY-MM-DD) of a sitemap's `<url>` entries - one per entry that has one. */
export function readLastmods(xml: string): string[] {
  return [...xml.matchAll(/<url>[\s\S]*?<\/url>/gi)]
    .map((m) => /<lastmod>\s*(\d{4}-\d{2}-\d{2})/i.exec(m[0])?.[1])
    .filter((d): d is string => Boolean(d))
    .slice(0, 5000);
}

/** The `<loc>` addresses in a sitemap (or sitemap index). */
export function readSitemap(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decode(m[1])).slice(0, 5000);
}

const SEVERITY_WEIGHT: Record<Severity, number> = { high: 18, medium: 9, low: 4 };

/** The findings: what's wrong, how much it matters, and on which pages. */
export function findIssues(site: SiteFacts, pages: PageFacts[], shop: ShopFacts = { isShop: false, platform: null }): Issue[] {
  // A wait or robot-check page is not the page: it is left out, and said once.
  const ok = pages.filter((p) => p.status >= 200 && p.status < 300 && !p.botWall);
  const issues: Issue[] = [];
  const add = (id: string, area: Area, severity: Severity, title: string, detail: string, list: PageFacts[] | string[] = []) =>
    issues.push({ id, area, severity, title, detail, pages: list.map((p) => (typeof p === "string" ? p : p.url)).slice(0, 25) });
  const where = (f: (p: PageFacts) => boolean) => ok.filter(f);
  const home = ok[0];

  // Technical
  const walled = site.walled ?? pages.filter((p) => p.botWall).length;
  if (walled)
    add(
      "bot-wall",
      "tech",
      walled >= ok.length ? "high" : "medium",
      "Siden viser en ventside til automatiske besøg",
      `${walled} af ${walled + ok.length} sider viste en "Et øjeblik"- eller robottjek-side i stedet for indholdet, selv da vi læste langsomt. Den samme spærre kan ramme AI-crawlere og prissammenligning. Siderne er ikke med i resten af analysen.`,
    );
  if (!site.https) add("https", "tech", "high", "Siden kører ikke på https", "Browsere viser 'Ikke sikker', og Google rangerer sider uden https lavere.");
  if (site.httpRedirects === false) add("http-redirect", "tech", "medium", "http:// sender ikke videre til https://", "Den samme side findes på to adresser. Sæt en permanent omdirigering (301) fra http til https.");
  const broken = pages.filter((p) => p.status >= 400 || p.status === 0);
  if (broken.length) add("broken", "tech", "high", `${broken.length} side${broken.length === 1 ? "" : "r"} svarer med fejl`, "Links til sider, der ikke virker, koster både besøgende og placeringer.", broken);
  const slow = where((p) => p.ms > 2500);
  if (slow.length) add("slow", "tech", slow.length > ok.length / 2 ? "high" : "medium", "Langsomme sider", "Serveren er over 2,5 sekunder om at svare. Det mærkes især på mobil og trækker ned i Google.", slow);
  const heavy = where((p) => p.bytes > 1_500_000);
  if (heavy.length) add("heavy", "tech", "low", "Tunge sider", "HTML'en alene er over 1,5 MB. Det gør siden langsom på mobil.", heavy);
  const noViewport = where((p) => !p.viewport);
  if (noViewport.length) add("viewport", "tech", "high", "Ikke sat op til mobil", "Siden mangler en viewport-indstilling, så den vises som en lille computerside på telefonen.", noViewport);
  if (!site.sitemap.found) add("sitemap", "tech", "medium", "Intet sitemap", "Et sitemap.xml fortæller Google og AI-tjenester, hvilke sider der findes. Det mangler eller kan ikke læses.");
  if (!site.robots.found) add("robots", "tech", "low", "Ingen robots.txt", "Uden robots.txt kan søgemaskiner ikke se, hvor sitemappet ligger.");
  if (site.robots.blockedAll) add("robots-block", "tech", "high", "robots.txt lukker alle søgemaskiner ude", "Der står 'Disallow: /' for alle. Siden kan forsvinde fra Google.");
  const noindex = where((p) => p.robots.includes("noindex"));
  if (noindex.length) add("noindex", "tech", noindex.includes(home) ? "high" : "medium", "Sider skjult for Google (noindex)", "Siderne beder selv om ikke at blive vist i søgeresultater. Det er kun rigtigt for fx tak-sider.", noindex);
  const noCanonical = where((p) => !p.canonical);
  if (noCanonical.length > ok.length / 2) add("canonical", "tech", "low", "Mangler canonical", "En canonical-adresse fortæller Google, hvilken udgave af siden der er den rigtige.", noCanonical);
  const noLang = where((p) => !p.lang);
  if (noLang.length) add("lang", "tech", "low", "Sproget er ikke angivet", "<html lang> mangler, så skærmlæsere og søgemaskiner må gætte sproget.", noLang);

  // SEO
  const noTitle = where((p) => !p.title);
  if (noTitle.length) add("title-missing", "seo", "high", "Sider uden titel", "Titlen er det, Google viser som overskrift i søgeresultatet.", noTitle);
  const badTitle = where((p) => Boolean(p.title) && (p.title.length < 20 || p.title.length > 65));
  if (badTitle.length) add("title-length", "seo", "low", "Titler med forkert længde", "Hold titlen på cirka 30-60 tegn med det vigtigste først. Lange titler bliver skåret af i Google.", badTitle);
  const titles = new Map<string, PageFacts[]>();
  for (const p of ok) if (p.title) titles.set(p.title, [...(titles.get(p.title) ?? []), p]);
  const dupTitles = [...titles.values()].filter((l) => l.length > 1).flat();
  if (dupTitles.length) add("title-dup", "seo", "medium", "Flere sider med samme titel", "Google kan ikke se forskel på siderne, og de konkurrerer med hinanden.", dupTitles);
  const noDesc = where((p) => !p.description);
  if (noDesc.length) add("desc-missing", "seo", noDesc.length > ok.length / 2 ? "medium" : "low", "Sider uden beskrivelse", "Meta-beskrivelsen er teksten under titlen i Google. Uden den vælger Google selv et tilfældigt stykke tekst.", noDesc);
  const longDesc = where((p) => p.description.length > 170);
  if (longDesc.length) add("desc-length", "seo", "low", "For lange beskrivelser", "Hold beskrivelsen under cirka 160 tegn.", longDesc);
  const noH1 = where((p) => p.h1.length === 0);
  if (noH1.length) add("h1-missing", "seo", "medium", "Sider uden hovedoverskrift (h1)", "Hver side bør have én tydelig h1, der siger, hvad siden handler om.", noH1);
  const manyH1 = where((p) => p.h1.length > 1);
  if (manyH1.length) add("h1-many", "seo", "low", "Flere h1-overskrifter på samme side", "Brug én h1 og h2/h3 til resten.", manyH1);
  const noAlt = where((p) => p.images > 0 && p.imagesNoAlt / p.images > 0.3);
  if (noAlt.length) add("alt", "seo", "low", "Billeder uden alt-tekst", "Alt-teksten beskriver billedet for Google, AI og skærmlæsere.", noAlt);
  const noOg = where((p) => !p.og.title || !p.og.image);
  if (noOg.length > ok.length / 2) add("og", "seo", "low", "Mangler deling til sociale medier (Open Graph)", "Uden og:title og og:image ser et delt link kedeligt ud på Facebook, LinkedIn og i beskeder.", noOg);
  const orphans = where((p) => p.internalLinks < 3);
  if (orphans.length && orphans.length < ok.length) add("links", "seo", "low", "Få interne links", "Siderne linker næsten ikke videre. Interne links hjælper både besøgende og Google rundt.", orphans);

  // Content
  const thin = where((p) => p.words < 250 && !p.clientRendered);
  if (thin.length) add("thin", "content", thin.length > ok.length / 2 ? "medium" : "low", "Sider med meget lidt tekst", "Under 250 ord giver Google og AI lidt at forstå siden ud fra. Skriv om ydelser, priser, område og de spørgsmål kunderne stiller.", thin);
  if (!ok.some((p) => p.questions >= 3 || p.schema.includes("FAQPage"))) add("faq", "content", "medium", "Ingen spørgsmål og svar", "AI-assistenter svarer på spørgsmål. En side med de spørgsmål, kunderne faktisk stiller, og korte, klare svar, er det, de citerer.");

  // GEO - being found and quoted by AI answers
  const blockedBots = site.aiBots.filter((b) => !b.allowed);
  if (blockedBots.length) add("ai-blocked", "geo", blockedBots.some((b) => /SearchBot|ChatGPT-User|PerplexityBot/.test(b.bot)) ? "high" : "medium", "AI-tjenester er lukket ude", `robots.txt lukker ${blockedBots.map((b) => b.bot).join(", ")} ude. Så kan de ikke læse siden, og den bliver ikke nævnt i deres svar.`);
  const spa = where((p) => p.clientRendered);
  if (spa.length) add("client-rendered", "geo", "high", "Teksten bygges først i browseren", "AI-crawlere kører ikke JavaScript og ser næsten en tom side. Teksten skal ligge i HTML'en fra serveren.", spa);
  if (!site.llms.found) add("llms", "geo", "low", "Ingen llms.txt", "En kort tekstfil (/llms.txt), der fortæller AI-tjenester, hvad virksomheden er, og hvilke sider der er vigtigst.");
  const orgOn = ok.find((p) => p.org);
  if (!orgOn) add("schema-org", "geo", "high", "Virksomheden er ikke beskrevet som data", "Der mangler strukturerede data (Organization/LocalBusiness) med navn, adresse, telefon og profiler. Det er det, Google og AI bruger til at være sikre på, hvem I er.");
  else {
    const o = orgOn.org!;
    if (!o.phone || !o.address) add("schema-nap", "geo", "medium", "Virksomhedens data er ikke komplette", "De strukturerede data mangler telefon eller adresse. De skal stå præcis som på Google-profilen.", [orgOn]);
    if (o.sameAs === 0) add("schema-sameas", "geo", "low", "Ingen links til profiler i de strukturerede data", "sameAs med Facebook, LinkedIn, Google-profil og lignende hjælper AI med at koble virksomheden sammen på tværs af nettet.", [orgOn]);
  }
  if (home && home.description.length < 50 && !orgOn) add("about", "geo", "medium", "Forsiden siger ikke klart, hvem I er", "AI-svar bygger på en kort, faktuel beskrivelse: hvad I laver, for hvem og hvor. Den mangler i forsidens beskrivelse og data.", [home]);

  // Webshop - what a shopper (and Google Shopping) needs to find, trust and buy
  if (shop.isShop) {
    const productPages = where((p) => p.kind === "product");
    const listPages = where((p) => p.kind === "category" || p.kind === "product");
    const noData = productPages.filter((p) => p.products.count === 0 || !p.products.price);
    if (noData.length) add("shop-schema", "shop", "high", "Produkterne er ikke beskrevet som data", "Produktsiderne mangler strukturerede produktdata med pris og lagerstatus. Det er det, Google Shopping, gratis produktvisninger og AI-shoppingsvar bruger.", noData);
    else if (productPages.some((p) => !p.products.availability)) add("shop-stock", "shop", "low", "Lagerstatus mangler i produktdata", "Produktdata har pris, men ikke om varen er på lager. Google viser det direkte i søgeresultatet.", productPages.filter((p) => !p.products.availability));
    if (!ok.some((p) => p.signals.search)) add("shop-search", "shop", "high", "Ingen søgning i butikken", "Kunder, der ved, hvad de vil have, søger, og de køber oftere end dem, der klikker rundt. Uden søgefelt skal de finde vej gennem menuen, og mange giver op.");
    else if (home && !home.signals.search) add("shop-search", "shop", "medium", "Ingen søgning på forsiden", "Kunder, der ved, hvad de vil have, søger. Søgefeltet skal kunne ses i toppen af alle sider, også forsiden.", [home]);
    const catPages = where((p) => p.kind === "category");
    if (catPages.length && !catPages.some((p) => p.signals.filters)) add("shop-filters", "shop", "high", "Ingen filtre på kategorierne", "Kunden kan ikke vælge størrelse, farve, pris eller mærke og må bladre gennem alle varer. Filtre er det, der gør en stor kategori til noget, man kan købe fra.", catPages);
    if (catPages.length && !catPages.some((p) => p.signals.sorting)) add("shop-sorting", "shop", "low", "Ingen sortering på kategorierne", "Sortering efter pris, nyeste og mest populære hjælper kunden hurtigt hen til det rigtige.", catPages);
    const buyPages = [home, ...productPages, ...catPages].filter((p): p is PageFacts => Boolean(p));
    if (buyPages.length && !buyPages.some((p) => p.signals.freeShipping)) add("shop-free-shipping", "shop", "medium", "Fri fragt nævnes ikke", "Uventede fragtudgifter er den hyppigste grund til, at kunder forlader kurven. Fri fragt, eller fri fragt over et beløb, skal stå i toppen af siden og ved produktet.", buyPages);
    if (productPages.length && !productPages.some((p) => p.signals.deliveryTime)) add("shop-delivery-time", "shop", "medium", "Leveringstid står ikke ved produktet", "Kunden vil vide, hvornår varen kommer, før de køber, fx '1-2 hverdage' eller 'bestil inden kl. 15, sendt i dag'.", productPages);
    if (productPages.length && !productPages.some((p) => p.signals.stock)) add("shop-stock-shown", "shop", "low", "Lagerstatus vises ikke", "'På lager' eller 'få tilbage' ved produktet giver tryghed og lidt fart på beslutningen.", productPages);
    const sized = productPages.filter((p) => p.signals.sizes);
    if (sized.length && !sized.some((p) => p.signals.sizeGuide)) add("shop-size-guide", "shop", "medium", "Ingen størrelsesguide", "Kunder, der er i tvivl om størrelsen, køber ikke, eller køber to og sender den ene retur. En størrelsesguide ved produktet sparer både salg og returer.", sized);
    if (productPages.length && productPages.every((p) => !p.signals.addToCart)) add("shop-cart", "shop", "high", "Ingen tydelig køb-knap på produkterne", "Produktsiderne har ingen 'Læg i kurv' eller 'Køb nu', som kunden kan se uden at lede.", productPages);
    if (productPages.length && ok.some((p) => p.signals.reviews) && !productPages.some((p) => p.signals.productReviews)) add("shop-product-reviews", "shop", "low", "Ingen anmeldelser ved produkterne", "Butikken har anmeldelser, men de står ikke ved produktet, hvor kunden beslutter sig. Stjerner og et par citater ved varen løfter salget.", productPages);
    if (![home, ...productPages].some((p) => p?.signals.contact)) add("shop-contact", "shop", "low", "Svært at spørge om noget", "Ingen telefon eller chat at se på forsiden eller ved produkterne. Et hurtigt svar på et spørgsmål kan være forskellen på et køb og ingen.");
    const noCrumbs = listPages.filter((p) => !p.signals.breadcrumbs);
    if (noCrumbs.length && noCrumbs.length === listPages.length) add("shop-crumbs", "shop", "low", "Ingen brødkrummer", "En sti som Forside > Kategori > Produkt viser kunden, hvor de er, og gør det nemt at gå et niveau op. Google viser den også i søgeresultatet.", noCrumbs);
    if (!ok.some((p) => p.signals.reviews)) add("shop-reviews", "shop", "medium", "Ingen anmeldelser at se", "Anmeldelser (fx Trustpilot eller stjerner på produkterne) er en af de stærkeste grunde til at turde købe i en ukendt webshop.");
    const trustOn = [home, ...productPages].filter((p): p is PageFacts => Boolean(p));
    if (trustOn.length && !trustOn.some((p) => p.signals.shipping && p.signals.returns)) add("shop-trust", "shop", "medium", "Levering og retur står ikke tydeligt", "Fragtpris, leveringstid og returret er det, kunder tjekker lige før de køber. Det skal kunne ses på forsiden og ved produktet.", trustOn);
    if (trustOn.length && !trustOn.some((p) => p.signals.payment)) add("shop-payment", "shop", "low", "Betalingsmåder vises ikke", "MobilePay, Dankort og Klarna vist ved produktet og i bunden giver tryghed, før kunden når kassen.");
    if (home && home.navLinks > 80) add("shop-menu", "shop", "medium", "Menuen er meget stor", `Menuen har ${home.navLinks} links. Så mange valg gør det svært at finde vej, især på mobil. Saml dem i få hovedkategorier.`, [home]);
    const thinProducts = productPages.filter((p) => p.words < 150);
    if (thinProducts.length) add("shop-thin", "shop", "low", "Korte produkttekster", "Produktsider med under 150 ord giver Google og AI lidt at matche søgninger med. Skriv om brug, mål, materiale og hvem varen passer til.", thinProducts);
    if (!productPages.length) add("shop-no-products", "shop", "low", "Ingen produktsider blev fundet", "Analysen fandt ikke produktsider via menuen eller sitemappet. Det kan betyde, at produkterne er svære at nå for både kunder og søgemaskiner.");
  }

  return issues.sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]);
}

/** 0-100 per area: 100 minus the findings, weighted by how serious they are. `ai` = share of the AI searches that found the site; `conversion` = nextviewAI's judgement of how easy the shop is to buy in (ai.ts CONVERSION_POINTS). */
export function scoreOf(issues: Issue[], ai: { found: number; of: number } | null, isShop = false, conversion: number | null = null): Scores {
  const area = (a: Area) => Math.max(0, Math.min(100, 100 - issues.filter((i) => i.area === a).reduce((s, i) => s + SEVERITY_WEIGHT[i.severity], 0)));
  const seo = area("seo");
  const tech = area("tech");
  const content = area("content");
  const aiScore = ai && ai.of > 0 ? Math.round((ai.found / ai.of) * 100) : null;
  // GEO: the site's readiness, and - when it was measured - whether AI searches actually find it.
  const geo = aiScore == null ? area("geo") : Math.round(area("geo") * 0.6 + aiScore * 0.4);
  if (!isShop) return { seo, geo, tech, content, total: Math.round(seo * 0.3 + geo * 0.3 + tech * 0.25 + content * 0.15), ai: aiScore, shop: null };
  // The shop: the checks of the HTML, and - when nextviewAI judged the pictures - that judgement as half.
  const shop = conversion == null ? area("shop") : Math.round(area("shop") * 0.5 + conversion * 0.5);
  // A webshop lives by what it sells: whether a visitor can find, trust and buy weighs most.
  return { seo, geo, tech, content, shop, total: Math.round(seo * 0.2 + geo * 0.2 + tech * 0.15 + content * 0.1 + shop * 0.35), ai: aiScore };
}
