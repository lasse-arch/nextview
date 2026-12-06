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
