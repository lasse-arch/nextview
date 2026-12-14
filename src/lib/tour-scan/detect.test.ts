import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzePage, classify, domainOf } from "./detect";

const page = (body: string) => `<html><head><script>var x=1;</script></head><body>${body}</body></html>`;

test("an embedded Matterport tour is a 360° tour from someone else", () => {
  const s = analyzePage(page(`<h2>Virtuel rundvisning</h2><iframe src="https://my.matterport.com/show/?m=abc"></iframe>`), "https://skole.dk/");
  assert.equal(s.tours[0].provider, "Matterport");
  assert.deepEqual(classify([{ url: "https://skole.dk/", signs: s }]), { status: "tour", platform: "Matterport", tourUrl: "https://my.matterport.com/show/?m=abc" });
});

test("our own tour wins over others", () => {
  const s = analyzePage(page(`<iframe src="https://kuula.co/share/x"></iframe><a href="https://tour.nextview360.dk/hojskolen">Tour</a>`), "https://hojskolen.dk/");
  assert.equal(classify([{ url: "https://hojskolen.dk/", signs: s }]).status, "nextview360");
});

test("a button named 'Virtuel rundvisning' leading to YouTube is a video tour", () => {
  const s = analyzePage(page(`<a class="btn" href="https://www.youtube.com/watch?v=1">Virtuel rundvisning</a>`), "https://x.dk/");
  const c = classify([{ url: "https://x.dk/", signs: s }]);
  assert.equal(c.status, "video");
  assert.equal(c.platform, "YouTube");
});

test("talk of online tours without any tour is live/online", () => {
  const s = analyzePage(page(`<p>Book en online rundvisning med en lærer</p>`), "https://x.dk/");
  assert.equal(classify([{ url: "https://x.dk/", signs: s }]).status, "live");
});

test("nothing found is none, and script text doesn't count", () => {
  const s = analyzePage(`<script>"virtuel rundvisning"</script><p>Velkommen</p>`, "https://x.dk/");
  assert.equal(s.phrases.length, 0);
  assert.equal(classify([{ url: "https://x.dk/", signs: s }]).status, "none");
});

test("links to read next: the tour pages first, same site only", () => {
  const s = analyzePage(page(`<a href="/om-skolen">Om skolen</a><a href="/virtuel-rundvisning">Se os</a><a href="https://andet.dk/rundvisning">Ude</a>`), "https://skole.dk/");
  assert.deepEqual(s.next, ["https://skole.dk/virtuel-rundvisning", "https://skole.dk/om-skolen"]);
});

test("domains", () => {
  assert.equal(domainOf("www.Hojskole.dk/om"), "hojskole.dk");
  assert.equal(domainOf("https://sub.skole.dk"), "sub.skole.dk");
  assert.equal(domainOf("ikke en side"), null);
});
