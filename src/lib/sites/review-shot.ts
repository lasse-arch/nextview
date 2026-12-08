import "server-only";
import type { HTTPRequest } from "puppeteer-core";
import { launchHeadlessChromium } from "@/lib/headless-chromium";
import { engineFile, renderer, siteMedia } from "@/lib/sites/renderer";

/*
 * The picture that goes with a customer's feedback (Kundens gennemsyn): the
 * block they pointed at, on the device they were looking at, taken on our
 * side in a real Chromium from the version they reviewed - so the team sees
 * exactly what the customer saw, whatever their own screen. Nothing leaves
 * the machine: the page and its files are answered from the renderer and
 * the site's own pictures, everything else is refused. Never throws.
 */

const HOST = "https://gennemsyn.nextview.local";
const SIZES = { mobil: { width: 390, height: 844, isMobile: true }, computer: { width: 1280, height: 800, isMobile: false } } as const;

export async function shootSpot(slug: string, content: unknown, page: string, block: number | null, device: keyof typeof SIZES): Promise<Buffer | null> {
  let browser;
  try {
    const r = await renderer();
    const checked = r.check(content);
    if (!checked.ok) return null;
    const res = await r.render(page ? `/${page}` : "/", { site: checked.site, indexable: false, endpoint: `${HOST}/formular`, kode: slug });
    if (res.status !== 200) return null;
    const html = await res.text();
    browser = await launchHeadlessChromium();
    const tab = await browser.newPage();
    const d = SIZES[device];
    await tab.setViewport({ width: d.width, height: d.height, isMobile: d.isMobile, hasTouch: d.isMobile, deviceScaleFactor: 1 });
    await tab.setRequestInterception(true);
    tab.on("request", (req: HTTPRequest) => {
      if (req.isInterceptResolutionHandled()) return;
      void (async () => {
        const u = new URL(req.url());
        if (u.origin !== HOST) return req.abort();
        const p = decodeURIComponent(u.pathname);
        if (req.isNavigationRequest()) return req.respond({ status: 200, contentType: "text/html; charset=utf-8", body: html });
        const f = p.startsWith("/site/") ? await siteMedia(slug, p.slice(6)) : /^\/(_astro|fonts|skins)\//.test(p) ? await engineFile(p.slice(1)) : null;
        return f ? req.respond({ status: 200, contentType: f.type, body: f.body }) : req.respond({ status: 404, body: "" });
      })().catch(() => req.abort().catch(() => {}));
    });
    await tab.goto(`${HOST}/${page}`, { waitUntil: "networkidle0", timeout: 20_000 }).catch(() => null);
    // The block's box ([data-b] is display:contents - its children make the box), lazy pictures loaded first.
    const box = (await tab
      .evaluate(`(async () => {
        document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; });
        const b = ${block == null ? "null" : Number(block)};
        const els = b == null ? [document.querySelector("header") || document.body] : [...(document.querySelector('[data-b="' + b + '"]')?.children || [])];
        if (!els.length) return null;
        els[0].scrollIntoView({ block: "start" });
        await Promise.race([Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))), new Promise((r) => setTimeout(r, 3000))]);
        const rs = els.map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0);
        if (!rs.length) return null;
        const top = Math.min(...rs.map((r) => r.top)) + window.scrollY, bottom = Math.max(...rs.map((r) => r.bottom)) + window.scrollY;
        return { y: top, h: bottom - top };
      })()`)
      .catch(() => null)) as { y: number; h: number } | null;
    if (!box) return null;
    const jpeg = await tab.screenshot({ type: "jpeg", quality: 70, clip: { x: 0, y: Math.max(0, box.y), width: d.width, height: Math.max(80, Math.min(box.h, d.height * 1.25)) }, captureBeyondViewport: true });
    return Buffer.from(jpeg);
  } catch (err) {
    console.error("[review-shot]", err instanceof Error ? err.message : err);
    return null;
  } finally {
    await browser?.close().catch(() => {});
  }
}
