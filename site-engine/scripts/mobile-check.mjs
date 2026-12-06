/*
 * Checks the built site (dist/) the way a visitor on a phone meets it: every
 * page in the sitemap at 390 px and at 1280 px - nothing wider than the
 * screen, buttons big enough to hit (44 px), body text at least 15 px, no
 * errors in the console (a blocked script from the CSP shows here). With
 * SHOTS=<folder> a full-page picture of each is saved. Uses the Playwright
 * that's installed on the machine (not a dependency of the engine).
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = path.join(root, p);
  if (!f.startsWith(root)) return res.writeHead(403).end();
  if (existsSync(path.join(f, "index.html"))) f = path.join(f, "index.html");
  try {
    const body = await readFile(f);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const sitemap = await readFile(path.join(root, "sitemap.xml"), "utf8");
const paths = [...sitemap.matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

const browser = await chromium.launch();
let problems = 0;
for (const [device, viewport] of [["mobil", { width: 390, height: 844 }], ["computer", { width: 1280, height: 800 }]]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: device === "mobil", hasTouch: device === "mobil" });
  for (const p of paths) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + p, { waitUntil: "networkidle" });
    const r = await page.evaluate((W) => {
      // Against the size asked for: on a phone an over-wide page widens the window itself.
      const wide = document.documentElement.scrollWidth > W + 1 || window.innerWidth > W + 1;
      const small = [...document.querySelectorAll("main a.btn, main button, .callbar a, .topbar button")]
        .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44)
        .map((e) => (e.textContent || "").trim().slice(0, 30));
      const body = parseFloat(getComputedStyle(document.body).fontSize);
      const offenders = wide ? [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > W + 1).slice(0, 3).map((e) => e.className || e.tagName) : [];
      return { wide, small, body, offenders };
    }, viewport.width);
    const bad = [r.wide && `bredere end skærmen (${r.offenders.join(", ")})`, r.small.length && `små knapper: ${r.small.join(" | ")}`, r.body < 15 && `brødtekst ${r.body}px`, errors.length && `konsol: ${errors.join(" | ").slice(0, 300)}`].filter(Boolean);
    console.log(`${bad.length ? "✗" : "✓"} ${device.padEnd(8)} ${p}${bad.length ? `  ${bad.join("; ")}` : ""}`);
    problems += bad.length;
    if (shots) {
      // Lazy pictures load as they come into view - scroll through first.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) (window.scrollTo({ top: y, behavior: "instant" }), await new Promise((r) => setTimeout(r, 60)));
        window.scrollTo({ top: 0, behavior: "instant" });
        document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager'));
        await Promise.race([Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r))))), new Promise((r) => setTimeout(r, 5000))]);
      });
    }
    if (shots) await page.screenshot({ path: path.join(shots, `${device}${p === "/" ? "-forside" : p.replace(/\//g, "-")}-top.png`) });
    if (shots) await page.screenshot({ path: path.join(shots, `${device}${p === "/" ? "-forside" : p.replace(/\//g, "-")}.png`), fullPage: true });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
server.close();
if (problems) {
  console.error(`\n${problems} problem(er)`);
  process.exit(1);
}
