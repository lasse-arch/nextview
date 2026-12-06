import type { APIRoute } from "astro";
import { ctx, pathOf } from "../site";

/** Every page Google may show, the front page first, with the day the site was built. */
export const GET: APIRoute = (context) => {
  const { SITE_URL, site } = ctx(context);
  const today = new Date().toISOString().slice(0, 10);
  const urls = site.pages
    .filter((p) => !p.noindex)
    .sort((a, b) => (a.slug === "" ? -1 : b.slug === "" ? 1 : (a.nav?.order ?? 99) - (b.nav?.order ?? 99)))
    .map((p) => `  <url><loc>${SITE_URL}${pathOf(p)}</loc><lastmod>${today}</lastmod></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
