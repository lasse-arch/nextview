import { test } from "node:test";
import assert from "node:assert/strict";
import { nameSlug, slugify } from "./slug";

test("the legal form is left out of an address made from a name", () => {
  assert.equal(nameSlug("Buddha ApS"), "buddha");
  assert.equal(nameSlug("Hals Camping A/S"), "hals-camping");
  assert.equal(nameSlug("Tømrer Ålborg I/S"), "toemrer-aalborg");
  assert.equal(nameSlug("Brugsen A.m.b.a."), "brugsen");
  assert.equal(nameSlug("Nordisk Byg ApS - Afdeling Vest"), "nordisk-byg-afdeling-vest");
  assert.equal(nameSlug("Café Ørsted"), "cafe-oersted");
});

test("words that only contain the letters stay", () => {
  assert.equal(nameSlug("Apsis Skole"), "apsis-skole");
  assert.equal(nameSlug("Kaps Kontor"), "kaps-kontor");
  assert.equal(nameSlug("ApS"), "aps"); // nothing else: kept rather than empty
});

test("typed by hand: kept as typed", () => {
  assert.equal(slugify("buddha-aps"), "buddha-aps");
});
