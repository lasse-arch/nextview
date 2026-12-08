/// <reference types="astro/client" />
declare namespace App {
  /** The site being rendered (src/site.ts). */
  interface Locals {
    site?: import("./schema").Site;
    /** In an extra language: the site in its own language (site is then the translated one). */
    base?: import("./schema").Site;
    indexable?: boolean;
    endpoint?: string;
    /** Where the published site counts page views, without cookies (left out in previews: nothing is counted). */
    counter?: string;
    /** What Arpo knows about the site that the content doesn't say - for the privacy policy (blocks/Privacy.astro). */
    facts?: { familyMails?: boolean; tourLink?: boolean; crm?: boolean; counting?: boolean; helper?: boolean };
    /** Where the helper (Spørg) sends its questions: Arpo's address for this site. Left out when the site has no helper. */
    helper?: string;
    /** Cloudflare Turnstile's public site key: the forms get a quiet human check (left out until it is set up in Arpo). */
    turnstile?: string;
    /** The site's own code folder (sites/<kode>/kode, src/kode-rules.ts): its name, set by Arpo (the site's slug) or the build. */
    kode?: string;
  }
}
