import "server-only";
import { launchHeadlessChromium } from "@/lib/headless-chromium";
import { CLOUDFLARE_TOUR_ORIGIN } from "@/lib/public-urls";

/*
 * "Starter touren?" - before a tour (or a new engine) goes out on tour.nextview360.dk, Arpo puts it out on a
 * Cloudflare preview address first and opens it in a real browser (headless Chromium): the engine must draw the tour
 * (.hv in #tour) without crashing. A black screen never reaches the customers - the publish stops and says why.
 * Matterport's own 3D may load slowly or not at all in the test: only the engine itself is judged.
 */

export type SmokeResult = { slug: string; ok: boolean; error?: string };

const WAIT_PAGE_MS = 60_000;
const WAIT_DRAW_MS = 25_000;

/** Opens each tour at `base` (the preview deployment) and checks that it draws. `null`: the browser couldn't start - not a verdict. */
export async function smokeTestTours(base: string, slugs: string[]): Promise<SmokeResult[] | null> {
  // Only our own addresses: a Cloudflare preview, tour.nextview360.dk (the daily check), or local development.
  if (!/^https:\/\/[a-z0-9.-]+\.pages\.dev$/i.test(base) && base !== CLOUDFLARE_TOUR_ORIGIN && !/^http:\/\/localhost(:\d+)?$/.test(base)) throw new Error("Ugyldig testadresse.");
  let browser: Awaited<ReturnType<typeof launchHeadlessChromium>>;
  try {
    browser = await launchHeadlessChromium();
  } catch (err) {
    console.error("[tour-smoke] browseren kunne ikke starte", err instanceof Error ? err.message : err);
    return null;
  }
  const results: SmokeResult[] = [];
  try {
    for (const slug of slugs) {
      const url = `${base}/${encodeURIComponent(slug)}`;
      // A fresh preview deployment can take a moment before it answers.
      const until = Date.now() + WAIT_PAGE_MS;
      let ready = false;
      while (Date.now() < until) {
        const res = await fetch(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15_000) }).catch(() => null);
        if (res?.status === 200) {
          ready = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!ready) {
        results.push({ slug, ok: false, error: "Prøveudgivelsen svarede ikke." });
        continue;
      }
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String((e as Error)?.message ?? e).slice(0, 300)));
      try {
        await page.setViewport({ width: 1280, height: 800 });
        // Our own test is never a visit: nothing reaches the customer's statistics (beacon, fetch or plain request).
        // (As plain text: a compiled function can carry build helpers the page doesn't have.)
        await page.evaluateOnNewDocument(`(() => {
          const skip = (u) => /\\/api\\/tour-(events|feedback)/.test(String(u));
          const beacon = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
          if (beacon) navigator.sendBeacon = (u, d) => (skip(u) ? true : beacon(u, d));
          const f = window.fetch.bind(window);
          window.fetch = (i, o) => (skip(i && typeof i === "object" && "url" in i ? i.url : i) ? Promise.resolve(new Response(null, { status: 204 })) : f(i, o));
        })();`);
        await page.setRequestInterception(true);
        page.on("request", (req) => void (/\/api\/tour-(events|feedback)/.test(req.url()) ? req.abort() : req.continue()).catch(() => {}));
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
        const drawn = await page
          .waitForSelector("#tour .hv", { timeout: WAIT_DRAW_MS })
          .then(() => true)
          .catch(() => false);
        results.push(drawn ? { slug, ok: true } : { slug, ok: false, error: errors[0] ? `Touren crashede: ${errors[0]}` : "Touren blev ikke tegnet (sort skærm)." });
      } catch (err) {
        results.push({ slug, ok: false, error: `Kunne ikke åbne touren: ${err instanceof Error ? err.message.slice(0, 200) : err}` });
      } finally {
        await page.close().catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return results;
}

/**
 * The daily check: every live tour on tour.nextview360.dk opened once. One that doesn't draw rings the team's bell
 * (admins) and is kept on Arpo's error page - so a black screen out there is found by us, not by the customer.
 */
export async function checkLiveTours(): Promise<{ checked: number; bad: SmokeResult[] } | null> {
  const { prisma } = await import("@/lib/db");
  const tours = await prisma.tour.findMany({ where: { liveVersion: { not: null } }, select: { slug: true, name: true }, orderBy: { slug: "asc" } });
  const results = await smokeTestTours(CLOUDFLARE_TOUR_ORIGIN, tours.map((t) => t.slug));
  if (!results) return null;
  const bad = results.filter((r) => !r.ok);
  if (bad.length) {
    const { ringBell } = await import("@/lib/team-notifications");
    const { rememberServerError } = await import("@/lib/server-errors");
    for (const b of bad) {
      const name = tours.find((t) => t.slug === b.slug)?.name ?? b.slug;
      await ringBell({ kind: "fejl", title: `${name} starter ikke`, text: `${b.error ?? "Sort skærm"} - sæt den forrige version live under Udgiv i editoren.`, href: `/arpo/tour-lab/${b.slug}/rediger`, tourSlug: b.slug, audience: "admin" });
      await rememberServerError({ digest: null, message: `Live tour starter ikke: ${b.slug}: ${b.error}`, stack: "", path: `/${b.slug}`, route: "tour-health" });
    }
  }
  return { checked: results.length, bad };
}
