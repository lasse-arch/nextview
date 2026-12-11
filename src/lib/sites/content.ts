/*
 * The shape of a site's content as Arpo's editor works with it - a loose
 * mirror of the engine's contract (site-engine/src/schema.ts), which stays
 * the authority: everything is checked against it before it is saved as a
 * version or published. Shared by the editor (client) and the server.
 */

export type SiteLink = { label: string; href: string };
export type SiteImage = { src: string; alt: string; caption?: string };
export type SiteBlock = { type: string; variant?: string; tone?: string; title?: string; [key: string]: unknown };
export type SitePage = { slug: string; title: string; description: string; nav?: { label: string; order: number }; noindex?: boolean; bare?: boolean; blocks: SiteBlock[] };
export type SiteTheme = {
  name: string;
  note?: string;
  colors: { background: string; surface: string; ink: string; muted: string; accent: string; accentInk?: string; accent2?: string; soft: string; dark: string };
  fonts: { heading: string; body: string; headingWeight?: number; buy?: string };
  radius: { button?: number; card?: number };
  scale?: { body?: number; heading?: number };
  density?: string;
  headingCase?: string;
};
/** A font bought with a web licence: its .woff2 files (one per weight) kept with the site, and where it was bought. */
export type OwnFont = { family: string; files: { weight: number; src: string }[]; shop?: string };
export type SiteContent = {
  id: string;
  domain: string;
  language?: string;
  /** Extra languages (site-engine/src/i18n.ts): the same site at /<code>/... */
  languages?: string[];
  /** Per extra language: original text -> translation, and page slug -> its address in that language. */
  translations?: Record<string, { texts?: Record<string, string>; slugs?: Record<string, string> }>;
  business: {
    name: string;
    shortName?: string;
    kind?: string;
    phone?: string;
    email?: string;
    cvr?: string;
    address?: { street: string; zip: string; city: string; country?: string };
    about: string;
    logo?: SiteImage;
    logoLight?: SiteImage;
    shareImage?: string;
    social?: SiteLink[];
    facts?: string[];
  };
  themes: Record<string, SiteTheme>;
  theme: string;
  /** Fonts the site has bought (site-engine schema ownFont): a theme uses one by its family name. */
  ownFonts?: OwnFont[];
  callButton?: boolean;
  header?: { cta?: SiteLink };
  footer?: { tagline?: string; columns?: { title: string; links: SiteLink[] }[] };
  pages: SitePage[];
  [key: string]: unknown;
};

/** The fonts the engine has as its own files (site-engine/src/schema.ts FONTS). */
export const FONTS = ["Hanken Grotesk", "Newsreader", "Inter", "Fraunces", "DM Sans", "Manrope", "Source Serif 4", "Plus Jakarta Sans"] as const;

/** Keys whose strings are never text a visitor reads. */
const NOT_TEXT = new Set(["type", "variant", "tone", "src", "href", "id", "anchor", "icon", "topic", "date", "fields", "phone", "email", "featured"]);

/** Every piece of text a visitor reads in a block (headings, body, buttons, list items). */
export function textsOf(value: unknown, key = ""): string[] {
  if (typeof value === "string") return NOT_TEXT.has(key) ? [] : [value];
  if (Array.isArray(value)) return value.flatMap((v) => textsOf(v, key));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => textsOf(v, k));
  return [];
}

/** Every picture in a block (anything with a src). */
export function imagesOf(value: unknown): SiteImage[] {
  if (Array.isArray(value)) return value.flatMap(imagesOf);
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    const own = typeof o.src === "string" ? [o as unknown as SiteImage] : [];
    return [...own, ...Object.entries(o).filter(([k]) => k !== "src").flatMap(([, v]) => imagesOf(v))];
  }
  return [];
}

/** Every button and link label with its address in a block. */
export function linksOf(value: unknown): SiteLink[] {
  if (Array.isArray(value)) return value.flatMap(linksOf);
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    const own = typeof o.href === "string" && typeof o.label === "string" ? [o as unknown as SiteLink] : [];
    return [...own, ...Object.values(o).flatMap(linksOf)];
  }
  return [];
}

export const pageLabel = (p: SitePage) => p.nav?.label || p.title || (p.slug ? `/${p.slug}` : "Forsiden");
