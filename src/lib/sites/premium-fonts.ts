import type { FONTS } from "./content";

/*
 * Fonts worth buying for a premium site: nextviewAI may suggest one for a direction's headings (theme
 * fonts.buy), and the team can try one in Design. Nothing is downloaded from the foundries - their trial
 * files are for testing only, and some shops are behind bot protection. The draft shows `draftAs`, a free
 * engine font in the same spirit; once the web licence is bought, its .woff2 files go in under "Købte
 * skrifter" and the direction switches to the real font by itself. Links checked by hand (December 2026).
 */
export type PremiumFont = {
  name: string;
  foundry: string;
  shop: string;
  kind: "grotesk" | "serif";
  /** What it does, in Danish for the team and nextviewAI. */
  feel: string;
  /** The free engine font the draft uses until it is bought. */
  draftAs: (typeof FONTS)[number];
  /** The weights to buy for headings (a web licence is often per weight). */
  buy: string;
};

export const PREMIUM_FONTS: PremiumFont[] = [
  { name: "Atyp Display", foundry: "Suitcase Type", shop: "https://www.suitcasetype.com/fonts/atyp", kind: "grotesk", feel: "Geometrisk og venlig med lidt kant. Moderne, teknisk, men varm.", draftAs: "Plus Jakarta Sans", buy: "Semibold og Bold" },
  { name: "Neue Montreal", foundry: "Pangram Pangram", shop: "https://pangrampangram.com/products/neue-montreal", kind: "grotesk", feel: "Ren, neutral grotesk med skandinavisk ro. Arkitektur, design, erhverv.", draftAs: "Inter", buy: "Medium og Bold" },
  { name: "Right Grotesk", foundry: "Pangram Pangram", shop: "https://pangrampangram.com/products/right-grotesk", kind: "grotesk", feel: "Kantet og selvsikker, gerne i smalle snit. Oplevelser, sport, events.", draftAs: "Hanken Grotesk", buy: "Medium og Bold" },
  { name: "Editorial New", foundry: "Pangram Pangram", shop: "https://pangrampangram.com/products/editorial-new", kind: "serif", feel: "Elegant, tynd og magasinagtig serif. Mode, kunst, restauranter.", draftAs: "Newsreader", buy: "Regular og Italic" },
  { name: "GT America", foundry: "Grilli Type", shop: "https://www.grillitype.com/typeface/gt-america", kind: "grotesk", feel: "Klassisk amerikansk grotesk med tyngde. Troværdig og direkte.", draftAs: "Hanken Grotesk", buy: "Medium og Bold" },
  { name: "GT Walsheim", foundry: "Grilli Type", shop: "https://www.grillitype.com/typeface/gt-walsheim", kind: "grotesk", feel: "Rund og legende. Familier, børn, fritid, mad.", draftAs: "DM Sans", buy: "Medium og Bold" },
  { name: "GT Sectra", foundry: "Grilli Type", shop: "https://www.grillitype.com/typeface/gt-sectra", kind: "serif", feel: "Skarp, kalligrafisk serif med kant. Kultur, historie, skoler med stolthed.", draftAs: "Fraunces", buy: "Medium" },
  { name: "ABC Diatype", foundry: "Dinamo", shop: "https://abcdinamo.com/typefaces/diatype", kind: "grotesk", feel: "Saglig og præcis grotesk. Tech, rådgivning, moderne erhverv.", draftAs: "Inter", buy: "Medium og Bold" },
  { name: "ABC Favorit", foundry: "Dinamo", shop: "https://abcdinamo.com/typefaces/favorit", kind: "grotesk", feel: "Lidt skæv og personlig grotesk. Kreative, unge, kaffebarer.", draftAs: "DM Sans", buy: "Medium og Bold" },
  { name: "Graphik", foundry: "Commercial Type", shop: "https://commercialtype.com/catalog/graphik", kind: "grotesk", feel: "Diskret, velbygget grotesk. Professionelt uden at råbe.", draftAs: "Inter", buy: "Medium og Semibold" },
  { name: "Canela", foundry: "Commercial Type", shop: "https://commercialtype.com/catalog/canela", kind: "serif", feel: "Blød, luksuriøs serif. Hoteller, vin, wellness, bryllupper.", draftAs: "Fraunces", buy: "Light og Regular" },
  { name: "Tiempos Headline", foundry: "Klim Type Foundry", shop: "https://klim.co.nz/retail-fonts/tiempos-headline/", kind: "serif", feel: "Avisens tyngde og troværdighed. Advokater, medier, institutioner.", draftAs: "Source Serif 4", buy: "Medium og Semibold" },
  { name: "Domaine Display", foundry: "Klim Type Foundry", shop: "https://klim.co.nz/retail-fonts/domaine-display/", kind: "serif", feel: "Høj kontrast og drama. Premium mad, mode, ejendomme.", draftAs: "Fraunces", buy: "Medium og Bold" },
  { name: "Founders Grotesk", foundry: "Klim Type Foundry", shop: "https://klim.co.nz/retail-fonts/founders-grotesk/", kind: "grotesk", feel: "Klassisk britisk grotesk med karakter. Håndværk, design, butikker.", draftAs: "Hanken Grotesk", buy: "Medium og Semibold" },
  { name: "National 2", foundry: "Klim Type Foundry", shop: "https://klim.co.nz/retail-fonts/national-2/", kind: "grotesk", feel: "Varm, menneskelig grotesk. Sundhed, uddannelse, kommuner.", draftAs: "Manrope", buy: "Medium og Bold" },
];

export const premiumFont = (name?: string) => PREMIUM_FONTS.find((f) => f.name === name);

/** Two family names for the same font ("AtypDisplay" from a file name and "Atyp Display"). */
export const sameFamily = (a: string, b: string) => a.replace(/[^a-z0-9]/gi, "").toLowerCase() === b.replace(/[^a-z0-9]/gi, "").toLowerCase();

/** The catalog for nextviewAI's system prompt. */
export const premiumCatalog = () => PREMIUM_FONTS.map((f) => `- ${f.name} (${f.foundry}, ${f.kind}): ${f.feel} Udkast med ${f.draftAs}.`).join("\n");
