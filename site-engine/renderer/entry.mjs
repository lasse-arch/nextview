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

/**
 * What a checked site publishes besides the shared files: every address that
 * becomes a file, and the fonts its design uses.
 * @param {{ pages: { slug: string }[] }} site
 */
export function plan(site) {
  const pages = site.pages.map((p) => (p.slug ? `/${p.slug}` : "/"));
  return { pages, extra: ["/sitemap.xml", "/robots.txt", "/llms.txt"], fonts: fontFaces(/** @type {any} */ (site)).files };
}
