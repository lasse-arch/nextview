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

/**
 * The engine's stylesheet stays off a page with a design of its own (site.skin - nextview360.dk's own site, whose
 * <body> has class "nv"): every rule is put under :where(body:not(.nv)), which adds no weight, so the engine's
 * own pages look exactly as before.
 */
const scopeEngineCss = {
  postcssPlugin: "engine-scope",
  /** @param {any} root @param {any} helpers */
  Once(root, helpers) {
    if (!String(root.source?.input?.file ?? "").endsWith("/styles/engine.css")) return;
    root.walkRules((/** @type {any} */ rule) => {
      if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name)) return;
      rule.selectors = rule.selectors.map((/** @type {string} */ sel) => {
        const t = sel.trim();
        if (t === ":root" || t === "html" || t === "*" || t.startsWith("@")) return sel;
        if (/^body\b/.test(t)) return t.replace(/^body/, "body:not(.nv)");
        return `:where(body:not(.nv)) ${t}`;
      });
    });
    void helpers;
  },
};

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
    css: { postcss: { plugins: [scopeEngineCss] } },
    define: { "import.meta.env.SITE_RENDERER": JSON.stringify(RENDERER) },
    ...(RENDERER ? { ssr: { noExternal: true } } : {}),
  },
  security: {
    csp: {
      directives: ["default-src 'self'", "img-src 'self' https: data:", "font-src 'self'", "media-src 'self' https://*.public.blob.vercel-storage.com", "connect-src 'self' https:", "frame-src https:", "base-uri 'self'", "form-action 'self'", "object-src 'none'"],
      scriptDirective: { resources: ["'self'"] },
      // A skin's stylesheet is a file of the site's own (/skins/…); every other style is hashed.
      styleDirective: { resources: ["'self'"] },
    },
  },
});
