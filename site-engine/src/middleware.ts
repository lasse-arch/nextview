import { defineMiddleware } from "astro:middleware";
import { langOfPath, localize } from "./i18n";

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
    // A copy built outside Arpo (a site taken home, lib/sites/export.ts in Arpo): where its forms, counting and helper
    // send to, and what its privacy policy says, as Arpo gave them in the README. Only https addresses.
    const https = (v: string | undefined) => (v && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : undefined);
    context.locals.endpoint = https(process.env.SITE_FORM_ENDPOINT);
    context.locals.counter = https(process.env.SITE_COUNTER);
    context.locals.helper = https(process.env.SITE_HELPER);
    // Turnstile's public site key (the forms' human check), when Arpo gave one.
    const ts = process.env.SITE_TURNSTILE?.trim();
    context.locals.turnstile = ts && /^[\w-]{10,100}$/.test(ts) ? ts : undefined;
    // The site's own code folder (sites/<id>/kode), next to its own pictures (scripts/prepare.mjs).
    const id = (site as { id?: unknown }).id;
    context.locals.kode = typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id) ? id : undefined;
    try {
      const raw = JSON.parse(process.env.SITE_FACTS || "{}") as Record<string, unknown>;
      context.locals.facts = Object.fromEntries(["familyMails", "tourLink", "crm", "counting", "helper"].filter((k) => raw[k] === true).map((k) => [k, true]));
    } catch {
      context.locals.facts = {};
    }
  }
  // An extra language (/en/...): the pages see the site translated, and the original next to it.
  const site = context.locals.site;
  if (site && !context.locals.base) {
    const lang = langOfPath(site, context.url.pathname);
    if (lang !== site.language) {
      context.locals.base = site;
      context.locals.site = localize(site, lang);
    }
  }
  return next();
});
