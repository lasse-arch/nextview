import "server-only";
import type { HTTPRequest, Page } from "puppeteer-core";
import { launchHeadlessChromium } from "@/lib/headless-chromium";
import { publicWebUrl } from "@/lib/public-host";
import { isBotWall, type PageFacts } from "@/lib/seo-audit/checks";

/*
 * Pictures of the site as a visitor sees it - the front page, a category and
 * a product, on a phone and on a computer - for nextviewAI to judge the
 * navigation and the way to buy (ai.ts). The page runs its own JavaScript (it
 * must, to look right), so every request it makes is checked: only http(s)
 * to public addresses, no downloads, no video. Nothing is clicked or filled
 * in, and nothing is logged in (a cookie banner is hidden with CSS, not answered). The pictures are only sent to nextviewAI,
 * not kept.
 */

export type Shot = { label: string; device: "mobil" | "computer"; url: string; jpeg: Buffer; cookieBanner: boolean };

/** The usual cookie banners - hidden with CSS (never clicked) so the page under them can be seen; nextviewAI is told one was there. */
const COOKIE_BANNERS = [
  "#CybotCookiebotDialog", "#CybotCookiebotDialogBodyUnderlay", "#cookiescript_injected", "#cookiescript_injected_wrapper", ".cky-consent-container", ".cky-overlay",
  "#onetrust-consent-sdk", "#coiOverlay", ".cmplz-cookiebanner", "#cmplz-cookiebanner-container", "#usercentrics-root", ".cc-window", "#cookie-law-info-bar",
  "#moove_gdpr_cookie_info_bar", "#BorlabsCookieBox", ".fc-consent-root", "#didomi-host", "#qc-cmp2-container", "#cookie-notice", "#gdpr-cookie-message",
];

export const DEVICES = {
  mobil: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", maxHeight: 1560 },
  computer: { width: 1280, height: 800, isMobile: false, hasTouch: false, deviceScaleFactor: 1, ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36", maxHeight: 1400 },
} as const;

/** Which pages to photograph: the front page, and for a shop one category and one product. */
export function shotPages(pages: PageFacts[], isShop: boolean): { label: string; url: string }[] {
  const ok = pages.filter((p) => p.status >= 200 && p.status < 300);
  const out = ok[0] ? [{ label: "Forsiden", url: ok[0].url }] : [];
  if (isShop) {
    const cat = ok.find((p) => p.kind === "category");
    const prod = ok.find((p) => p.kind === "product");
    if (cat) out.push({ label: "En kategori", url: cat.url });
    if (prod) out.push({ label: "Et produkt", url: prod.url });
  } else {
    const other = ok.slice(1).find((p) => p.words > 150);
    if (other) out.push({ label: "En underside", url: other.url });
  }
  return out;
}

type Device = (typeof DEVICES)[keyof typeof DEVICES];

/** Whether the page may fetch an address: only http(s) to public addresses (answers cached per host). */
export function publicOnly(): (raw: string) => Promise<boolean> {
  const allowed = new Map<string, boolean>();
  return async (raw: string) => {
    let host: string;
    try {
      const u = new URL(raw);
      if (u.protocol === "data:" || u.protocol === "blob:") return true;
      if (u.protocol !== "https:" && u.protocol !== "http:") return false;
      host = u.host;
    } catch {
      return false;
    }
    if (!allowed.has(host)) allowed.set(host, Boolean(await publicWebUrl(raw)));
    return allowed.get(host)!;
  };
}

/** A tab set up as a visitor on that device, with every request checked (no downloads, video or WebSockets). */
export async function guardPage(page: Page, d: Device, isAllowed: (raw: string) => Promise<boolean>): Promise<void> {
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "deny" }).catch(() => {});
  // WebSockets aren't seen by the request check below - so none at all.
  await cdp.send("Network.enable").catch(() => {});
  await cdp.send("Network.setBlockedURLs", { urls: ["ws://*", "wss://*"] }).catch(() => {});
  await page.setUserAgent({ userAgent: d.ua });
  await page.setViewport({ width: d.width, height: d.height, isMobile: d.isMobile, hasTouch: d.hasTouch, deviceScaleFactor: d.deviceScaleFactor });
  await page.setExtraHTTPHeaders({ "Accept-Language": "da-DK,da;q=0.9,en;q=0.6" });
  await page.setRequestInterception(true);
  page.on("request", (req: HTTPRequest) => {
    if (req.isInterceptResolutionHandled()) return;
    if (req.resourceType() === "media" || req.resourceType() === "websocket" || req.resourceType() === "eventsource") return void req.abort().catch(() => {});
    void isAllowed(req.url()).then((ok) => (ok ? req.continue() : req.abort())).catch(() => {});
  });
}

/** Waits while the tab shows a wait page; true once the real page is there. */
export async function waitPastWall(page: Page, maxMs = 15_000): Promise<boolean> {
  const until = Date.now() + maxMs;
  for (;;) {
    const html = await page.content().catch(() => "");
    if (html && !isBotWall(html)) return true;
    if (Date.now() > until) return false;
    await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 3_000 }).catch(() => null);
  }
}

export async function takeShots(targets: { label: string; url: string }[], budgetMs = 75_000): Promise<Shot[]> {
  if (!targets.length) return [];
  const started = Date.now();
  const browser = await launchHeadlessChromium();
  const isAllowed = publicOnly();
  const shots: Shot[] = [];
  try {
    for (const t of targets) {
      for (const [device, d] of Object.entries(DEVICES) as [Shot["device"], (typeof DEVICES)[keyof typeof DEVICES]][]) {
        if (Date.now() - started > budgetMs) return shots;
        const page = await browser.newPage();
        try {
          await guardPage(page, d, isAllowed);
          await page.goto(t.url, { waitUntil: "networkidle2", timeout: 20_000 }).catch(() => null);
          // A wait page from the site's firewall: give it the time any visitor's browser gets.
          if (isBotWall(await page.content().catch(() => ""))) await waitPastWall(page, 12_000);
          await new Promise((r) => setTimeout(r, 800));
          const cookieBanner = await page.evaluate((sels: string[]) => sels.some((q) => { const el = document.querySelector(q) as HTMLElement | null; return Boolean(el && el.offsetHeight > 0); }), COOKIE_BANNERS).catch(() => false);
          if (cookieBanner) await page.addStyleTag({ content: `${COOKIE_BANNERS.join(",")}{display:none!important} html,body{overflow:auto!important}` }).catch(() => {});
          const height = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => d.height);
          const jpeg = await page.screenshot({ type: "jpeg", quality: 62, clip: { x: 0, y: 0, width: d.width, height: Math.min(Math.max(height, d.height), d.maxHeight) } });
          shots.push({ label: t.label, device, url: page.url(), jpeg: Buffer.from(jpeg), cookieBanner });
        } catch {
          /* one picture missing is fine */
        } finally {
          await page.close().catch(() => {});
        }
      }
    }
    return shots;
  } finally {
    await browser.close().catch(() => {});
  }
}
