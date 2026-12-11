/*
 * The renderer's server entry (astro.config.mjs, SITE_RENDERER=1): one
 * function Arpo calls to get one address of a site as a Response. The site
 * must already be checked against the contract (src/schema.ts) - Arpo does
 * that before every preview and publication.
 */
import { createApp } from "astro/app/entrypoint";

const app = createApp({ streaming: false });

/** @param {string} path e.g. "/" or "/priser" @param {{ site: object, indexable?: boolean, endpoint?: string }} locals */
export async function render(path, locals) {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) throw new Error("Ugyldig sti");
  const domain = /** @type {{ domain: string }} */ (locals.site).domain;
  const res = await app.render(new Request(`https://${domain}${path}`), { locals: { ...locals } });
  const csp = res.headers.get("content-security-policy");
  if (!csp || !res.headers.get("content-type")?.startsWith("text/html")) return res;
  // The pages are published as plain files, so the policy goes in the page itself, first thing after the charset, so it covers everything after it.
  const html = (await res.text()).replace(/<meta charset="utf-8">/i, (m) => `${m}<meta http-equiv="content-security-policy" content="${csp.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`);
  return new Response(html, { status: res.status, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": csp } });
}

import { siteSchema } from "../src/schema.ts";
import { fontFaces } from "../src/theme.ts";
import { SKIN_MEDIA } from "../src/skins/nextview360/media.ts";
import { extraLanguages, slugIn, translatableTexts, pageTexts, missingUiWords, LANGS, LANG_NAMES } from "../src/i18n.ts";

/** For Arpo's Sprog panel: the languages, what a translation must cover, and which of the engine's words it needs. */
export const languages = { LANGS, LANG_NAMES, translatableTexts, pageTexts, missingUiWords };

/**
 * Checks content against the contract - the same check the engine makes
 * before it builds a site by itself. Returns the content with the defaults
 * filled in, or every problem with where it is.
 * @param {unknown} raw
 */
export function check(raw) {
  const r = siteSchema.safeParse(raw);
  if (r.success) return { ok: true, site: r.data };
  return { ok: false, issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
}

/** The skin's own licensed font files (skins/nextview360/*.woff2), published as /skins/nextview360-<file>. */
const SKIN_FONTS = ["atyp-display-bold.woff2", "atyp-display-semibold.woff2"];

/**
 * What a checked site publishes besides the shared files: every address that
 * becomes a file, the fonts its design uses, and for a site with a skin of its
 * own its stylesheet and script (/skins/…) and the pictures its fixed drawings use.
 * @param {{ pages: { slug: string }[], skin?: string }} site
 */
export function plan(site) {
  // Every page in the site's own language, then each extra language's version (src/i18n.ts) - once each.
  const s = /** @type {any} */ (site);
  const langs = [s.language ?? "da", ...extraLanguages(s)];
  const pages = [...new Set(langs.flatMap((l) => site.pages.map((p) => `/${slugIn(s, l, /** @type {any} */ (p))}`)))].map((p) => (p === "/" ? p : p.replace(/\/$/, "")));
  const skin = site.skin === "nextview360" ? site.skin : null;
  return {
    pages,
    extra: ["/sitemap.xml", "/robots.txt", "/llms.txt"],
    fonts: fontFaces(/** @type {any} */ (site)).files,
    skin: skin ? [`${skin}.css`, `${skin}.js`, ...SKIN_FONTS.map((f) => `${skin}-${f}`)] : [],
    media: skin ? SKIN_MEDIA : [],
  };
}
