import "server-only";
import type { Browser, Page } from "puppeteer-core";
import { launchHeadlessChromium } from "@/lib/headless-chromium";
import { DEVICES, guardPage, publicOnly, waitPastWall } from "@/lib/seo-audit/shots";

/*
 * Reading pages in a real browser, for our own customers' sites whose
 * firewall shows a wait page ("Et øjeblik") to plain requests. Only used when
 * the analysis belongs to a customer in Arpo (run.ts decides). The browser is
 * the same one that takes the pictures, with the same request check: only
 * public http(s) addresses, no downloads, video or WebSockets. It opens the
 * page, lets the site's own check run like for any visitor, and reads the
 * page once it is there. Nothing is clicked or filled in, and a page that
 * asks a person to solve a puzzle is left as it is.
 */

export type BrowserGot = { status: number; url: string; text: string; ms: number; bytes: number; type: string };

export class BrowserReader {
  private browser: Promise<Browser> | null = null;
  private page: Promise<Page> | null = null;
  private isAllowed = publicOnly();
  /** Pages read, to keep one analysis within its time. */
  used = 0;

  constructor(private readonly max = 24) {}

  private tab(): Promise<Page> {
    this.browser ??= launchHeadlessChromium();
    this.page ??= this.browser.then(async (b) => {
      const p = await b.newPage();
      await guardPage(p, DEVICES.computer, this.isAllowed);
      return p;
    });
    return this.page;
  }

  /** The page as the browser shows it, or null when it can't be read (still a wait page, or the budget is used). */
  async read(url: string): Promise<BrowserGot | null> {
    if (this.used >= this.max) return null;
    this.used++;
    try {
      const page = await this.tab();
      const res = await page.goto(url, { waitUntil: "networkidle2", timeout: 25_000 }).catch(() => null);
      if (!(await waitPastWall(page))) return null;
      const text = await page.content();
      // The time the page itself took (after the wait page), from the browser's own timing.
      const ms = await page.evaluate(() => {
        const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        return n ? Math.round(n.responseEnd - n.startTime) : 0;
      }).catch(() => 0);
      const status = res && res.url() === page.url() ? res.status() : 200;
      return { status, url: page.url(), text, ms, bytes: Buffer.byteLength(text), type: "text/html" };
    } catch {
      return null;
    }
  }

  async close(): Promise<void> {
    const b = await this.browser?.catch(() => null);
    await b?.close().catch(() => {});
  }
}
