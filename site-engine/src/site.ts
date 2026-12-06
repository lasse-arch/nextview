import data from "./generated/site.json";
import type { Page, Site } from "./schema";

/*
 * The site being built - the content file after scripts/prepare.mjs has checked
 * it against the contract (src/schema.ts) and filled in the defaults.
 * SITE_INDEXABLE=1 only on the live address; every preview is closed to Google.
 */
export const site = data as unknown as Site;
export const SITE_URL = `https://${site.domain}`;
export const INDEXABLE = process.env.SITE_INDEXABLE === "1";

/** "/" for the front page, "/priser" for the rest. */
export const pathOf = (p: Pick<Page, "slug">) => (p.slug ? `/${p.slug}` : "/");
/** The menu: pages with a nav entry, in their order. */
export const menu = site.pages.filter((p) => p.nav).sort((a, b) => a.nav!.order - b.nav!.order);
export const telHref = (phone: string) => `tel:${phone.replace(/\s+/g, "")}`;
/** A link out of the site opens in a new tab, without giving that page a handle on ours. */
export const ext = (href: string) => (href.startsWith("https://") && !href.startsWith(SITE_URL) ? { target: "_blank", rel: "noopener" } : {});
