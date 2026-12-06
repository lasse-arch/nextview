import { test } from "node:test";
import assert from "node:assert/strict";
import { findIssues, readPage, readRobots, scoreOf, type SiteFacts } from "./checks";

const html = `<!doctype html><html lang="da"><head><title>Advokat i Aarhus | Firma</title><meta name="description" content="Vi hjælper med arv og testamente i hele Østjylland."><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://firma.dk/">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"LegalService","name":"Firma","telephone":"+45 12345678","address":{"@type":"PostalAddress"},"sameAs":["https://www.linkedin.com/company/firma"]},{"@type":"FAQPage"}]}</script></head>
<body><h1>Advokat &amp; rådgiver</h1><h2>Hvad koster et testamente?</h2><img src="a.jpg"><img src="b.jpg" alt="Kontor"><a href="/om">Om</a><a href="https://firma.dk/kontakt">Kontakt</a><a href="https://andet.dk">x</a><script>var x = "ord ord ord"</script><p>Tekst her</p></body></html>`;

test("readPage reads the head, schema and body", () => {
  const p = readPage("https://www.firma.dk/", html, { status: 200, ms: 300, bytes: html.length });
  assert.equal(p.title, "Advokat i Aarhus | Firma");
  assert.equal(p.lang, "da");
  assert.deepEqual(p.h1, ["Advokat & rådgiver"]);
  assert.equal(p.questions, 1);
  assert.ok(p.schema.includes("LegalService") && p.schema.includes("FAQPage"));
  assert.deepEqual(p.org, { name: "Firma", phone: true, address: true, sameAs: 1 });
  assert.equal(p.imagesNoAlt, 1);
  assert.equal(p.internalLinks, 2);
  assert.ok(p.words < 20, "script text isn't counted");
});

test("readRobots: own group wins over *, Allow: / undoes the block", () => {
  const r = readRobots(`User-agent: *\nDisallow: /admin\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\nAllow: /\nSitemap: https://firma.dk/sitemap.xml`);
  const by = Object.fromEntries(r.aiBots.map((b) => [b.bot, b.allowed]));
  assert.equal(by.GPTBot, false);
  assert.equal(by.CCBot, false);
  assert.equal(by.ClaudeBot, true);
  assert.equal(by.PerplexityBot, true);
  assert.equal(r.blockedAll, false);
  assert.deepEqual(r.sitemaps, ["https://firma.dk/sitemap.xml"]);
  assert.equal(readRobots("User-agent: *\nDisallow: /").aiBots.every((b) => !b.allowed), true);
  assert.equal(readRobots(null).aiBots.every((b) => b.allowed), true);
});

test("findIssues and scores", () => {
  const p = readPage("https://firma.dk/", html, { status: 200, ms: 300, bytes: 1000 });
  const site: SiteFacts = { host: "firma.dk", https: true, httpRedirects: true, robots: { found: true, sitemaps: [], blockedAll: false }, aiBots: readRobots("User-agent: OAI-SearchBot\nDisallow: /").aiBots, sitemap: { found: false, urls: 0 }, llms: { found: false, bytes: 0 } };
  const issues = findIssues(site, [p]);
  const ids = issues.map((i) => i.id);
  assert.ok(ids.includes("ai-blocked") && ids.includes("sitemap") && ids.includes("thin") && ids.includes("llms"));
  assert.equal(issues.find((i) => i.id === "ai-blocked")!.severity, "high");
  assert.ok(!ids.includes("schema-org") && !ids.includes("faq"));
  const s = scoreOf(issues, { found: 1, of: 5 });
  assert.equal(s.ai, 20);
  assert.ok(s.geo < 100 && s.total > 0 && s.total <= 100);
});

test("webshop: platform, product pages and shop findings", async () => {
  const { platformOf, shopOf } = await import("./checks");
  assert.equal(platformOf('<link href="//cdn.shopify.com/s/files/x.css">'), "Shopify");
  assert.equal(platformOf('<body class="woocommerce-page">'), "WooCommerce");
  assert.equal(platformOf("<p>hej</p>"), null);
  const product = readPage(
    "https://shop.dk/products/sko",
    `<html lang="da"><head><title>Sko</title><meta name="viewport" content="x"><script type="application/ld+json">{"@type":"Product","name":"Sko","offers":{"@type":"Offer","price":"499","availability":"https://schema.org/InStock"}}</script></head><body><h1>Sko</h1><button>Læg i kurv</button></body></html>`,
    { status: 200, ms: 100, bytes: 500 },
  );
  assert.equal(product.kind, "product");
  assert.deepEqual(product.products, { count: 1, price: true, availability: true });
  assert.equal(product.signals.addToCart, true);
  const home = readPage("https://shop.dk/", `<html><head><title>Shop</title></head><body><header><nav><a href="/collections/sko">Sko</a></nav></header><p>Velkommen</p></body></html>`, { status: 200, ms: 100, bytes: 300 });
  assert.equal(home.signals.search, false);
  assert.equal(home.navLinks, 1);
  const shop = shopOf("Shopify", [home, product]);
  assert.equal(shop.isShop, true);
  const site: SiteFacts = { host: "shop.dk", https: true, httpRedirects: true, robots: { found: true, sitemaps: [], blockedAll: false }, aiBots: readRobots(null).aiBots, sitemap: { found: true, urls: 2 }, llms: { found: true, bytes: 100 } };
  const ids = findIssues(site, [home, product], shop).map((i) => i.id);
  assert.ok(ids.includes("shop-search") && ids.includes("shop-reviews") && ids.includes("shop-trust"));
  assert.ok(!ids.includes("shop-schema"));
  assert.notEqual(scoreOf(findIssues(site, [home, product], shop), null, true).shop, null);
});
