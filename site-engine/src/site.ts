import type { Page, Site } from "./schema";

/*
 * The site being rendered. It comes in on Astro.locals: from the checked
 * content file when the engine builds one site by itself (src/middleware.ts),
 * or from Arpo when the renderer builds a site it has checked against the
 * same contract (src/renderer.ts). Every page, block and file reads it from
 * here, so one engine can render any number of sites.
 * indexable is only true on the live address; every preview is closed to Google.
 */
export type SiteLocals = App.Locals;

export function ctx(astro: { locals: App.Locals }) {
  const { site, indexable = false, endpoint, counter, facts = {}, helper } = astro.locals;
  if (!site) throw new Error("Der er ingen side at bygge (locals.site mangler).");
  const SITE_URL = `https://${site.domain}`;
  return {
    site,
    SITE_URL,
    INDEXABLE: indexable,
    counter,
    facts,
    helper,
    /** Where the site's forms send to: Arpo's address for this site. */
    formAction: endpoint ?? `${site.endpoints?.base ?? ""}/api/site/kontakt`,
    /** The menu: pages with a nav entry, in their order. */
    menu: site.pages.filter((p) => p.nav).sort((a, b) => a.nav!.order - b.nav!.order),
    /** A link out of the site opens in a new tab, without giving that page a handle on ours. */
    ext: (href: string) => (href.startsWith("https://") && !href.startsWith(SITE_URL) ? { target: "_blank", rel: "noopener" } : {}),
  };
}

/** "/" for the front page, "/priser" for the rest. */
export const pathOf = (p: Pick<Page, "slug">) => (p.slug ? `/${p.slug}` : "/");
export const telHref = (phone: string) => `tel:${phone.replace(/\s+/g, "")}`;
