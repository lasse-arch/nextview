// @ts-check
import { defineConfig } from "astro/config";

/*
 * Two ways to build the same engine:
 *  - npm run build: one site, every page ahead of time (scripts/prepare.mjs has
 *    checked the content file and written src/generated/ first).
 *  - SITE_RENDERER=1 (npm run build:renderer): no site at all, but a small,
 *    self-contained renderer (dist-renderer/) Arpo loads to render any site it
 *    hands over - for the preview in Arpo and for publishing. Same pages, same
 *    blocks, so what you see in Arpo is exactly what goes live.
 * Clean addresses (/priser) and a strict Content-Security-Policy: Astro hashes
 * our own scripts and styles; Base.astro adds the design's hash and outside
 * scripts only for the tags the site has (they load after consent).
 */
const RENDERER = process.env.SITE_RENDERER === "1";

/** A minimal adapter: the server entry is renderer/entry.mjs and nothing else. */
const renderer = {
  name: "nextview-renderer",
  hooks: {
    /** @param {{ setAdapter: (a: object) => void }} o */
    "astro:config:done": ({ setAdapter }) =>
      setAdapter({
        name: "nextview-renderer",
        serverEntrypoint: new URL("./renderer/entry.mjs", import.meta.url),
        entrypointResolution: "auto",
        adapterFeatures: { buildOutput: "server" },
        supportedAstroFeatures: { serverOutput: "stable", staticOutput: "stable", hybridOutput: "stable", sharpImageService: "unsupported" },
      }),
  },
};

export default defineConfig({
  ...(RENDERER ? { output: "server", adapter: /** @type {any} */ (renderer), outDir: "dist-renderer", publicDir: "renderer/public" } : {}),
  build: { format: "directory", inlineStylesheets: "auto" },
  trailingSlash: "ignore",
  compressHTML: true,
  devToolbar: { enabled: false },
  markdown: { syntaxHighlight: false },
  image: { service: { entrypoint: "astro/assets/services/noop" } },
  vite: {
    define: { "import.meta.env.SITE_RENDERER": JSON.stringify(RENDERER) },
    ...(RENDERER ? { ssr: { noExternal: true } } : {}),
  },
  security: {
    csp: {
      directives: ["default-src 'self'", "img-src 'self' https: data:", "font-src 'self'", "connect-src 'self' https:", "frame-src https:", "base-uri 'self'", "form-action 'self'", "object-src 'none'"],
      scriptDirective: { resources: ["'self'"] },
    },
  },
});
