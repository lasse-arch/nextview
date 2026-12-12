import { test } from "node:test";
import assert from "node:assert/strict";
import { linksTo, parseBacklinks } from "./backlinks";

test("only addresses it found are kept as links; others become a search", () => {
  const text = 'Her er det:\n```json\n{"tips":["Skriv til kommunen"],"links":[' +
    '{"name":"Visit Aalborg","url":"https://visitaalborg.dk/oplevelser/","kind":"Lokalt","effort":1,"why":"Lokalt","how":"Skriv"},' +
    '{"name":"Opdigtet","url":"https://findes-ikke.dk/side","kind":"Katalog","effort":2,"why":"x","how":"y","ask":"Hej"},' +
    '{"name":"Uden hvorfor","url":"","kind":"Presse","effort":9,"how":"y"}]}\n```';
  const r = parseBacklinks(text, new Set(["https://visitaalborg.dk/oplevelser"]))!;
  assert.deepEqual(r.tips, ["Skriv til kommunen"]);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].url, "https://visitaalborg.dk/oplevelser/");
  assert.equal(r.items[1].url, undefined);
  assert.equal(r.items[1].search, "Opdigtet");
  assert.equal(r.items[1].ask, "Hej");
});

test("bad JSON gives null", () => {
  assert.equal(parseBacklinks("ingen json her", new Set()), null);
});

test("a link to the domain is found, also from www and a subpage, but not a look-alike", () => {
  assert.ok(linksTo('<a href="https://www.mikmik.dk/menu">Mik Mik</a>', "mikmik.dk"));
  assert.ok(linksTo("<a href='//mikmik.dk'>x</a>", "www.mikmik.dk"));
  assert.ok(!linksTo('<a href="https://mikmik.dk.evil.com/">x</a>', "mikmik.dk"));
  assert.ok(!linksTo('<a href="https://notmikmik.dk/">x</a>', "mikmik.dk"));
  assert.ok(!linksTo("mikmik.dk står bare i teksten", "mikmik.dk"));
});
