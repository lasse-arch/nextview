import "server-only";
import type { HTTPRequest, Page } from "puppeteer-core";
import { prisma } from "@/lib/db";
import type { PagesFile } from "@/lib/cloudflare-pages";
import { launchHeadlessChromium } from "@/lib/headless-chromium";

/*
 * Mobiltjekket: every page of a version as a visitor meets it, before it goes
 * out (lib/sites/publish.ts) - in a real Chromium, served from the files that
 * are about to be published, so what is checked is exactly what goes out.
 * Nothing leaves the machine: requests for the page's own files are answered
 * from memory, everything else (the form and counter endpoints, embeds) is
 * refused.
 *
 *  - Telefon (390 px): every page. Lille telefon (360 px) and computer
 *    (1280 px): the front page and the menu's pages.
 *  - Red, stops the publication: the page is wider than the screen, a script
 *    fails or is blocked by the page's own security policy, a picture of the
 *    site's own doesn't load, body text under 15 px.
 *  - Yellow, told but not stopping: buttons under 44 px high (hard to hit
 *    with a thumb).
 *
 * A picture of the top of each page with a finding (and of the front page)
 * is kept with the check, for the team to see in Arpo.
 */

const HOST = "https://tjek.nextview.local";
const MAX_PAGES = 40;
const MAX_SHOTS = 12;

const DEVICES = {
  telefon: { width: 390, height: 844, isMobile: true, hasTouch: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" },
  "lille telefon": { width: 360, height: 740, isMobile: true, hasTouch: true, ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36" },
  computer: { width: 1280, height: 800, isMobile: false, hasTouch: false, ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36" },
} as const;
export type CheckDevice = keyof typeof DEVICES;

export type CheckFinding = { level: "roed" | "gul"; text: string };
export type CheckPage = { path: string; device: CheckDevice; findings: CheckFinding[]; shotId?: string };
export type MobileCheckResult = { pages: CheckPage[]; red: number; yellow: number; ms: number; error?: string };
export type MobileCheckStatus = "groen" | "gul" | "roed" | "fejl";

/** The pages in the files: every HTML file but the not-found page, the front page first. */
function pagesOf(files: PagesFile[]): string[] {
  return files
    .filter((f) => f.path.endsWith(".html") && f.path !== "/404.html")
    .map((f) => (f.path === "/index.html" ? "/" : f.path.replace(/\.html$/, "")))
    .sort((a, b) => (a === "/" ? -1 : b === "/" ? 1 : a.split("/").length - b.split("/").length || a.localeCompare(b)));
}

/** The front page and the pages one step down (the menu's), at most five. */
const mainPages = (pages: string[]) => pages.filter((p) => p === "/" || p.split("/").length === 2).slice(0, 6);

async function open(page: Page, files: Map<string, PagesFile>, d: (typeof DEVICES)[CheckDevice]) {
  await page.setUserAgent({ userAgent: d.ua });
  await page.setViewport({ width: d.width, height: d.height, isMobile: d.isMobile, hasTouch: d.hasTouch, deviceScaleFactor: 1 });
  await page.setRequestInterception(true);
  page.on("request", (req: HTTPRequest) => {
    if (req.isInterceptResolutionHandled()) return;
    let u: URL;
    try {
      u = new URL(req.url());
    } catch {
      return void req.abort().catch(() => {});
    }
    if (u.origin !== HOST) return void req.abort().catch(() => {});
    const p = decodeURIComponent(u.pathname);
    const f = files.get(p) ?? files.get(p === "/" ? "/index.html" : `${p.replace(/\/+$/, "")}.html`) ?? files.get(`${p.replace(/\/+$/, "")}/index.html`);
    if (!f) return void req.respond({ status: 404, contentType: "text/plain", body: "" }).catch(() => {});
    void req.respond({ status: 200, contentType: f.type, body: f.body }).catch(() => {});
  });
}

type Measured = { wide: boolean; offenders: string[]; small: string[]; body: number; broken: string[] };

/** Through the page first (pictures load as they come into view), then every picture loaded or 4 s. */
const SCROLL = `(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
  window.scrollTo(0, 0);
  document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; });
  await Promise.race([Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))), new Promise((r) => setTimeout(r, 4000))]);
})()`;

/** What the check measures in the page, at screen width W. */
const measure = (W: number) => `(() => {
  const W = ${Math.round(W)}, host = ${JSON.stringify(HOST)};
  const wide = document.documentElement.scrollWidth > W + 1;
  const name = (e) => (e.getAttribute("class") || e.tagName.toLowerCase()).split(/\\s+/).slice(0, 2).join(".");
  const offenders = wide ? [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > W + 1).slice(0, 3).map(name) : [];
  const small = [...document.querySelectorAll("main a.btn, main button, .callbar a, .topbar button")]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44)
    .map((e) => (e.textContent || "").trim().slice(0, 30))
    .slice(0, 5);
  const body = parseFloat(getComputedStyle(document.body).fontSize);
  const broken = [...document.images].filter((i) => i.src.startsWith(host) && i.complete && i.naturalWidth === 0).map((i) => new URL(i.src).pathname).slice(0, 3);
  return { wide, offenders, small, body, broken };
})()`;

/** Runs the check on the files about to be published. Never throws: a check that couldn't run says so in `error`. */
export async function runMobileCheck(files: PagesFile[], budgetMs = 150_000): Promise<{ result: MobileCheckResult; shots: { index: number; jpeg: Buffer }[] }> {
  const started = Date.now();
  const byPath = new Map(files.map((f) => [f.path, f]));
  const all = pagesOf(files).slice(0, MAX_PAGES);
  const plan: { path: string; device: CheckDevice }[] = [
    ...all.map((path) => ({ path, device: "telefon" as const })),
    ...mainPages(all).slice(0, 3).map((path) => ({ path, device: "lille telefon" as const })),
    ...mainPages(all).map((path) => ({ path, device: "computer" as const })),
  ];
  const pages: CheckPage[] = [];
  const shots: { index: number; jpeg: Buffer }[] = [];
  let browser;
  try {
    browser = await launchHeadlessChromium();
  } catch (err) {
    console.error("[mobile-check]", err instanceof Error ? err.message : err);
    return { result: { pages: [], red: 0, yellow: 0, ms: Date.now() - started, error: "Browseren til mobiltjekket kunne ikke starte." }, shots: [] };
  }
  try {
    for (const item of plan) {
      if (Date.now() - started > budgetMs) break;
      const d = DEVICES[item.device];
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e instanceof Error ? e.message : String(e)));
      // A request we refused on purpose shows as a failed load - only scripts and the security policy count.
      page.on("console", (m) => m.type() === "error" && /Content Security Policy|Refused to|Uncaught/i.test(m.text()) && errors.push(m.text()));
      try {
        await open(page, byPath, d);
        await page.goto(HOST + item.path, { waitUntil: "networkidle0", timeout: 20_000 }).catch(() => null);
        // Pictures load as they come into view: through the page first.
        // Sent as text: a bundler may wrap functions in helpers that don't exist in the page.
        await page.evaluate(SCROLL).catch(() => {});
        const m = (await page.evaluate(measure(d.width)).catch(() => null)) as Measured | null;
        const findings: CheckFinding[] = [];
        if (!m) findings.push({ level: "roed", text: "Siden kunne ikke åbnes" });
        else {
          if (m.wide) findings.push({ level: "roed", text: `Bredere end skærmen${m.offenders.length ? ` (${m.offenders.join(", ")})` : ""}` });
          if (m.broken.length) findings.push({ level: "roed", text: `Billeder vises ikke: ${m.broken.join(", ")}` });
          if (m.body < 15) findings.push({ level: "roed", text: `Brødteksten er ${m.body} px (mindst 15)` });
          if (m.small.length && d.isMobile) findings.push({ level: "gul", text: `Små knapper at ramme: ${m.small.join(", ")}` });
        }
        if (errors.length) findings.push({ level: "roed", text: `Fejl i siden: ${[...new Set(errors)].join(" | ").slice(0, 240)}` });
        pages.push({ path: item.path, device: item.device, findings });
        if ((findings.length || (item.path === "/" && item.device === "telefon")) && shots.length < MAX_SHOTS) {
          const jpeg = await page.screenshot({ type: "jpeg", quality: 60 }).catch(() => null);
          if (jpeg) shots.push({ index: pages.length - 1, jpeg: Buffer.from(jpeg) });
        }
      } finally {
        await page.close().catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  const count = (level: CheckFinding["level"]) => pages.reduce((n, p) => n + p.findings.filter((f) => f.level === level).length, 0);
  const left = plan.length - pages.length;
  return { result: { pages, red: count("roed"), yellow: count("gul"), ms: Date.now() - started, ...(left > 0 && { error: `${left} sider nåede ikke at blive tjekket.` }) }, shots };
}

export const statusOf = (r: MobileCheckResult): MobileCheckStatus => (r.red ? "roed" : r.error && !r.pages.length ? "fejl" : r.yellow ? "gul" : "groen");

/** Checks and keeps the result with its pictures (the site's last 10 checks are kept). */
export async function checkAndStore(siteId: string, version: number | null, files: PagesFile[], byName: string | null) {
  const { result, shots } = await runMobileCheck(files);
  const status = statusOf(result);
  const row = await prisma.siteMobileCheck.create({ data: { siteId, version, status, result: result as object, byName } });
  for (const s of shots) {
    const shot = await prisma.siteMobileShot.create({ data: { checkId: row.id, jpeg: new Uint8Array(s.jpeg) }, select: { id: true } });
    result.pages[s.index].shotId = shot.id;
  }
  if (shots.length) await prisma.siteMobileCheck.update({ where: { id: row.id }, data: { result: result as object } });
  const old = await prisma.siteMobileCheck.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, skip: 10, select: { id: true } });
  if (old.length) await prisma.siteMobileCheck.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return { id: row.id, status, result };
}

/** The red findings in a line, for the message that stops a publication. */
export function redSummary(r: MobileCheckResult): string {
  const red = r.pages.flatMap((p) => p.findings.filter((f) => f.level === "roed").map((f) => `${p.path === "/" ? "Forsiden" : p.path} på ${p.device}: ${f.text}`));
  return red.slice(0, 4).join("; ") + (red.length > 4 ? ` og ${red.length - 4} mere` : "");
}
