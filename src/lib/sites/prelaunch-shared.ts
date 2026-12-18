import type { SiteContent } from "./content";

/*
 * "Klar til udgivelse" - the parts both the server (lib/sites/prelaunch.ts) and
 * the editor need: what a review holds, the launch checklist, and how a page's
 * texts are found and a suggestion put in. A suggestion is only ever put in
 * where the page still has the exact old wording, so the team's own edits are
 * never written over.
 */

export type PrelaunchLevel = "skal" | "boer" | "ide";
export type PrelaunchArea = "seo" | "tekst" | "produkt" | "teknik";

export type PrelaunchItem = {
  /** Stable for the same finding, so a tick survives a new review. */
  key: string;
  level: PrelaunchLevel;
  area: PrelaunchArea;
  title: string;
  why: string;
  /** The page's slug ("" = the front page); null = the whole site. */
  page: string | null;
  /** A new wording for a text on the page: put in only where the page still says `old`. */
  fix?: { old: string; new: string } | null;
};

export type LaunchCheck = { key: string; title: string; how: string; auto: boolean | null };

export type PrelaunchResult = {
  pages: number;
  summary: string;
  items: PrelaunchItem[];
  /** What Arpo could see itself for the checklist, at the time of the review: true/false, null = only a person can tell. */
  auto: Record<string, boolean | null>;
};

export type PrelaunchTicks = Record<string, { by: string; at: string; skipped?: boolean }>;

export type PrelaunchView = {
  run: { id: string; status: string; error: string | null; result: PrelaunchResult | null; costUsd: number; createdByName: string | null; createdAt: string; finishedAt: string | null } | null;
  ticks: PrelaunchTicks;
};

/** The launch checklist. `auto` facts come from the latest review; the rest is ticked by the team. */
export const LAUNCH_CHECKS: { key: string; title: string; how: string }[] = [
  { key: "domaene", title: "Domænet er sat på siden", how: "Under Udgivelse: domænet skal stå i indholdet, og DNS skal pege på siden, før den flyttes." },
  { key: "flyt", title: "Gamle adresser sendes videre", how: "Under Flytning og lancering: alle sider fra den gamle hjemmeside, der har besøg eller links, skal have en ny adresse at sende til." },
  { key: "placeringer", title: "Placeringer gemt før lanceringen", how: "Under SEO og måling: Mål nu, så vi kan se før og efter." },
  { key: "searchconsole", title: "Search Console forbundet gennem Arpo", how: "Under SEO og måling: verifikationskoden og Arpos adgang." },
  { key: "sitemap", title: "Sitemap sendt i Search Console", how: "Efter udgivelsen: indsend /sitemap.xml under Sitemaps i Search Console." },
  { key: "bing", title: "Bing Webmaster Tools", how: "Bing-koden under SEO og måling, eller importér fra Search Console hos Bing." },
  { key: "indexnow", title: "IndexNow klar", how: "Arpo giver Bing og andre besked, når siden er udgivet." },
  { key: "virksomhedsprofil", title: "Google Virksomhedsprofil peger på den nye side", how: "Ret webadressen i profilen, hvis den ændrer sig, og tjek åbningstider og telefon." },
  { key: "formularer", title: "Formularerne er prøvet", how: "Send en test fra hver formular og se, at den kommer frem." },
  { key: "politik", title: "Cookie- og privatlivspolitik", how: "Politikken skal kunne findes fra alle sider." },
  { key: "afsender", title: "CVR og kontakt står på siden", how: "CVR, adresse, telefon og e-mail i bunden eller på kontaktsiden." },
  { key: "deling", title: "Delebilleder på alle sider", how: "Det billede, der vises, når en side deles på Facebook, LinkedIn eller i en besked." },
  { key: "mobil", title: "Gennemgået på en rigtig telefon", how: "Klik hele siden igennem på iPhone og Android: menu, knapper, film og formularer." },
  { key: "hastighed", title: "Hastighed målt", how: "PageSpeed på forsiden og en tung underside lige efter udgivelsen." },
  { key: "404", title: "404-siden hjælper videre", how: "En adresse, der ikke findes, viser en side med vej videre." },
  { key: "backup", title: "Backup før flytning", how: "Gem en kopi af den gamle hjemmeside, før domænet flyttes." },
];

/** Keys of a block that are never text a visitor reads (addresses, kinds, settings). */
const NOT_TEXT = /^(type|variant|src|href|url|link|links|image|images|poster|icon|id|key|anchor|kind|layout|style|color|colors|bg|background|tone|align|video|film|embed|map|tour|lang|slug|to|from|form|module|reel|marks|logo|logos|file|font|fonts|width|height|size|mode|theme|ratio|crop|focus|position|template|tags|visual|videoHd|phone|email|linkedin|alt)$/i;

export type TextSpot = { path: (string | number)[]; text: string };

/** Every text a visitor reads in a page's blocks, with where it sits. */
export function textsOf(blocks: unknown[]): TextSpot[] {
  const out: TextSpot[] = [];
  const walk = (v: unknown, path: (string | number)[]) => {
    if (typeof v === "string") {
      const t = v.trim();
      if (t.length >= 3 && !/^(\/|https?:|#|mailto:|tel:)/.test(t)) out.push({ path, text: v });
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!NOT_TEXT.test(k)) walk(x, [...path, k]);
  };
  blocks.forEach((b, i) => walk(b, [i]));
  return out;
}

const count = (hay: string, needle: string) => (needle ? hay.split(needle).length - 1 : 0);

/** Where the old wording stands on the page - only when it stands there exactly once, so nothing else is changed. */
export function findOnce(c: SiteContent, slug: string, old: string): TextSpot | null {
  const page = c.pages.find((p) => p.slug === slug);
  if (!page || !old.trim()) return null;
  const spots = textsOf(page.blocks).filter((s) => s.text.includes(old));
  return spots.length === 1 && count(spots[0].text, old) === 1 ? spots[0] : null;
}

/** Puts the suggestion in, in place of the old wording - false (and nothing changed) when the page no longer says it. */
export function applyFix(c: SiteContent, slug: string, fix: { old: string; new: string }): boolean {
  const spot = findOnce(c, slug, fix.old);
  if (!spot) return false;
  const page = c.pages.find((p) => p.slug === slug)!;
  let host: unknown = page.blocks;
  for (const k of spot.path.slice(0, -1)) host = (host as Record<string | number, unknown>)[k];
  const last = spot.path[spot.path.length - 1];
  const obj = host as Record<string | number, unknown>;
  if (typeof obj[last] !== "string") return false;
  obj[last] = (obj[last] as string).replace(fix.old, () => fix.new);
  return true;
}

/** Which block on the page holds the old wording (for "Vis på siden"). */
export const blockOf = (c: SiteContent, slug: string, old: string) => {
  const spot = findOnce(c, slug, old);
  return spot ? Number(spot.path[0]) : undefined;
};

/** A short, stable key for a finding. */
export function itemKey(...parts: (string | null | undefined)[]): string {
  const s = parts.map((p) => (p ?? "").toLowerCase().replace(/\s+/g, " ").trim()).join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `k${(h >>> 0).toString(36)}`;
}

/**
 * The block a finding is about, so "Vis på siden" opens and shows it: the suggestion's old wording, else a text the
 * finding quotes ("500 kr."), else a link it names (/kontakt) - the first block on the page that has it.
 */
export function locate(c: SiteContent, i: Pick<PrelaunchItem, "page" | "fix" | "why" | "title">): number | undefined {
  if (i.page == null) return undefined;
  const page = c.pages.find((p) => p.slug === i.page);
  if (!page) return undefined;
  if (i.fix) {
    const b = blockOf(c, i.page, i.fix.old);
    if (b !== undefined) return b;
  }
  const said = `${i.title} ${i.why}`;
  const quoted = [...said.matchAll(/["»“]([^"«”]{3,120})["«”]/g)].map((m) => m[1].replace(/…$/, "").trim());
  const links = [...i.why.matchAll(/(?:^|\s)(\/[a-z0-9æøå\-/]*[a-z0-9æøå])(?=[\s,.]|$)/gi)].map((m) => m[1]).filter((l) => l !== `/${i.page}`);
  const json = page.blocks.map((b) => JSON.stringify(b));
  for (const q of quoted) {
    const n = json.findIndex((s) => s.includes(JSON.stringify(q).slice(1, -1)));
    if (n >= 0) return n;
  }
  for (const l of links) {
    const n = json.findIndex((s) => s.includes(`"${l}"`) || s.includes(`"${l}#`) || s.includes(`"${l}?`) || s.includes(`(${l})`));
    if (n >= 0) return n;
  }
  return undefined;
}
