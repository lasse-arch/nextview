import { has, type Section } from "./types";
/** The SEO page's coloured bands: "blaa", "lilla" or "fersken" in the variant (as the front page's bottom). */
export const band = (b: Section) => (has(b, "lilla") ? ["sq-soft", "sq-lav"] : has(b, "fersken") ? ["sq-soft", "sq-peach"] : has(b, "blaa") ? ["sq-soft", "sq-blue"] : []);
