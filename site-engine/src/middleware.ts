import { defineMiddleware } from "astro:middleware";

/*
 * Built by itself (npm run build), the engine renders the one content file
 * scripts/prepare.mjs has checked. In the renderer, Arpo hands over the site
 * it has checked itself, and there is no fallback: no site, no page.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  if (!context.locals.site) {
    if (import.meta.env.SITE_RENDERER) throw new Error("Rendereren fik ingen side.");
    const { default: site } = await import("./generated/site.json");
    context.locals.site = site as unknown as NonNullable<App.Locals["site"]>;
    context.locals.indexable = process.env.SITE_INDEXABLE === "1";
  }
  return next();
});
