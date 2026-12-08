import { test } from "node:test";
import assert from "node:assert/strict";
import { langOfPath, localize, slugIn, translatableTexts, word } from "./i18n.ts";

const site = {
  language: "da" as const,
  languages: ["en" as const],
  domain: "x.dk",
  business: { name: "Firma", phone: "12345678", about: "Vi laver ting." },
  translations: { en: { texts: { "Vi laver ting.": "We make things.", Priser: "Prices", "Se priser": "See prices" }, slugs: { priser: "prices" } } },
  pages: [
    { slug: "", title: "Forside", nav: { label: "Forside", order: 0 }, blocks: [{ type: "cta", title: "Hej", actions: [{ label: "Se priser", href: "/priser#top" }, { label: "PDF", href: "/site/a.pdf" }] }] },
    { slug: "priser", title: "Priser", nav: { label: "Priser", order: 1 }, blocks: [{ type: "text", body: "Tekst", tone: "plain" }] },
    { slug: "privatlivspolitik", title: "Privatlivspolitik", blocks: [{ type: "privacy", title: "Privatlivspolitik" }] },
  ],
};

test("pages get their address in each language, the privacy policy stays", () => {
  assert.equal(slugIn(site, "en", site.pages[0]), "en");
  assert.equal(slugIn(site, "en", site.pages[1]), "en/prices");
  assert.equal(slugIn(site, "en", site.pages[2]), "privatlivspolitik");
  assert.equal(slugIn(site, "da", site.pages[1]), "priser");
  assert.equal(langOfPath(site, "/en/prices"), "en");
  assert.equal(langOfPath(site, "/de/x"), "da");
  assert.equal(langOfPath(site, "/enkelt"), "da");
});

test("localize translates texts and links, never addresses, names or settings", () => {
  const en = localize(site, "en");
  assert.equal(en.language, "en");
  assert.equal(en.business.about, "We make things.");
  assert.equal(en.business.name, "Firma");
  const cta = en.pages[0].blocks[0] as { actions: { label: string; href: string }[]; type: string };
  assert.equal(cta.type, "cta");
  assert.deepEqual(cta.actions[0], { label: "See prices", href: "/en/prices#top" });
  assert.equal(cta.actions[1].href, "/site/a.pdf");
  assert.equal(en.pages[1].slug, "en/prices");
  assert.equal(en.pages[1].nav?.label, "Prices");
  assert.equal((en.pages[1].blocks[0] as { tone: string }).tone, "plain");
  assert.equal(en.pages[2].slug, "privatlivspolitik");
  // A language that isn't switched on is the site itself.
  assert.equal(localize(site, "de"), site);
});

test("what a translation must cover: texts, not addresses or the privacy page", () => {
  const t = translatableTexts(site);
  assert.ok(t.includes("Vi laver ting.") && t.includes("Se priser") && t.includes("Priser"));
  assert.ok(!t.includes("Firma") && !t.includes("/priser#top") && !t.includes("plain") && !t.includes("12345678"));
  assert.ok(!t.includes("Privatlivspolitik") || site.pages[0].title !== "Privatlivspolitik");
});

test("the engine's own words: the site's own, then built in, then Danish", () => {
  assert.equal(word(site, "en", "Ring"), "Call");
  assert.equal(word({ translations: { en: { texts: { Ring: "Phone us" } } } }, "en", "Ring"), "Phone us");
  assert.equal(word(site, "fi", "Ring"), "Ring");
  assert.equal(word(site, "de", "Dag {n}", { n: 2 }), "Tag 2");
});
