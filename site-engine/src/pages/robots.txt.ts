import type { APIRoute } from "astro";
import { ctx } from "../site";

/** Open to every search engine and AI crawler on the live site - closed on every preview. */
export const GET: APIRoute = (context) => {
  const { INDEXABLE, SITE_URL } = ctx(context);
  return new Response(INDEXABLE ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
