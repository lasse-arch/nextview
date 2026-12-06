/// <reference types="astro/client" />
declare namespace App {
  /** The site being rendered (src/site.ts). */
  interface Locals {
    site?: import("./schema").Site;
    indexable?: boolean;
    endpoint?: string;
  }
}
