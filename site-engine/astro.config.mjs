// @ts-check
import { defineConfig } from "astro/config";
import { readFileSync } from "node:fs";

/*
 * One site per build: scripts/prepare.mjs has checked the content file and
 * written src/generated/ first. Clean addresses (/priser), a strict
 * Content-Security-Policy (Astro hashes our own scripts and styles; outside
 * scripts only for the tags the site has, and only after consent).
 */
const site = JSON.parse(readFileSync(new URL("./src/generated/site.json", import.meta.url), "utf8"));
const tags = site.tags ?? {};
const scripts = [
  ...(tags.ga4 || tags.googleAds ? ["https://www.googletagmanager.com"] : []),
  ...(tags.metaPixel ? ["https://connect.facebook.net"] : []),
  ...(tags.linkedin ? ["https://snap.licdn.com"] : []),
];

export default defineConfig({
  site: `https://${site.domain}`,
  build: { format: "directory", inlineStylesheets: "auto" },
  trailingSlash: "ignore",
  compressHTML: true,
  devToolbar: { enabled: false },
  markdown: { syntaxHighlight: false },
  security: {
    csp: {
      directives: ["default-src 'self'", "img-src 'self' https: data:", "font-src 'self'", "connect-src 'self' https:", "frame-src https:", "base-uri 'self'", "form-action 'self'", "object-src 'none'"],
      scriptDirective: { resources: ["'self'", ...scripts] },
    },
  },
});
