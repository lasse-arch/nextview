import type { APIRoute } from "astro";
import { ctx, pathOf } from "../site";
import { extraLanguages, slugIn } from "../i18n";

/**
 * Every page Google may show, the front page first, with the day the site was built. With more languages, each
 * language's version is its own entry, and every entry names all the versions (hreflang), as Google asks.
 */
export const GET: APIRoute = (context) => {
  const { SITE_URL, site } = ctx(context);
  const today = new Date().toISOString().slice(0, 10);
  const langs = [site.language, ...extraLanguages(site)];
  const multi = langs.length > 1;
  const urls = site.pages
    .filter((p) => !p.noindex)
    .sort((a, b) => (a.slug === "" ? -1 : b.slug === "" ? 1 : (a.nav?.order ?? 99) - (b.nav?.order ?? 99)))
    .flatMap((p) => {
      if (!multi) return [`  <url><loc>${SITE_URL}${pathOf(p)}</loc><lastmod>${today}</lastmod></url>`];
      const versions = [...new Map(langs.map((l) => [slugIn(site, l, p), l])).entries()];
      const alt = versions.length > 1 ? [...versions.map(([slug, l]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}/${slug}"/>`), `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}${pathOf(p)}"/>`].join("") : "";
      return versions.map(([slug]) => `  <url><loc>${SITE_URL}/${slug}</loc><lastmod>${today}</lastmod>${alt}</url>`);
    });
  const ns = multi ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${ns}>\n${urls.join("\n")}\n</urlset>\n`, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
