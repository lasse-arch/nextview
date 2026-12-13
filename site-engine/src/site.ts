import type { Page, Site } from "./schema";
import { extraLanguages, slugIn, word, LANG_NAMES, type Lang } from "./i18n";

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
  const { site, indexable = false, endpoint, counter, facts = {}, helper, turnstile, kode } = astro.locals;
  if (!site) throw new Error("Der er ingen side at bygge (locals.site mangler).");
  const SITE_URL = `https://${site.domain}`;
  // In an extra language, site is the translated site and base the original (src/i18n.ts, src/middleware.ts).
  const base = astro.locals.base ?? site;
  const lang = site.language as Lang;
  const own = lang === base.language;
  return {
    site,
    base,
    lang,
    /** One of the engine's own words in the page's language (src/i18n.ts). */
    t: (danish: string, vars?: Record<string, string | number>) => word(base, lang, danish, vars),
    /** The front page in this language. */
    home: own ? "/" : `/${lang}`,
    /** The helper and the elevstøtte calculator are only on the pages in the site's own language. */
    own,
    /** The same page in every language the site has (empty with only one): for hreflang and the language switcher. */
    versions(page: Page): { lang: Lang; name: string; href: string; current: boolean }[] {
      const langs = extraLanguages(base);
      const i = site.pages.indexOf(page);
      const orig = base.pages[i];
      if (!langs.length || !orig) return [];
      return [base.language, ...langs].map((l) => {
        const slug = slugIn(base, l, orig);
        return { lang: l, name: LANG_NAMES[l].own, href: slug ? `/${slug}` : "/", current: l === lang };
      });
    },
    SITE_URL,
    INDEXABLE: indexable,
    counter,
    facts,
    helper,
    /** Turnstile's public site key, when the forms have the human check. */
    turnstile,
    /** The site's own code folder (src/kode-rules.ts). */
    kode,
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
/** Google Maps route to the business (opens the Maps app on phones). */
export const routeHref = (name: string, a: { street: string; zip: string; city: string }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${name}, ${a.street}, ${a.zip} ${a.city}`)}`;
