import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBlock, colorOf, digestDesign } from "./design-import";

const HTML = `<!doctype html><html><head><link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&family=Inter" rel="stylesheet">
<style>:root{--color-accent:#c2410c;--radius-card:14px} body{font-family:"Inter",sans-serif;background:#faf7f2;color:#1c1917} h1{font-family:'Fraunces',serif} .btn{background:#c2410c;border-radius:999px} .x{color:rgb(194, 65, 12)}</style>
<script>alert("ignore me")</script></head><body>
<nav><a href="/">Hjem</a></nav>
<section class="hero"><h1>Brød bagt om natten</h1><p>Surdej &amp; tid.</p><a class="btn" href="https://evil.example">Bestil</a><img src="x.jpg" alt="Bager ved ovnen"></section>
<section class="faq"><h2>Spørgsmål</h2><ul><li>Har I glutenfri?</li></ul></section></body></html>`;

test("colorOf", () => {
  assert.equal(colorOf("#abc"), "#aabbcc");
  assert.equal(colorOf("#C2410C80"), "#c2410c");
  assert.equal(colorOf("rgb(194, 65, 12)"), "#c2410c");
  assert.equal(colorOf("red"), null);
});

test("digestDesign reads an HTML design", () => {
  const d = digestDesign(HTML);
  assert.equal(d.kind, "html");
  assert.equal(d.colors[0], "#c2410c");
  assert.ok(d.vars.some(([k]) => k === "--color-accent"));
  assert.ok(d.fonts.includes("Fraunces") && d.fonts.includes("Inter"));
  assert.ok(d.radii.includes("999px"));
  assert.match(d.outline, /# Brød bagt om natten/);
  assert.match(d.outline, /Surdej & tid\./);
  assert.match(d.outline, /\(billede: Bager ved ovnen\)/);
  assert.match(d.outline, /- Har I glutenfri\?/);
  assert.doesNotMatch(d.outline, /alert/);
});

test("digestDesign reads React code", () => {
  const d = digestDesign(`import React from "react";\nexport default function App(){ return <div className="bg-[#123456] rounded-2xl" style={{fontFamily:"Manrope"}}><h1>Hej</h1></div> }`);
  assert.equal(d.kind, "code");
  assert.deepEqual(d.colors, ["#123456"]);
  assert.ok(d.fonts.includes("Manrope"));
  assert.doesNotMatch(d.outline, /^import/m);
});

test("cleanBlock keeps the template's shape and drops what isn't safe", () => {
  const b = cleanBlock("hero", {
    type: "hero",
    variant: "split",
    title: "Brød bagt om natten",
    lead: 42,
    actions: [{ label: "Bestil", href: "https://evil.example" }, { label: "Ring", href: "tel:+45 12 34 56 78" }, { label: "x", href: "javascript:alert(1)" }],
    image: { src: "https://stock.example/a.jpg", alt: "Bager ved ovnen" },
    tone: "dark",
    onclick: "alert(1)",
    html: "<script>",
  })!;
  assert.equal(b.type, "hero");
  assert.equal(b.title, "Brød bagt om natten");
  assert.equal(b.lead, "");
  assert.deepEqual(b.actions, [{ label: "Bestil", href: "" }, { label: "Ring", href: "tel:+45 12 34 56 78" }, { label: "x", href: "" }]);
  assert.deepEqual(b.image, { src: "", alt: "Bager ved ovnen" });
  assert.equal(b.tone, "dark");
  assert.equal("onclick" in b, false);
  assert.equal("html" in b, false);
  assert.equal(cleanBlock("hero", { variant: "<x>" })!.variant, "split");
  assert.equal(cleanBlock("reviews", {}), null);
  assert.equal(cleanBlock("nope", {}), null);
});
