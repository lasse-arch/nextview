import type { NextConfig } from "next";

const TOUR_HOST = process.env.NEXT_PUBLIC_TOUR_ORIGIN?.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
const SITE_HOST = process.env.NEXT_PUBLIC_SITE_ORIGIN?.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");

const nextConfig: NextConfig = {
  // No "X-Powered-By: Next.js" on every answer.
  poweredByHeader: false,
  // ssh2 (Betalingsservice SFTP) loads optional native/crypto modules at
  // runtime - kept out of the bundle and required from node_modules instead.
  serverExternalPackages: ["ssh2", "ssh2-sftp-client", "blake3-wasm", "sharp", "@sparticuz/chromium-min"],
  // The contract PDF renderer reads public/logo.png via fs at request time
  // (see contract-html-template.ts) - without this it can be left out of
  // the deployed serverless function bundle and contract generation fails
  // in production, the same issue the old .docx template had.
  // Chromium's files are static files fetched on first use (lib/headless-chromium.ts) - never inside a function.
  outputFileTracingExcludes: { "/*": ["./public/_chromium/**/*"], "/**": ["./public/_chromium/**/*"] },
  outputFileTracingIncludes: {
    "/*": ["./public/logo.png"],
    // The tour editor's Claude reads the tour setup's documented types (see tour-ai.ts).
    "/arpo/tour-lab/**": ["./src/app/arpo/tour-lab/tours/types.ts", "./src/app/arpo/tour-lab/tours/PLAYBOOK.md"],
    // The new site, only shown to the team: site #0 rendered by the engine, or the old build until it's in Arpo (app/web).
    "/web/**": ["./site-web/*.html", "./site-engine/dist-renderer/**/*", "./site-engine/sites/**/*", "./website/public/img/**/*"],
    // Generator → Spørg reads the site's pages and the tour drejebog (see lib/sales-helper.ts).
    "/arpo/generator": ["./site-web/*.html", "./src/app/arpo/tour-lab/tours/PLAYBOOK.md", "./src/lib/sales-handbook.md", "./src/app/kunde/text.ts"],
    // The Website-builder renders and publishes sites with the engine's renderer (lib/sites/renderer.ts, built in
    // vercel-build) and reads the sites' own pictures and site #0's content file from the engine's folder.
    "/api/sites/**": ["./site-engine/dist-renderer/**/*", "./site-engine/sites/**/*", "./website/public/img/**/*"],
    // "Hent siden" as an Astro project (lib/sites/export.ts) hands out the engine's own source.
    "/api/sites/[id]/udtraek": [
      "./site-engine/src/**/*",
      "./site-engine/scripts/*",
      "./site-engine/skins/**/*",
      "./site-engine/renderer/entry.mjs",
      "./site-engine/{README.md,astro.config.mjs,package.json,package-lock.json,tsconfig.json}",
    ],
    "/arpo/hjemmesider/**": ["./site-engine/dist-renderer/**/*", "./site-engine/sites/**/*"],
    "/arpo/hjemmesider": ["./site-engine/dist-renderer/**/*", "./site-engine/sites/**/*"],
    // Headless Chromium (~67 MB) is in no function: it's fetched on first use from the deployment's own static files
    // (see lib/headless-chromium.ts and scripts/build-chromium-pack.mjs) - in ~20 functions it made each deploy take ~10 minutes.
  },

  // Basic hardening on every response: no framing of Arpo by other sites
  // (clickjacking), no MIME sniffing, no full URLs leaked to other sites,
  // and browsers stick to HTTPS.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          // Enforced everywhere: no plugins, no <base> pointing elsewhere (src/lib/csp.ts BASE_CSP). Arpo, /kunde and
          // /login get the full policy on top, from src/proxy.ts.
          { key: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // Internal tool: kept out of Google and other search engines -
          // also covers PDFs, images and API responses, which have no <meta>.
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet, noimageindex" },
        ],
      },
      {
        // Matterport's viewer (the self-hosted SDK Bundle) is shown in an
        // iframe in our tours - and those sit in an iframe on customers' sites,
        // so it may be framed anywhere (a static viewer; frame-ancestors
        // replaces X-Frame-Options in browsers that know it).
        source: "/matterport/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors *; object-src 'none'; base-uri 'self'" },
        ],
      },
      {
        // The website's and the tours' own pictures, styles and scripts: kept by the browser for a while instead of
        // asked for again on every visit (a changed file still shows within the hour, and at once on a hard reload).
        source: "/:dir(site|tours)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" }],
      },
      // The new site's files only - never its pages (/web/<page>.html): those are for the team, sent "private, no-store"
      // by lib/beta-site.ts, and a kept copy of the way to the login would send them on to Arpo for an hour.
      ...["/web/:dir(img|video)/:path*", "/web/:file([a-z0-9-]+\\.(?:css|js))"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" }],
      })),
      {
        // The Website-builder's preview of a site is shown in an iframe in Arpo - on Arpo's own address only.
        source: "/api/sites/:id/:kind(v|kladde)/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
        ],
      },
      {
        // A design round's pages are shown in phone frames on the customer's design page (/udkast/<key>) - on our own address only.
        source: "/udkast/:key/:round(r\\d+)/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
        ],
      },
      {
        // The pages of a review before launch are shown in a frame on the customer's review page (/gennemsyn/<key>) - on our own address only.
        source: "/gennemsyn/:key/:version(v\\d+)/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
        ],
      },
      {
        // Published tours are made to be embedded on customers' websites.
        source: "/t/:slug",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *; object-src 'none'; base-uri 'self'" }],
      },
      // The website's pages (public/site, public/web) may be found on Google - login, Arpo (/arpo) and the customers' pages (/kunde) on the same address never.
      ...(SITE_HOST
        ? [SITE_HOST, `www.${SITE_HOST}`].flatMap((host) =>
            ["/", "/site/:path*", "/web/:path*", "/:page([a-z0-9-]+\\.html)"].map((source) => ({
              source,
              has: [{ type: "host" as const, value: host }],
              headers: [{ key: "X-Robots-Tag", value: "index, follow" }],
            }))
          )
        : []),
      // The same tours on the short tour address (lib/public-urls.ts).
      ...(TOUR_HOST ? [{ source: "/:slug", has: [{ type: "host" as const, value: TOUR_HOST }], headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *; object-src 'none'; base-uri 'self'" }] }] : []),
      {
        // The review link opens in a window on the customer's own page (/kunde → Rettelser), same address.
        source: "/p/:token",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
      // Arpo, the customers' pages and the login use no camera or microphone, and location only for a tour previewed in the editor ("Find vej") - nothing else on them can ask for it.
      ...["/arpo/:path*", "/kunde/:path*", "/login/:path*", "/login"].map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=()" }],
      })),
      {
        // "Se og godkend kontrakten" (HR) shows the employment contract in a window on Arpo's own page.
        source: "/api/hr/kontrakt",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
      {
        // The tour editor previews the tour in an iframe on its own page.
        source: "/arpo/tour-lab/:slug",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
  experimental: {
    // Deal-email attachments are allowed up to 25MB combined (Gmail's own
    // limit, enforced in sendTemplatedEmailAction) - the body limit has to
    // cover that on top of visitkort photo uploads (base64-inflated ~33%),
    // or the framework silently rejects the request before our own code
    // ever sees it.
    serverActions: {
      bodySizeLimit: "30mb",
    },
  },
};

export default nextConfig;
