import type { SiteContent, SitePage } from "./content";
import type { Strategy } from "./strategy";

/*
 * The SEO check in the Website-builder's "Google og måling" stage: what Google
 * and AI answers see of each page (title, description, address, the page's
 * one heading), the customer's search words held up against the pages, and
 * the business facts structured data is made from. Red stops the stage
 * (two pages with the same title or description, a page with none); yellow
 * is advice. Sitemap, robots.txt, llms.txt, canonical and structured data
 * are always made by the engine and need nothing here. Pure code.
 */

export type SeoFinding = { level: "red" | "yellow"; text: string; page?: string };

export const TITLE_GOOD: [number, number] = [20, 60];
export const DESC_GOOD: [number, number] = [110, 160];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const where = (p: SitePage) => (p.slug ? `/${p.slug}` : "Forsiden");

/** All the words a visitor (and Google) reads on a page, lowercased. */
export function pageText(p: SitePage): string {
  const out: string[] = [p.title, p.description];
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string") {
      if (!["type", "variant", "tone", "src", "href", "url", "anchor", "icon", "date"].includes(key)) out.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(p.blocks);
  return norm(out.join(" ").replace(/\*/g, ""));
}

/** The page's one big heading (the first block's title when it is an opening). */
/**
 * The block that opens a page with its H1: an opening, the contact page's own opening (contact, variant "page"), or a
 * skin's own opening section (template "…Hero", e.g. drHero on nextview360.dk, which renders the title as the H1).
 */
const opens = (b: SitePage["blocks"][number] | undefined) =>
  b?.type === "hero" || (b?.type === "contact" && b.variant === "page") || (b?.type === "section" && typeof b.template === "string" && /Hero$/.test(b.template) && Boolean(b.title));
export const headingOf = (p: SitePage) => (opens(p.blocks[0]) ? String(p.blocks[0].title ?? "").replace(/\*/g, "") : "");

/** For each search word: the pages that have it in the title, the heading or anywhere. */
export function keywordCoverage(c: SiteContent, keywords: string[]) {
  return keywords
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => {
      const kw = norm(k);
      const inTitle = c.pages.filter((p) => norm(p.title).includes(kw)).map(where);
      const inHeading = c.pages.filter((p) => norm(headingOf(p)).includes(kw)).map(where);
      const anywhere = c.pages.filter((p) => pageText(p).includes(kw)).map(where);
      return { keyword: k, inTitle, inHeading, anywhere };
    });
}

/**
 * Campaign and landing pages that Google can still see: pages without the menu ("Landingsside uden menu"), the landing
 * page built for an ad campaign when it isn't in the menu, and numbered copies of a page ("-2", "-3") outside the menu. Those
 * are written for one ad and only compete with the real pages in Google, so they must be hidden (noindex).
 */
export function openLandings(c: SiteContent, s: Pick<Strategy, "campaigns">): SitePage[] {
  const pages = c.pages ?? [];
  const slugs = new Set(pages.map((p) => p.slug));
  const targets = new Set<string>();
  for (const k of s.campaigns ?? []) {
    // Only the landing page built for the campaign - a campaign may also send to a real page Google should see.
    if (k.landing) targets.add(k.landing);
  }
  return pages.filter((p) => {
    if (!p.slug || p.noindex || p.nav) return false;
    const copy = /-\d+$/.test(p.slug) && slugs.has(p.slug.replace(/-\d+$/, ""));
    return Boolean(p.bare) || targets.has(p.slug) || copy;
  });
}

export function seoCheck(c: SiteContent, s: Strategy): SeoFinding[] {
  const out: SeoFinding[] = [];
  // Pages hidden from Google (and campaign pages that are about to be) aren't checked as Google pages - only that
  // they are hidden. A landing page is written for one ad, so its title, H1 and likeness to other pages don't matter.
  const landings = openLandings(c, s);
  const pages = (c.pages ?? []).filter((p) => !p.noindex && !landings.includes(p));
  const byTitle = new Map<string, SitePage[]>();
  const byDesc = new Map<string, SitePage[]>();
  for (const p of pages) {
    const t = norm(p.title ?? "");
    const d = norm(p.description ?? "");
    if (!t) out.push({ level: "red", text: `${where(p)} har ingen titel`, page: p.slug });
    else byTitle.set(t, [...(byTitle.get(t) ?? []), p]);
    if (d.length < 50) out.push({ level: "red", text: `${where(p)} mangler en beskrivelse til Google (mindst 50 tegn)`, page: p.slug });
    else byDesc.set(d, [...(byDesc.get(d) ?? []), p]);
    if (t && (t.length < TITLE_GOOD[0] || t.length > TITLE_GOOD[1])) out.push({ level: "yellow", text: `Titlen på ${where(p)} er ${t.length} tegn (bedst ${TITLE_GOOD[0]}-${TITLE_GOOD[1]})`, page: p.slug });
    if (d.length >= 50 && (d.length < DESC_GOOD[0] || d.length > DESC_GOOD[1])) out.push({ level: "yellow", text: `Beskrivelsen på ${where(p)} er ${d.length} tegn (bedst ${DESC_GOOD[0]}-${DESC_GOOD[1]})`, page: p.slug });
    if (!opens(p.blocks[0])) out.push({ level: "yellow", text: `${where(p)} starter ikke med en åbning, så den har ingen hovedoverskrift (H1)`, page: p.slug });
  }
  for (const p of landings) out.push({ level: "red", text: `Kampagnesiden ${where(p)} kan ses af Google. Skjul den for Google`, page: p.slug });
  for (const group of byTitle.values()) if (group.length > 1) out.push({ level: "red", text: `Samme titel på ${group.map(where).join(", ")}`, page: group[1].slug });
  for (const group of byDesc.values()) if (group.length > 1) out.push({ level: "red", text: `Samme beskrivelse på ${group.map(where).join(", ")}`, page: group[1].slug });

  for (const k of keywordCoverage(c, s.keywords)) {
    if (!k.anywhere.length) out.push({ level: "yellow", text: `Søgeordet "${k.keyword}" står ikke på nogen side` });
    else if (!k.inTitle.length) out.push({ level: "yellow", text: `Søgeordet "${k.keyword}" står ikke i nogen sidetitel` });
  }
  if (!s.keywords.length) out.push({ level: "yellow", text: "Der er ingen søgeord i strategien at måle siderne op imod" });

  const b = c.business;
  if (!b.kind || b.kind === "LocalBusiness") out.push({ level: "yellow", text: "Virksomhedstypen er den generelle LocalBusiness. Vælg den rigtige, så Google forstår siden" });
  if (!b.address) out.push({ level: "yellow", text: "Der er ingen adresse. Den bruges i bunden, i strukturerede data og til lokale søgninger" });
  if (!b.phone) out.push({ level: "yellow", text: "Der er intet telefonnummer" });
  if (!b.logo) out.push({ level: "yellow", text: "Der er intet logo" });
  if (!(b.social ?? []).length) out.push({ level: "yellow", text: "Ingen profiler (Facebook, LinkedIn, Google). De kobler siden til virksomheden i Google og AI-svar" });
  if (!(b.facts ?? []).length) out.push({ level: "yellow", text: "Ingen fakta til AI-svar (priser, tal, år). De står i llms.txt, som AI-tjenester læser" });
  return out.sort((x, y) => (x.level === y.level ? 0 : x.level === "red" ? -1 : 1));
}

/** schema.org types the engine's sites use most (any other can be typed). */
export const SCHEMA_KINDS: [string, string][] = [
  ["LocalBusiness", "Lokal virksomhed (generel)"],
  ["LegalService", "Advokat"],
  ["School", "Skole, efterskole"],
  ["Restaurant", "Restaurant"],
  ["CafeOrCoffeeShop", "Café"],
  ["Hotel", "Hotel"],
  ["Campground", "Camping"],
  ["ExerciseGym", "Fitness"],
  ["MedicalClinic", "Klinik"],
  ["Dentist", "Tandlæge"],
  ["Store", "Butik"],
  ["HomeAndConstructionBusiness", "Håndværker"],
  ["RealEstateAgent", "Ejendomsmægler"],
  ["AutoDealer", "Bilforhandler"],
  ["ProfessionalService", "Rådgivning og service"],
];

/** The tags a site can have, their format and what they are. Loaded only after consent (site-engine Consent.astro). */
export const TAGS: { key: "ga4" | "googleAds" | "metaPixel" | "linkedin" | "googleVerification" | "bingVerification"; name: string; example: string; re: RegExp; about: string }[] = [
  { key: "ga4", name: "Google Analytics 4", example: "G-XXXXXXXXXX", re: /^G-[A-Z0-9]{4,12}$/, about: "Måle-id fra Analytics. Indlæses kun, når den besøgende har sagt ja." },
  { key: "googleAds", name: "Google Ads", example: "AW-123456789", re: /^AW-\d{6,12}$/, about: "Konverterings-id. Henvendelser tælles som konverteringer efter samtykke." },
  { key: "metaPixel", name: "Meta Pixel", example: "123456789012345", re: /^\d{8,20}$/, about: "Pixel-id fra Meta Business. Kun efter samtykke." },
  { key: "linkedin", name: "LinkedIn Insight", example: "1234567", re: /^\d{4,12}$/, about: "Partner-id fra LinkedIn Campaign Manager. Kun efter samtykke." },
  { key: "googleVerification", name: "Google Search Console", example: "indholdet af google-site-verification", re: /^[A-Za-z0-9_-]{20,80}$/, about: "Bekræfter ejerskab via et meta-tag. Intet script, ingen cookies." },
  { key: "bingVerification", name: "Bing Webmaster Tools", example: "32 tegn (msvalidate.01)", re: /^[A-Fa-f0-9]{32}$/, about: "Bekræfter ejerskab via et meta-tag. Intet script, ingen cookies." },
];
