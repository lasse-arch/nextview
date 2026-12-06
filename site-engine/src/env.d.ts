/// <reference types="astro/client" />
declare namespace App {
  /** The site being rendered (src/site.ts). */
  interface Locals {
    site?: import("./schema").Site;
    indexable?: boolean;
    endpoint?: string;
    /** Where the published site counts page views, without cookies (left out in previews: nothing is counted). */
    counter?: string;
  }
}
