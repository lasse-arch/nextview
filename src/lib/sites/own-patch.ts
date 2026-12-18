/*
 * Changes to nextview360.dk's content made in development, offered in the Website-builder as a new version laid on
 * top of the content as it is now (the draft, if there is one) - so what the team has written in Arpo stays. Each has
 * a tag; a version saved from it carries the tag in its note, so it is offered once. Plain functions on the content
 * (no database), so the engine's own file can be brought along the same way.
 *
 * The team edits the texts in the builder (December 2026), so a patch never replaces a text they may have changed:
 * it adds, moves or removes what it is about, sets pictures, films and links, and changes a text only where it still
 * has the old wording (compare first, else leave it). Never a whole page's blocks again. The whole content file
 * ("Hent den ind") only goes in on a site with no versions yet.
 *
 * Pictures and films the team chose themselves (uploaded, /site/u/..., or their own https links) are never replaced:
 * keepTeamMedia() puts them back after every patch, and a new phone film (reel) isn't laid over them. A new film or
 * picture from development gets a new file name - a file already on the site is never overwritten in place. The team
 * can skip a patch ("Spring over", Strategy.skippedPatches).
 */

import { SEO_BLOCKS, SEO_DESCRIPTION } from "./own-patch-seo";
import { HJ_BLOCKS, HJ_DESCRIPTION } from "./own-patch-hjemmeside";
import { REELS } from "./own-patch-reels";
import { DRONE_BLOCKS, DRONE_BLOCKS_C, DRONE_BLOCKS_D, DRONE_DESCRIPTION, DRONE_TITLE } from "./own-patch-drone";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);

export type OwnPatch = { tag: string; title: string; changes: string[]; apply: (content: Json) => Json };

/** A picture or film the team put in themselves: uploaded in Arpo (/site/u/...) or a link of their own (https://). */
const teamMedia = (v: unknown): v is string => typeof v === "string" && (v.startsWith("/site/u/") || /^https:\/\//i.test(v));
const MEDIA_KEYS = new Set(["src", "video", "videoHd", "poster"]);

/**
 * After a patch: every picture and film the team chose themselves is put back where the patch replaced it, so a
 * change from development never overwrites the team's own media (December 2026, after a patch replaced their film).
 * Only where the same block is still in the same place (same page, same kind of block) - a block the patch removed
 * stays removed. Returns how many were kept.
 */
export function keepTeamMedia(before: Json, after: Json): number {
  let kept = 0;
  const pageOk = (path: (string | number)[]) => {
    if (path[0] !== "pages") return true;
    const [pi, bi] = [Number(path[1]), Number(path[3])];
    const pb = (before.pages as Json[] | undefined)?.[pi];
    const pa = (after.pages as Json[] | undefined)?.[pi];
    if (!isObj(pb) || !isObj(pa) || pb.slug !== pa.slug) return false;
    if (path[2] !== "blocks" || Number.isNaN(bi)) return true;
    const bb = (pb.blocks as Json[] | undefined)?.[bi];
    const ba = (pa.blocks as Json[] | undefined)?.[bi];
    return isObj(bb) && isObj(ba) && bb.type === ba.type && bb.template === ba.template;
  };
  const at = (root: unknown, path: (string | number)[]) => path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string | number, unknown>)[k] : undefined), root);
  const walk = (v: unknown, path: (string | number)[]) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, [...path, i]));
    if (!isObj(v)) return;
    // A film in a phone (reel) is shown instead of the picture/film: not laid over one the team chose themselves.
    const own = teamMedia(v.video) || (isObj(v.image) && teamMedia(v.image.src));
    const host = at(after, path);
    if (own && !v.reel && isObj(host) && host.reel && pageOk(path)) {
      delete host.reel;
      kept++;
    }
    for (const [k, x] of Object.entries(v)) {
      if (MEDIA_KEYS.has(k) && teamMedia(x)) {
        const host = at(after, path);
        if (isObj(host) && host[k] !== x && pageOk(path)) {
          host[k] = x;
          kept++;
        }
      } else walk(x, [...path, k]);
    }
  };
  walk(before, []);
  return kept;
}

/** A heading without the full stop at the end (not "..." and not "?"/"!"), with any *emphasis* kept. */
const noStop = (t: unknown) => (typeof t === "string" ? t.replace(/(?<!\.)\.(\*?)\s*$/, "$1").trimEnd() : t);
const PRICES = /^\/priser\/?$/;

/** The approved front page (December 2026): the logo band, the bands, no small lines, no price page. */
const frontPage2026: OwnPatch = {
  tag: "forside-2026-12",
  title: "Den nye forside",
  changes: [
    "Overskrifterne uden punktum (sloganet øverst beholder sit)",
    "Teksten under overskriften i toppen og under filmen fjernes, og de små linjer og indledninger under overskrifterne",
    "Kundebåndet bliver logobåndet, som I vælger logoerne til i blokken",
    "Holdet kommer før spørgsmålene",
    "\"Skal vi tage en uforpligtende snak?\" og kontaktformularen fjernes fra forsiden",
    "Siden Priser slettes, linket i bunden fjernes, og /priser sender videre til forsiden",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const home = pages.find((p) => p.slug === "");
    if (home && Array.isArray(home.blocks)) {
      let blocks = (home.blocks as Json[]).filter((b) => b.type !== "cta" && b.type !== "contact");
      blocks = blocks.map((b) => {
        const out: Json = { ...b };
        delete out.eyebrow;
        if (b.type === "hero") {
          delete out.lead;
          if (b.variant === "showcase") delete out.note;
          return out;
        }
        if (b.type === "section" && b.template === "customers") {
          delete out.title;
          out.variant = "logos";
          return out;
        }
        if (b.type === "section" && b.template === "teamIntro") return { ...out, title: noStop(b.title) };
        delete out.lead;
        out.title = noStop(b.title);
        if (b.type === "section" && b.template === "branchTabs" && typeof out.title === "string") out.title = out.title.replace(/^(Én tour)[.,]\s*Bygget til jeres hverdag$/i, "$1 *bygget til jeres hverdag*");
        return out;
      });
      // The team before the questions.
      const team = blocks.findIndex((b) => b.type === "section" && b.template === "teamIntro");
      const faq = blocks.findIndex((b) => b.type === "faq");
      if (team > faq && faq >= 0) blocks.splice(faq, 0, ...blocks.splice(team, 1));
      home.blocks = blocks;
    }
    // No price page: gone, its links gone, and the old address leads to the front page.
    c.pages = pages.filter((p) => !(typeof p.slug === "string" && PRICES.test(`/${p.slug}`)));
    const strip = (v: unknown): unknown => {
      if (Array.isArray(v))
        return v
          .filter((x) => !(isObj(x) && typeof x.href === "string" && PRICES.test(x.href)) && !(typeof x === "string" && /^\/priser\s*\|/.test(x)))
          .map(strip);
      if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)]));
      return v;
    };
    const stripped = strip(c) as Json;
    const redirects = (Array.isArray(stripped.redirects) ? (stripped.redirects as Json[]) : []).map((r) => (typeof r.to === "string" && PRICES.test(r.to) ? { ...r, to: "/" } : r));
    if (!redirects.some((r) => typeof r.from === "string" && PRICES.test(r.from))) redirects.push({ from: "/priser", to: "/" });
    stripped.redirects = redirects;
    return stripped;
  },
};

/** "Jeres branche?" (December 2026): the branch tabs say they are examples, a sixth tab for the branch not on the list, and our own tour addresses. */
const BRANCH_PILL = "Fem eksempler ud af mange. **Vi laver løsninger til alle brancher.**";
const YOUR_BRANCH = {
  icon: "plus",
  title: "Jeres branche?",
  label: "Bliv first mover",
  kicker: "Jeres branche",
  heading: "Bliv den første i jeres branche med en tour",
  text: "Er jeres branche ikke på listen, er det en fordel. Så er det jer, kunderne husker, når de har gået rundt hjemmefra. Vi bygger touren til jeres hverdag, ligesom vi har gjort for skoler, campingpladser og showrooms.",
  actions: [
    { label: "Book et møde", href: "/kontakt" },
    { label: "Se alle cases", href: "/cases" },
  ],
  visual: "jeres",
};
/** Old explore links whose tour is published on tour.nextview360.dk (the rest stay until their tour is moved). */
const OWN_TOURS: [RegExp, string][] = [
  [/^https:\/\/explore\.nextview360\.dk\/(da\/)?tour\/halvorsmindeefterskole\/?$/, "https://tour.nextview360.dk/halvorsminde-efterskole-og-halvor-fri-fagskole"],
  [/^https:\/\/explore\.nextview360\.dk\/(da\/)?tour\/fitnessunitedrisskov\/?$/, "https://tour.nextview360.dk/fitness-united-risskov"],
  [/^https:\/\/explore\.nextview360\.dk\/(da\/)?tour\/mikmikaalborg\/?$/, "https://tour.nextview360.dk/mik-mik-thai-food-aps"],
];
const yourBranch2026: OwnPatch = {
  tag: "brancher-2026-12",
  title: "Jeres branche?",
  changes: [
    "Under \"Én tour bygget til jeres hverdag\": \"Fem eksempler ud af mange. Vi laver løsninger til alle brancher.\"",
    "En sjette fane, \"Jeres branche? Bliv first mover\", med \"Bliv den første i jeres branche med en tour\", Book et møde og Se alle cases",
    "Logobåndet viser logoerne i deres egne farver (kan slås fra i blokken)",
    "Halvorsminde, Fitness United Risskov og Mik Mik linker til deres tour på tour.nextview360.dk i stedet for de gamle explore-links",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const home = pages.find((p) => p.slug === "");
    const tabs = home && Array.isArray(home.blocks) ? (home.blocks as Json[]).find((b) => b.type === "section" && b.template === "branchTabs") : undefined;
    if (tabs) {
      if (!tabs.lead) tabs.lead = BRANCH_PILL;
      const items = Array.isArray(tabs.items) ? (tabs.items as Json[]) : [];
      if (!items.some((i) => i.visual === "jeres") && items.length < 12) tabs.items = [...items, structuredClone(YOUR_BRANCH)];
    }
    // The logo band in colour.
    const band = home && Array.isArray(home.blocks) ? (home.blocks as Json[]).find((b) => b.type === "section" && b.template === "customers" && typeof b.variant === "string" && b.variant.split(/\s+/).includes("logos")) : undefined;
    if (band && !(band.variant as string).split(/\s+/).includes("farver")) band.variant = `${band.variant} farver`;
    const relink = (v: unknown): unknown => {
      if (typeof v === "string") return OWN_TOURS.find(([re]) => re.test(v))?.[1] ?? v;
      if (Array.isArray(v)) return v.map(relink);
      if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, relink(x)]));
      return v;
    };
    return relink(c) as Json;
  },
};

const fonts2026: OwnPatch = {
  tag: "skrift-2026-12",
  title: "Brødtekst i Inter",
  changes: [
    "Brødteksten skifter fra Plus Jakarta Sans til Inter (overskrifterne er uændrede)",
    "Overskrifterne i fanerne under \"Én tour bygget til jeres hverdag\" mister punktummet til sidst",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const themes = isObj(c.themes) ? (c.themes as Json) : undefined;
    const theme = themes && typeof c.theme === "string" && isObj(themes[c.theme]) ? (themes[c.theme] as Json) : undefined;
    if (theme && isObj(theme.fonts)) (theme.fonts as Json).body = "Inter";
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const home = pages.find((p) => p.slug === "");
    const tabs = home && Array.isArray(home.blocks) ? (home.blocks as Json[]).find((b) => b.type === "section" && b.template === "branchTabs") : undefined;
    for (const item of tabs && Array.isArray(tabs.items) ? (tabs.items as Json[]) : []) {
      if (typeof item.heading === "string") item.heading = item.heading.replace(/\.\s*$/, "");
    }
    return c;
  },
};

const atyp2026: OwnPatch = {
  tag: "atyp-2026-12",
  title: "Overskrifter i Atyp Display",
  changes: [
    "Atyp Display (købt med weblicens hos Suitcase Type Foundry) bliver en af sidens egne skrifter, med vægtene Semibold og Bold",
    "Overskrifterne skifter fra Plus Jakarta Sans til Atyp Display, brødteksten er stadig Inter",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const own = Array.isArray(c.ownFonts) ? (c.ownFonts as Json[]).filter((f) => f.family !== "Atyp Display") : [];
    c.ownFonts = [
      ...own,
      { family: "Atyp Display", files: [{ weight: 600, src: "/site/fonts/atyp-display-semibold.woff2" }, { weight: 700, src: "/site/fonts/atyp-display-bold.woff2" }], shop: "https://www.suitcasetype.com/fonts/atyp" },
    ];
    const themes = isObj(c.themes) ? (c.themes as Json) : undefined;
    const theme = themes && typeof c.theme === "string" && isObj(themes[c.theme]) ? (themes[c.theme] as Json) : undefined;
    if (theme && isObj(theme.fonts)) {
      (theme.fonts as Json).heading = "Atyp Display";
      if (typeof theme.note === "string" && /Plus Jakarta/.test(theme.note)) theme.note = "Det nuværende design: mørk navy, hvidt, Atyp Display i overskrifterne og Inter i brødteksten.";
    }
    return c;
  },
};

/** The new SEO og AI-synlighed page: its blocks replaced by the approved design. */
const seo2026: OwnPatch = {
  tag: "seo-2026-12",
  title: "Den nye side om SEO og AI-synlighed",
  changes: [
    "Siden SEO og AI-synlighed får det nye design: toppen \"Folk skal finde jer, før de kan se jer.\", de tre ting Google kigger efter, side 2, AI-svar, scorer, Det tager vi os af, holdet og SEO med touren",
    "Sidens gamle blokke (også spørgsmålene og afslutningen) erstattes af de nye",
    "Beskrivelsen til Google opdateres",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "seo");
    if (page) {
      page.blocks = structuredClone(SEO_BLOCKS);
      page.description = SEO_DESCRIPTION;
    }
    return c;
  },
};

/** The SEO page without the "Eksempel" captions. */
const seoNoExample2026: OwnPatch = {
  tag: "seo-eksempel-2026-12",
  title: "SEO-siden uden \"Eksempel\"",
  changes: ["Ordet \"Eksempel\" under toppen og under scorerne på siden SEO og AI-synlighed fjernes"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "seo");
    for (const b of page && Array.isArray(page.blocks) ? (page.blocks as Json[]) : []) {
      if (b.template === "seoHero" && b.note === "Eksempel") delete b.note;
      if (b.template === "seoScore" && typeof b.note === "string") b.note = b.note.replace(/\s*Tallene her er et eksempel\.?/, "");
    }
    return c;
  },
};

const BRANCH_LINE = "Her er 5 eksempler på brancher.";
const branchLine2026: OwnPatch = {
  tag: "brancher-linje-2026-12",
  title: "Ny linje over brancherne",
  changes: [`Under "Én tour bygget til jeres hverdag" står der nu "${BRANCH_LINE}" i stedet for "Fem eksempler ud af mange. Vi laver løsninger til alle brancher."`],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const home = pages.find((p) => p.slug === "");
    const tabs = home && Array.isArray(home.blocks) ? (home.blocks as Json[]).find((b) => b.type === "section" && b.template === "branchTabs") : undefined;
    if (tabs && (!tabs.lead || tabs.lead === BRANCH_PILL)) tabs.lead = BRANCH_LINE;
    return c;
  },
};

/** The new Hjemmeside page: the website together with the processes behind it, in the SEO page's style. */
const hjemmeside2026: OwnPatch = {
  tag: "hjemmeside-2026-12",
  title: "Den nye side om hjemmesider",
  changes: [
    "Siden Hjemmeside får det nye design: toppen \"En hjemmeside, der sælger og letter hverdagen.\", to slags hjemmesider, processer med efterskole og butik, det gør forskellen, sådan bliver den til, hjemmeside og SEO, fra hjemmeside til system, holdet og touren",
    "Spørgsmålene og afslutningen nederst bliver, som de er",
    "Beskrivelsen til Google opdateres",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "hjemmeside");
    if (page) {
      const old = Array.isArray(page.blocks) ? (page.blocks as Json[]) : [];
      const keep = old.filter((b) => b.type === "faq" || b.type === "cta");
      const fresh = structuredClone(HJ_BLOCKS).filter((b) => b.type !== "faq" && b.type !== "cta");
      page.blocks = [...fresh, ...(keep.length ? keep : structuredClone(HJ_BLOCKS).filter((b) => b.type === "faq" || b.type === "cta"))];
      page.description = HJ_DESCRIPTION;
    }
    return c;
  },
};

/** "Nextview360 tour" is the front page: the old page goes, its menu item points at the front page, links follow and the old address is sent on. */
const tourIsFront2026: OwnPatch = {
  tag: "tour-forside-2026-12",
  title: "Nextview360 tour er forsiden",
  changes: [
    "Siden Virtuel rundvisning (/virtuel-rundvisning) fjernes",
    "\"Nextview360 tour\" i menuen og i bunden fører til forsiden",
    "Links til den gamle side fører til forsiden, og links til dens eksempler fører til Cases",
    "Den gamle adresse sendes videre til forsiden, så gamle links og Google stadig lander rigtigt",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const old = pages.find((p) => p.slug === "virtuel-rundvisning");
    const home = pages.find((p) => p.slug === "");
    if (home && !home.nav) home.nav = old?.nav ?? { label: "Nextview360 tour", order: 1 };
    const relink = (v: unknown): unknown => {
      if (v === "/virtuel-rundvisning#eksempler") return "/cases";
      if (v === "/virtuel-rundvisning") return "/";
      if (typeof v === "string" && v.startsWith("/virtuel-rundvisning | ")) return undefined;
      if (Array.isArray(v)) return v.map(relink).filter((x) => x !== undefined);
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, relink(x)]));
      return v;
    };
    // The moving list keeps its own "from" addresses; only where they point changes.
    const redirects = (Array.isArray(c.redirects) ? (c.redirects as Json[]) : []).map((r): Json => ({ ...r, to: relink(r.to) }));
    const out = relink({ ...c, redirects: [], pages: pages.filter((p) => p.slug !== "virtuel-rundvisning") }) as Json;
    out.redirects = redirects;
    if (!redirects.some((r) => r.from === "/virtuel-rundvisning")) out.redirects = [...redirects, { from: "/virtuel-rundvisning", to: "/" }];
    return out;
  },
};

/** Newest last. */
/** "Sådan bliver den til" on the Hjemmeside page: three of the step texts in our own voice (only where they are still the old words). */
const HJ_STEP_TEXTS: [string, string][] = [
  ["Vi starter med jeres forretning og hverdagen bag den. Ikke med farver.", "Vi starter med at lytte. Hvad skal siden kunne, og hvad tager for lang tid i dag? Farverne kommer senere."],
  ["Vi bygger siden og kobler den sammen med de systemer, den skal tale med.", "Vi bygger siden selv og kobler den på de systemer, I allerede bruger. Har I en Nextview360 tour, kommer den med."],
  ["Siden går live, og I får tallene hver måned, så vi kan gøre den bedre.", "Siden går live, og hver måned får I tallene fra os med et par ord om, hvad vi gør bedre."],
];
const hjSteps2026: OwnPatch = {
  tag: "hjemmeside-trin-2026-12",
  title: "Nye tekster i \"Sådan bliver den til\"",
  changes: HJ_STEP_TEXTS.map(([a, b]) => `"${a}" bliver til "${b}"`),
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "hjemmeside");
    const steps = page && Array.isArray(page.blocks) ? (page.blocks as Json[]).find((b) => b.type === "section" && b.template === "hjSteps") : undefined;
    if (steps && Array.isArray(steps.items)) {
      for (const it of steps.items as Json[]) {
        const hit = HJ_STEP_TEXTS.find(([a]) => it.text === a);
        if (hit) it.text = hit[1];
      }
    }
    return c;
  },
};

const OM_LINKEDIN: Record<string, string> = {
  Gustav: "https://www.linkedin.com/in/gustav-enstr%C3%B6m-3836ba232/",
  Victor: "https://www.linkedin.com/in/victor-rasmussen-89a641178/",
  Lasse: "https://www.linkedin.com/in/lasse-sander-larsen-155124388/",
};
const OM_HERO: Json = {
  type: "section",
  template: "omHero",
  eyebrow: "Om os",
  title: "Vi viser jeres verden frem. *Online.*",
  lead: "Nextview360 er et hold i Aalborg, der selv optager, bygger og følger op. Når du ringer, taler du med en af os, der kender jeres sted.",
  actions: [
    { label: "Book et møde", href: "/kontakt" },
    { label: "Mød holdet", href: "#holdet" },
  ],
  items: [
    { label: "Her finder du os", title: "Danmarksgade 23", text: "9000 Aalborg" },
    { label: "Åbent", title: "Efter aftale", href: "https://www.google.com/maps/search/?api=1&query=Danmarksgade+23,+9000+Aalborg", kicker: "Find vej" },
  ],
};
const omOs2026: OwnPatch = {
  tag: "om-os-2026-12",
  title: "Ny Om os-side",
  changes: [
    "Ny top med jeres adresse: Danmarksgade 23, 9000 Aalborg (åbent efter aftale)",
    "Holdet som kort med knapper til at ringe, skrive og LinkedIn",
    "Tallene nederst på siden er taget af",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "om-os");
    if (!page || !Array.isArray(page.blocks)) return c;
    let blocks = page.blocks as Json[];
    if (blocks[0]?.type === "hero") blocks[0] = structuredClone(OM_HERO);
    else if (!blocks.some((b) => b.template === "omHero")) blocks.unshift(structuredClone(OM_HERO));
    const team = blocks.find((b) => b.type === "team");
    if (team) {
      team.variant = "contact";
      team.anchor = "holdet";
      team.title = "Menneskene bag Nextview360";
      delete team.intro;
      for (const p of Array.isArray(team.people) ? (team.people as Json[]) : []) {
        const li = OM_LINKEDIN[String(p.name ?? "").split(" ")[0]];
        if (li && !p.linkedin) p.linkedin = li;
      }
    }
    blocks = blocks.filter((b) => !(b.type === "section" && b.template === "numbers"));
    page.blocks = blocks;
    return c;
  },
};

const omOs2026b: OwnPatch = {
  tag: "om-os-2026-12b",
  title: "Om os: kortere og stærkere",
  changes: ['"Det, vi står for" er taget af', "Første linje i historien står stort"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "om-os");
    if (!page || !Array.isArray(page.blocks)) return c;
    page.blocks = (page.blocks as Json[]).filter((b) => !(b.type === "section" && b.template === "values"));
    const story = (page.blocks as Json[]).find((b) => b.type === "section" && b.template === "split");
    if (story) {
      const words = String(story.variant ?? "").split(/\s+/).filter(Boolean);
      if (!words.includes("big")) story.variant = [...words, "big"].join(" ");
    }
    return c;
  },
};

const omOs2026c: OwnPatch = {
  tag: "om-os-2026-12c",
  title: "Om os: billede i toppen",
  changes: ["Toppen får billedet af Lasse til en optagelse, indtil billedet af butiksvinduet er lagt op"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "om-os");
    const top = page && Array.isArray(page.blocks) ? (page.blocks as Json[]).find((b) => b.type === "section" && b.template === "omHero") : undefined;
    if (top && !top.image) top.image = { src: "/site/img/optagelse.webp", alt: "Lasse fra Nextview360 til en optagelse med 3D-kameraet" };
    return c;
  },
};

const omOs2026d: OwnPatch = {
  tag: "om-os-2026-12d",
  title: "Om os: kun adressen på billedet",
  changes: ["Det orange kort \"Åbent: Efter aftale\" på billedet i toppen er taget af, så kun adressen står tilbage"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const page = pages.find((p) => p.slug === "om-os");
    const top = page && Array.isArray(page.blocks) ? (page.blocks as Json[]).find((b) => b.type === "section" && b.template === "omHero") : undefined;
    if (top && Array.isArray(top.items)) top.items = (top.items as Json[]).filter((i) => !/^åben/i.test(String(i.label ?? "")));
    return c;
  },
};

/** Every link to the old contact page opens the Kontakt os pop-up instead (#kontakt). */
const toBox = (v: unknown): unknown => {
  if (v === "/kontakt" || v === "/kontakt/") return "#kontakt";
  if (Array.isArray(v)) return v.map(toBox).filter((x) => x !== "/kontakt | Kontakt");
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "redirects" ? x : toBox(x)]));
  return v;
};
const kontakt2026: OwnPatch = {
  tag: "kontakt-2026-12",
  title: "Kontakt os på alle sider",
  changes: [
    "Kontaktsiden er taget af, og /kontakt sender videre til forsiden, hvor Kontakt os åbner",
    "Alle knapper til kontaktsiden (fx Book et møde) åbner Kontakt os i et vindue på siden: Bliv ringet op, Ring selv eller Skriv til os",
    "De mørkeblå bånd med \"Skal vi tage en uforpligtende snak?\" nederst på siderne er taget af, for Kontakt os er altid én knap væk",
    "Knappen \"Få et uforpligtende tilbud\" i bunden er taget af",
  ],
  apply(input) {
    const c = toBox(structuredClone(input)) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    c.pages = pages
      .filter((p) => p.slug !== "kontakt")
      .map((p) => (Array.isArray(p.blocks) ? { ...p, blocks: (p.blocks as Json[]).filter((b) => b.type !== "cta") } : p));
    if (isObj(c.footer)) delete (c.footer as Json).cta;
    const redirects = Array.isArray(c.redirects) ? (c.redirects as Json[]) : [];
    if (!redirects.some((r) => String(r.from).replace(/\/+$/, "") === "/kontakt")) c.redirects = [...redirects, { from: "/kontakt", to: "/#kontakt" }];
    return c;
  },
};

/** "Nextview360 tour" is always written with a small t. */
const smallT = (v: unknown): unknown => {
  if (typeof v === "string") return v.replace(/Nextview360 Tour/g, "Nextview360 tour");
  if (Array.isArray(v)) return v.map(smallT);
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, smallT(x)]));
  return v;
};
const tourSmallT2026: OwnPatch = {
  tag: "tour-lille-t-2026-12",
  title: "Nextview360 tour med lille t",
  changes: ["\"Nextview360 Tour\" står som \"Nextview360 tour\" overalt på siden: menuen, knapperne, teksterne og SEO-titlerne"],
  apply(input) {
    return smallT(structuredClone(input)) as Json;
  },
};

/** The team block shows each person's photo with name and title under it, instead of three round faces. */
const ROLES: Record<string, string> = { gustav: "Sales Manager", victor: "Co-founder", lasse: "Co-founder" };
const teamCards2026: OwnPatch = {
  tag: "hold-kort-2026-12",
  title: "Holdet med navn og titel",
  changes: ["Blokken \"I taler med dem, der laver arbejdet\" viser Gustav, Victor og Lasse som tre billeder med navn og titel under, i stedet for de runde billeder", "Linjen \"Gustav, Victor og Lasse er klar til at hjælpe dig.\" er taget af, for navnene står nu ved billederne"],
  apply(input) {
    const c = structuredClone(input) as Json;
    for (const page of Array.isArray(c.pages) ? (c.pages as Json[]) : []) {
      for (const b of Array.isArray(page.blocks) ? (page.blocks as Json[]) : []) {
        if (b.type !== "section" || b.template !== "teamIntro" || !Array.isArray(b.images)) continue;
        for (const img of b.images as Json[]) {
          const who = String(img.src ?? "").match(/\/(gustav|victor|lasse)\.webp$/)?.[1];
          if (who && !img.caption) img.caption = ROLES[who];
        }
        if (/klar til at hjælpe/i.test(String(b.note ?? ""))) delete b.note;
      }
    }
    return c;
  },
};

/** Victor and Lasse are shown as Co-founder everywhere on the site. */
const toCofounder = (v: unknown): unknown => {
  if (typeof v === "string") return v.replace(/Sales & (Tech|Account) Manager/g, "Co-founder");
  if (Array.isArray(v)) return v.map(toCofounder);
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toCofounder(x)]));
  return v;
};
const cofounder2026: OwnPatch = {
  tag: "co-founder-2026-12",
  title: "Victor og Lasse som Co-founder",
  changes: ["Victor og Lasse står som Co-founder på hele siden (Om os, holdet og billedtekster) i stedet for Sales & Tech Manager og Sales & Account Manager"],
  apply(input) {
    return toCofounder(structuredClone(input)) as Json;
  },
};

/** "Vores arbejde" (/cases): the places as a varied grid to pick a kind in, tours opened over the page, and a map. */
const WORK_KINDS = ["Efterskoler", "Fitness", "Oplevelser", "Butikker og showrooms", "Restauranter", "Mindesteder", "Opbevaring"];
const workItem = (title: string, label: string, kicker: string, tags: string, text: string, src: string, href?: string, drone = false): Json => ({
  title,
  label,
  kicker,
  tags,
  text,
  image: { src, alt: `Nextview360 tour hos ${title}` },
  ...(href ? { href } : {}),
  ...(drone ? { value: "Drone" } : {}),
});
const WORK_ITEMS: Json[] = [
  workItem("Stidsholt Efterskole", "Efterskole, Sæby", "Tryghed", "Efterskoler", "Forældre bliver trygge, før de har besøgt skolen", "/site/img/st-drone.webp", "/cases/stidsholt-efterskole", true),
  workItem("Tolne Efterskole", "Efterskole, Tolne", "Tryghed", "Efterskoler", "Ro og tryghed for nye elever og forældre", "/site/img/t-tolne.webp"),
  workItem("Skyum Idrætsefterskole", "Idrætsefterskole", "Flere elever", "Efterskoler", "Næste rundvisningsaften ligger lige i touren", "/site/img/ft-skyum.webp", "https://tour.nextview360.dk/skyum-idraetsefterskole"),
  workItem("Halvorsminde Efterskole", "Efterskole og fri fagskole", "Flere elever", "Efterskoler", "Kommende elever finder deres værksted og værelse", "/site/img/t-halvorsminde.webp", "https://tour.nextview360.dk/halvorsminde-efterskole-og-halvor-fri-fagskole", true),
  workItem("Skovbegravelse Stensballegaard", "Skovbegravelsesplads, Horsens", "Tryghed", "Mindesteder", "Pårørende ser stedet i ro og mag", "/site/img/case-skov-clean.webp"),
  workItem("Boxdepotet Horsens", "Opbevaring, Horsens", "Salg og booking", "Opbevaring", "Kunderne vælger rumstørrelse hjemmefra", "/site/img/t-boxdepotet.webp"),
  workItem("Decoflame", "Showroom for biopejse", "Salg og booking", "Butikker og showrooms", "Fra drømmepejs til besøg i showroomet", "/site/img/t-decoflame.webp", undefined, true),
  workItem("Fitness United Aalborg", "Fitnesscenter, Aalborg", "Flere medlemmer", "Fitness", "Nye medlemmer ser centret, før de melder sig ind", "/site/img/case-fitness-clean.webp"),
  workItem("Fun Art Blokhus", "Oplevelsescenter, Blokhus", "Salg og booking", "Oplevelser", "Familier planlægger dagen hjemmefra", "/site/img/case-funart-clean.webp", undefined, true),
  workItem("Mik Mik", "Thai restaurant, Aalborg", "Salg og booking", "Restauranter", "Gæsterne ser stemningen, før de booker", "/site/img/t-mikmik.webp", "https://tour.nextview360.dk/mik-mik-thai-food-aps"),
  workItem("Fitness United Risskov", "Fitnesscenter, Risskov", "Flere medlemmer", "Fitness", "Samme oplevelse på tværs af centrene", "/site/img/t-fu-risskov.webp", "https://tour.nextview360.dk/fitness-united-risskov"),
  workItem("Yumi Sushi", "Sushirestaurant, Aalborg", "Salg og booking", "Restauranter", "Gæsterne ser restauranten, før de kommer", "/site/img/t-yumi.webp"),
];
const workSlug = (s: string) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const WORK_BLOCKS: Json[] = [
  {
    type: "section",
    template: "workHero",
    eyebrow: "Vores arbejde",
    title: "Se, hvad vi har lavet.",
    lead: "Et udvalg af de steder, vi har lavet Nextview360 tour til. Efterskoler, fitnesscentre, oplevelsessteder, butikker og restauranter. Tryk på et sted, og gå rundt med det samme.",
    items: [0, 3, 9, 4, 8, 5].map((n) => WORK_ITEMS[n]).map((i) => ({ title: i.title, image: i.image, href: `#t-${workSlug(String(i.title))}` })),
  },
  { type: "section", template: "workAll", anchor: "arbejde", note: "Find steder som jeres", title: "Se et udvalg af vores arbejde", list: WORK_KINDS, items: WORK_ITEMS },
  {
    type: "section",
    template: "workMap",
    title: "Her har vi været",
    lead: "Hver prik er et sted, hvor vi har lavet en Nextview360 tour.",
    note: "Et sted med Nextview360 tour",
    actions: [{ label: "Book et møde", href: "#kontakt" }],
  },
];
const ourWork2026: OwnPatch = {
  tag: "vores-arbejde-2026-12",
  title: "Vores arbejde",
  changes: [
    "Cases hedder Vores arbejde i menuen og i bunden (adressen er stadig /cases)",
    "Øverst: Se, hvad vi har lavet, med billeder af seks af stederne",
    "Find steder som jeres: vælg en slags sted, og oversigten viser kun dem",
    "Se et udvalg af vores arbejde: stederne, og touren åbner oven på siden",
    "Her har vi været: et kort over Danmark med en prik for hvert sted, uden navne",
  ],
  apply(input) {
    const c = structuredClone(input);
    const page = (c.pages as Json[] | undefined)?.find((p) => p.slug === "cases");
    if (page) {
      if (!(page.blocks as Json[]).some((b) => b.type === "section" && b.template === "workAll")) page.blocks = structuredClone(WORK_BLOCKS);
      if (page.nav && typeof page.nav === "object") (page.nav as Json).label = "Vores arbejde";
      page.title = "Vores arbejde: virtuelle rundvisninger i hele Danmark";
      page.description = "Se et udvalg af de steder, vi har lavet Nextview360 tour til: efterskoler, fitnesscentre, oplevelsessteder, butikker og restauranter. Gå selv rundt.";
    }
    // The footer's and the sitemap's link to the page get the same name.
    const rename = (o: unknown): void => {
      if (Array.isArray(o)) return o.forEach(rename);
      if (!o || typeof o !== "object") return;
      const j = o as Json;
      if (j.label === "Cases" && j.href === "/cases") j.label = "Vores arbejde";
      if (j.title === "Cases" && j.href === "/cases") j.title = "Vores arbejde";
      Object.values(j).forEach(rename);
    };
    rename(c.footer);
    rename(c.pages);
    return c;
  },
};

/** The overview's heading says it is a selection - it must never look like everything we have made. */
const selection2026: OwnPatch = {
  tag: "udvalg-2026-12",
  title: "Et udvalg af vores arbejde",
  changes: ["Oversigten på Vores arbejde hedder Se et udvalg af vores arbejde i stedet for Se vores arbejde og bliv inspireret"],
  apply(input) {
    const c = structuredClone(input);
    const page = (c.pages as Json[] | undefined)?.find((p) => p.slug === "cases");
    for (const b of (page?.blocks as Json[] | undefined) ?? []) {
      if (b.type === "section" && b.template === "workAll" && b.title === "Se vores arbejde og bliv inspireret") b.title = "Se et udvalg af vores arbejde";
    }
    return c;
  },
};

/** "Find steder som jeres" (picking a kind of place) is taken off "Vores arbejde"; the overview shows the selection as it is. */
const noKinds2026: OwnPatch = {
  tag: "uden-filter-2026-12",
  title: "Vores arbejde uden Find steder som jeres",
  changes: ["Afsnittet Find steder som jeres (vælg en slags sted) er fjernet fra Vores arbejde, så oversigten kommer lige efter toppen"],
  apply(input) {
    const c = structuredClone(input);
    const page = (c.pages as Json[] | undefined)?.find((p) => p.slug === "cases");
    for (const b of (page?.blocks as Json[] | undefined) ?? []) {
      if (b.type === "section" && b.template === "workAll") {
        b.list = [];
        delete b.note;
      }
    }
    return c;
  },
};

/** "Vores arbejde": each place's logo in the middle of its picture (the small "Tryghed" / "Salg og booking" labels are no longer shown). */
const LOGOS: Record<string, [string, string]> = {
  "Stidsholt Efterskole": ["/site/img/lg-stidsholt.webp", "Stidsholt Efterskole"],
  "Tolne Efterskole": ["/site/img/lg-tolne.webp", "Tolne Efterskole"],
  "Skyum Idrætsefterskole": ["/site/img/lg-skyum.webp", "Skyum Idrætsefterskole"],
  "Halvorsminde Efterskole": ["/site/img/lg-halvorsminde.webp", "Halvorsminde Efterskole"],
  "Boxdepotet Horsens": ["/site/img/lg-boxdepotet.svg", "Boxdepotet"],
  Decoflame: ["/site/img/lg-decoflame.webp", "Decoflame"],
  "Fitness United Aalborg": ["/site/img/lg-fitness-united.webp", "Fitness United"],
  "Fitness United Risskov": ["/site/img/lg-fitness-united.webp", "Fitness United"],
  "Mik Mik": ["/site/img/lg-mikmik.webp", "Mik Mik"],
};
const logos2026: OwnPatch = {
  tag: "logoer-2026-12",
  title: "Vores arbejde med kundernes logoer",
  changes: ["Hvert sted på Vores arbejde viser sit logo midt på billedet (9 af 12 - Skovbegravelse Stensballegaard, Fun Art Blokhus og Yumi Sushi mangler logo)", "De små overtitler som Tryghed og Salg og booking vises ikke længere", "Pr. sted kan man vælge, om logoet står på en hvid plade eller direkte på billedet"],
  apply(input) {
    const c = structuredClone(input);
    const page = (c.pages as Json[] | undefined)?.find((p) => p.slug === "cases");
    for (const b of (page?.blocks as Json[] | undefined) ?? []) {
      if (b.type !== "section" || b.template !== "workAll") continue;
      for (const i of (b.items as Json[] | undefined) ?? []) {
        const lg = LOGOS[String(i.title ?? "")];
        if (!lg) continue;
        i.images = [{ src: lg[0], alt: `${lg[1]}s logo` }];
        // So "Logo direkte på billedet" shows as a choice in Arpo (off = the white plate).
        if (i.logoFree === undefined) i.logoFree = false;
      }
    }
    return c;
  },
};

/** No prices anywhere on the site (December 2026): every price question leads to the offer instead. */
const PRICE = /\d[\d.]*\s*kr\b/i;
const TOUR_PRICE = "Det afhænger af jeres sted, og hvad touren skal kunne. Skriv eller ring, så giver vi jer et uforpligtende tilbud, og I kender prisen, før vi går i gang.";
const DRONE_PRICE = "Det afhænger af stedet, og hvad I skal bruge optagelserne til. Skriv eller ring, så giver vi jer et uforpligtende tilbud.";
const noPrices2026: OwnPatch = {
  tag: "uden-priser-2026-12",
  title: "Ingen priser på siden",
  changes: [
    "Spørgsmålene om pris svarer nu, at prisen afhænger af stedet, og at man får et uforpligtende tilbud (forsiden, droneoptagelser og alle branche- og bysider)",
    "\"Fra 500 kr./md.\" fjernes fra kortene om virtuel rundvisning",
    "Prisen fjernes fra droneoptagelsers titel og beskrivelse til Google",
    "Svaret til caféer nævner ikke længere prisen",
    "Prisen fjernes fra fakta om firmaet (det, AI-tjenester læser)",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const biz = c.business;
    if (isObj(biz) && Array.isArray(biz.facts)) biz.facts = (biz.facts as unknown[]).filter((f) => !(typeof f === "string" && PRICE.test(f)));
    const fix = (o: unknown): void => {
      if (Array.isArray(o)) return o.forEach(fix);
      if (!isObj(o)) return;
      if (typeof o.q === "string" && typeof o.a === "string" && PRICE.test(o.a)) {
        if (/koster/i.test(o.q)) o.a = /drone/i.test(o.q) ? DRONE_PRICE : TOUR_PRICE;
        else o.a = o.a.replace(/\s*og koster fra [^.]*kr\.? om måneden/i, "").replace(/(optages på få timer)\. Den/i, "$1, og den");
      }
      if (typeof o.value === "string" && PRICE.test(o.value)) delete o.value;
      Object.values(o).forEach(fix);
    };
    fix(c.pages);
    const drone = (c.pages as Json[] | undefined)?.find((p) => p.slug === "droneoptagelser");
    if (drone) {
      if (typeof drone.title === "string") drone.title = drone.title.replace(/\s*[–-]\s*fra [\d.]+ kr\.?/i, "");
      if (typeof drone.description === "string") drone.description = drone.description.replace(/\s*Fra [\d.]+ kr\.?/i, "");
    }
    return c;
  },
};

/** The approved Droneoptagelser page (December 2026). */
const drone2026: OwnPatch = {
  tag: "drone-2026-12",
  title: "Den nye side om droneoptagelser",
  changes: [
    "Siden Droneoptagelser får det nye design: toppen \"Vis hele stedet, før de går ind.\", fra luften og ind ad døren, animationen, det får I ud af dronen, holdet og dronen på hjemmesiden og i touren",
    "Sidens gamle blokke (også spørgsmålene) erstattes af de nye, uden priser",
    "Titlen og beskrivelsen til Google opdateres",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const page = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "droneoptagelser");
    if (page) {
      page.blocks = structuredClone(DRONE_BLOCKS);
      page.title = DRONE_TITLE;
      page.description = DRONE_DESCRIPTION;
    }
    return c;
  },
};

/** The Droneoptagelser page built like the other pages again (14 Dec 2026), replacing the short one if it was laid on. */
const drone2026c: OwnPatch = {
  tag: "drone-2026-12c",
  title: "Droneoptagelser bygget som de andre sider",
  changes: [
    "Siden Droneoptagelser får samme opbygning som Hjemmeside og SEO igen: toppen, alene eller sammen med resten, fra luften og ind ad døren, det får I ud af dronen, holdet, dronen på hjemmesiden og i touren og spørgsmålene",
    "Det står tydeligt, at dronen kan bestilles alene, med en Nextview360 tour og med en ny hjemmeside",
    "Spørgsmålene bliver fire, med det nye \"Kan vi få droneoptagelser uden en tour?\"",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const page = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "droneoptagelser");
    if (page) page.blocks = structuredClone(DRONE_BLOCKS_C);
    return c;
  },
};

/** The Droneoptagelser page tightened (14 Dec 2026): two sections out, shorter texts. */
const drone2026d: OwnPatch = {
  tag: "drone-2026-12d",
  title: "Strammere side om droneoptagelser",
  changes: [
    "\"Se, hvordan det hænger sammen\" og \"Én optagelse. Vist frem på hjemmesiden og i touren.\" fjernes fra siden Droneoptagelser",
    "Alene eller sammen med resten og Det får I får kortere tekster, så de ikke siger det samme",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const page = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "droneoptagelser");
    if (page) page.blocks = structuredClone(DRONE_BLOCKS_D);
    return c;
  },
};

/** "Her har vi været" on the front page too (after the branches), and Tilvalg in the order Hjemmeside, SEO, Droneoptagelser without the lines under the names (14 Dec 2026). */
const mapAndOrder2026: OwnPatch = {
  tag: "forside-kort-2026-12",
  title: "Kortet på forsiden og rækkefølgen i Tilvalg",
  changes: [
    "\"Her har vi været\" med Danmarkskortet kommer på forsiden, under \"Én tour bygget til jeres hverdag\"",
    "Tilvalg står i rækkefølgen Hjemmeside, SEO og AI-synlighed, Droneoptagelser, uden undertitler",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const front = pages.find((p) => p.slug === "");
    const cases = pages.find((p) => p.slug === "cases");
    const blocks = front && Array.isArray(front.blocks) ? (front.blocks as Json[]) : null;
    const map = (Array.isArray(cases?.blocks) ? (cases.blocks as Json[]) : []).find((b) => b.template === "workMap");
    if (blocks && !blocks.some((b) => b.template === "workMap")) {
      const after = blocks.findIndex((b) => b.template === "branchTabs");
      const block = map ? structuredClone(map) : { type: "section", template: "workMap", title: "Her har vi været", lead: "Hver prik er et sted, hvor vi har lavet en Nextview360 tour.", note: "Et sted med Nextview360 tour", actions: [{ label: "Book et møde", href: "#kontakt" }] };
      blocks.splice(after >= 0 ? after + 1 : blocks.length - 1, 0, block);
    }
    const order: Record<string, number> = { hjemmeside: 20, seo: 21, droneoptagelser: 22 };
    for (const p of pages) {
      const n = order[String(p.slug)];
      if (n != null && p.nav && typeof p.nav === "object") {
        (p.nav as Json).order = n;
        delete (p.nav as Json).note;
      }
    }
    return c;
  },
};

/** Vores arbejde: Tolne and Boxdepotet get their published tours, so their tiles get the play button (14 Dec 2026). */
const workTours2026: OwnPatch = {
  tag: "arbejde-tours-2026-12",
  title: "Afspilning på flere steder i Vores arbejde",
  changes: ["Tolne Efterskole og Boxdepotet Horsens får deres tour i Vores arbejde, så de også får afspilningsknappen"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const links: Record<string, string> = { "Tolne Efterskole": "https://tour.nextview360.dk/tolne-efterskole", "Boxdepotet Horsens": "https://tour.nextview360.dk/boxdepot" };
    for (const p of Array.isArray(c.pages) ? (c.pages as Json[]) : [])
      for (const b of Array.isArray(p.blocks) ? (p.blocks as Json[]) : [])
        if (b.template === "workAll")
          for (const i of Array.isArray(b.items) ? (b.items as Json[]) : []) {
            const u = links[String(i.title)];
            if (u && !i.href) i.href = u;
          }
    return c;
  },
};

/** "Vi laver også" on the front page in the same order as Tilvalg: Hjemmesider, SEO og AI-synlighed, Droneoptagelser (14 Dec 2026). */
const linksOrder2026: OwnPatch = {
  tag: "forside-vi-laver-2026-12",
  title: "Vi laver også i samme rækkefølge som Tilvalg",
  changes: ["\"Vi laver også\" på forsiden står i rækkefølgen Hjemmesider, SEO og AI-synlighed, Droneoptagelser"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const front = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "");
    const rank = (h: unknown) => ["/hjemmeside", "/seo", "/droneoptagelser"].indexOf(String(h));
    for (const b of Array.isArray(front?.blocks) ? (front.blocks as Json[]) : [])
      if (b.template === "links" && Array.isArray(b.items)) (b.items as Json[]).sort((x, y) => (rank(x.href) < 0 ? 99 : rank(x.href)) - (rank(y.href) < 0 ? 99 : rank(y.href)));
    return c;
  },
};

/** "Det kan jeres tour": "Gå rundt" as a phone-format recording of Stidsholt's tour in the phone frame (recorded by script for smooth moves) - approved December 2026. The
 * earlier computer recordings (also in scene 2) are taken off again, should that version have been laid on. */
const NIBE_TEXT = "Mens man kigger rundt, ser man det, der er ledigt lige nu, hentet direkte fra jeres egne systemer. Hos Nibe Camping vælger man ankomst og afrejse og ser med det samme, hvilke hytter og pladser der er ledige, lige på kortet over pladsen. Hos Skyum Efterskole finder man den næste rundvisningsaften og tilmelder sig.";
const LIVE_TEXT = "Mens man kigger rundt, ser man det, der er ledigt lige nu, hentet direkte fra jeres egne systemer. Hos Fitness United finder man dagens næste hold i holdsalen og booker en plads. Hos Skyum Efterskole finder man den næste rundvisningsaften og tilmelder sig.";
const sceneFilms2026: OwnPatch = {
  tag: "forside-scenefilm-tour-2026-12",
  title: "Ny, glat tour-optagelse i telefonen i Det kan jeres tour",
  changes: ["\"Gå rundt, som var I der\" viser en optagelse fra Stidsholts tour på en telefon, i telefonrammen, i stedet for tegningen"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const front = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "");
    for (const b of Array.isArray(front?.blocks) ? (front.blocks as Json[]) : []) {
      if (b.template !== "scenes" || !Array.isArray(b.items)) continue;
      const items = b.items as Json[];
      const walk = items.find((i) => i.visual === "walk") ?? items[0];
      const live = items.find((i) => i.visual === "live") ?? items[1];
      if (walk) Object.assign(walk, { video: "/site/video/scene-1-ga-rundt-tour.mp4", videoFrame: "phone", image: { src: "/site/img/scene-1-ga-rundt-tour.webp", alt: "Stidsholts tour på en telefon: gangen og opholdsstuen" } });
      if (live && live.video === "/site/video/scene-2-ledigt-nu.mp4") {
        delete live.video;
        delete live.image;
        if (live.text === NIBE_TEXT) live.text = LIVE_TEXT;
      }
    }
    return c;
  },
};

const bookFilm2026: OwnPatch = {
  tag: "forside-scenefilm-book-2026-12",
  title: "Rigtig optagelse fra Halvorsmindes tour i Touren fører folk videre",
  changes: ["\"Touren fører folk videre\" viser en optagelse på en telefon, i telefonrammen: en finger trykker \"Book en rundvisning\" i Halvorsmindes tour og scroller ned til tilmeldingen, i stedet for tegningen"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const front = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "");
    for (const b of Array.isArray(front?.blocks) ? (front.blocks as Json[]) : []) {
      if (b.template !== "scenes" || !Array.isArray(b.items)) continue;
      const items = b.items as Json[];
      const book = items.find((i) => i.visual === "book") ?? items[2];
      if (book) Object.assign(book, { video: "/site/video/scene-3-forer-videre.mp4", videoFrame: "phone", image: { src: "/site/img/scene-3-forer-videre.webp", alt: "Halvorsmindes tour på en telefon: Book en rundvisning fører til tilmeldingen" } });
    }
    return c;
  },
};


/**
 * Lasse's screen recordings of real tours, put where they were planned (approved December 2026: "Sæt dem ind hvor de
 * var planlagt til"; then "Det skal ikke være det der skiftende billede, men så man visuelt forstår vores produkt"):
 * "Gå rundt" and "Fører videre" in Det kan jeres tour, and every branch tab. Each plays as a real film in the phone,
 * with a finger where it is pressed and a line under it. Only item.reel is set, and the earlier picture animation
 * (item.story, ours) is taken off - texts, pictures, films and the rest of the page stay as the team has them.
 * The pictures of that earlier animation stay in public/anim/<id>/ while a saved version may still point at them.
 */
const SCENE_REELS: Record<string, string> = { walk: "scene-ga-rundt", book: "scene-videre" };
const TAB_REELS: Record<string, string> = { skoler: "fane-skoler", tryghed: "fane-special", oplev: "fane-oplevelse", camping: "fane-camping", erhverv: "fane-erhverv" };
const reels2026: OwnPatch = {
  tag: "forside-optagelser-2026-12",
  title: "Rigtige optagelser af tours på forsiden",
  changes: [
    "\"Det kan jeres tour\": Stidsholt (velkomsten, gangen, opholdsstuen) og Halvorsminde (Book en rundvisning til tilmeldingen) som rigtige film i telefonen",
    "Branchefanerne: en film i telefonen for hver fane - Halvorsminde, Tolne, Fun Art, Nibe Camping, Boxdepotet og Decoflame",
    "En finger viser, hvor der trykkes, og en linje under telefonen fortæller, hvad man ser",
    "Telefonen har filmens format, så intet skæres af, og der zoomes ikke",
    "Fanerne skifter først, når filmen har kørt én gang",
    "\"Ledige tider\" og \"Jeres virtuelle rundvisning bliver bedre\" er uændrede. Ingen tekster ændres",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const front = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "");
    for (const b of Array.isArray(front?.blocks) ? (front.blocks as Json[]) : []) {
      const map = b.template === "scenes" ? SCENE_REELS : b.template === "branchTabs" ? TAB_REELS : null;
      if (!map || !Array.isArray(b.items)) continue;
      for (const i of b.items as Json[]) {
        const id = map[String(i.visual)];
        if (!id || !REELS[id]) continue;
        i.reel = structuredClone(REELS[id]);
        delete i.story;
      }
    }
    return c;
  },
};

/** The recordings again after Lasse's review: sharper (720p), the phone's small freezes blended over, the finger on the right spot (Send, the dates at Nibe), Tolne straight to breakfast - and the two live pictures in "Ledige tider" shot anew from the tours. */
const LIVE_PICS: [string, string][] = [
  ["/site/img/ft-stedkort.webp", "/site/img/ft-holdsal-2026.webp"],
  ["/site/img/ft-skyum.webp", "/site/img/ft-skyum-2026.webp"],
];
const reels2026b: OwnPatch = {
  tag: "forside-optagelser-2026-12b",
  title: "Skarpere optagelser på forsiden",
  changes: [
    "Alle film i telefonerne er skarpere og hakker ikke længere",
    "Logoet i tourens hjørne skæres ikke af telefonens runde hjørne",
    "Halvorsminde: fingeren trykker på Send, når knappen står stille",
    "Nibe Camping: fingeren trykker på de datoer, der vælges, ikke på den, der allerede er valgt",
    "Tolne: hopper direkte til morgenmaden i spisesalen",
    "Ledige tider: nye, skarpe billeder fra Fitness Uniteds og Skyums tours, og markeringen sidder om datoerne",
    "Ingen tekster ændres",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const front = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "");
    for (const b of Array.isArray(front?.blocks) ? (front.blocks as Json[]) : []) {
      const map = b.template === "scenes" ? SCENE_REELS : b.template === "branchTabs" ? TAB_REELS : null;
      if (!map || !Array.isArray(b.items)) continue;
      for (const i of b.items as Json[]) {
        const id = map[String(i.visual)];
        if (id && REELS[id] && i.reel) i.reel = structuredClone(REELS[id]);
        if (b.template === "scenes" && i.visual === "live" && Array.isArray(i.images))
          for (const img of i.images as Json[]) for (const [from, to] of LIVE_PICS) if (img.src === from) img.src = to;
      }
    }
    return c;
  },
};

/** Stidsholt's case: the small facts row under the opening goes (it looked generated), and the links go to the new tour. */
const STIDSHOLT_TOUR = "https://tour.nextview360.dk/nordjyllands-idraetsefterskole-stidsholt";
const stidsholtCase2026: OwnPatch = {
  tag: "case-stidsholt-2026-12",
  title: "Stidsholt-casen: ny tour og uden faktalinjen",
  changes: ["Linjen med Kunde, Løsning og Sted under åbningen fjernes", "\"Gå rundt i touren\" og de andre links går til den nye tour på tour.nextview360.dk", "Ingen tekster ændres"],
  apply(input) {
    const c = structuredClone(input) as Json;
    const page = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "cases/stidsholt-efterskole");
    if (!page) return c;
    const blocks = Array.isArray(page.blocks) ? (page.blocks as Json[]) : [];
    if (blocks[0]?.type === "hero") delete blocks[0].proof;
    const old = /^https:\/\/explore\.nextview360\.dk\/(da\/)?tour\/stidsholtefterskole\/?$/;
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v as Json)) {
        if (k === "href" && typeof x === "string" && old.test(x)) (v as Json)[k] = STIDSHOLT_TOUR;
        else walk(x);
      }
    };
    walk(c.pages);
    return c;
  },
};

/**
 * Stidsholt's case anew (Lasse's "godkendt", December 2026): the opening shows the new tour in a phone with a heading
 * about what a family gets, the rows under "Mere end billeder" get recordings of the new tour instead of the old
 * MPSkins pictures, and a new section shows three things a family can do in the tour. Texts change only where they
 * still have the old wording; the team's own texts stay.
 */
const ST_OLD_MENU = ["Velkommen til Stidsholt", "Stidsholt fra luften", "Årshjul", "Din hverdag", "Skoledagen", "Dit hjem på Stidsholt"];
const ST_NEW_MENU = ["Vis mig rundt", "Stidsholt fra luften", "Din hverdag", "Dit hjem på Stidsholt", "Til forældre", "Skoledagen", "Et år på Stidsholt"];
const ST_ROWS: [string, string][] = [["/site/img/st-velkommen.webp", "st-velkommen"], ["/site/img/st-vaerelse.webp", "st-vaerelse"], ["/site/img/st-menu.webp", "st-menu"]];
const stidsholtCase2026b: OwnPatch = {
  tag: "case-stidsholt-2026-12b",
  title: "Stidsholt-casen: den nye tour i telefoner",
  changes: [
    "Åbningen viser den nye tour i en telefon i stedet for den gamle i et browservindue",
    "Overskriften bliver \"Kommende elever går rundt på Stidsholt, før de har været der\" (kun hvis den stadig hedder \"Stidsholt Efterskole\"); skolens navn står over den",
    "Velkomsten, værelset og menuen under \"Mere end billeder\" viser optagelser af den nye tour",
    "Listen med menupunkter følger den nye menu (kun hvis den ikke er rettet)",
    "Ny sektion \"Det kan familien gøre i touren\": Vis mig rundt, Stidsholt fra luften og Find vej",
    "Jeres egne tekster ændres ikke",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const page = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "cases/stidsholt-efterskole");
    if (!page || !Array.isArray(page.blocks)) return c;
    const blocks = page.blocks as Json[];
    const hero = blocks.find((b) => b.type === "hero" && b.variant === "case");
    if (hero) {
      hero.reel = structuredClone(REELS["st-hero"]);
      if (hero.title === "Stidsholt Efterskole") {
        hero.title = "Kommende elever går rundt på Stidsholt, før de har været der";
        if (!hero.eyebrow) hero.eyebrow = "Case: Nordjyllands Idrætsefterskole Stidsholt";
        if (hero.note === "Nordjyllands Idrætsefterskole") delete hero.note;
      }
    }
    const show = blocks.find((b) => b.type === "section" && b.template === "showcase");
    for (const i of Array.isArray(show?.items) ? (show.items as Json[]) : []) {
      const src = (i.image as Json | undefined)?.src;
      const id = ST_ROWS.find(([from]) => from === src)?.[1];
      if (id) i.reel = structuredClone(REELS[id]);
      if (Array.isArray(i.list) && JSON.stringify(i.list) === JSON.stringify(ST_OLD_MENU)) i.list = [...ST_NEW_MENU];
    }
    if (!blocks.some((b) => b.type === "section" && b.template === "reels")) {
      const at = show ? blocks.indexOf(show) + 1 : Math.min(2, blocks.length);
      blocks.splice(at, 0, {
        type: "section",
        template: "reels",
        title: "Det kan familien gøre i touren",
        lead: "Optaget på en telefon i Stidsholts tour, sådan som familierne ser den.",
        items: [
          { label: "Vis mig rundt", title: "Touren viser vej fra sted til sted", text: "Syv steder, hvert med en kort tekst, og Næste fører videre. Man kan altid vælge at gå selv rundt i stedet.", reel: structuredClone(REELS["st-guide"]) },
          { label: "Stidsholt fra luften", title: "Hele skolen set oppefra", text: "Optaget med drone og med punkter for skolens steder, så familien ved, hvor alt ligger, før de kommer.", reel: structuredClone(REELS["st-luften"]) },
          { label: "Find vej", title: "Vejen til værelset, skridt for skridt", text: "Vælg et sted på skolen, så tegner touren vejen dertil. Nye elever kan bruge det på mobilen de første dage.", reel: structuredClone(REELS["st-findvej"]) },
        ],
      });
    }
    return c;
  },
};

/** After Lasse's review of the tabs: Tolne keeps its calm pictures (no recording) - the finger goes straight to breakfast
 * and the phone shows where it happens - and Fun Art's recording has nothing blurred (same file, new film). */
const TOLNE_PICS = ["/site/img/ft-guide.webp", "/site/img/ft-dag.webp"];
const tolneTab2026: OwnPatch = {
  tag: "forside-tolne-2026-12",
  title: "Tolne som før, direkte til morgenmaden",
  changes: [
    "Tolne-fanen viser igen de rolige billeder i stedet for optagelsen",
    "Fingeren trykker ikke på Næste to gange, men går direkte til \"Se stedet\" ved morgenmaden",
    "Et nyt, tredje billede viser, hvor morgenmaden er, så man ser, hvad trykket gør",
    "Fun Art-optagelsen viser antallet af events uden sløring",
    "Ingen tekster ændres",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const front = (Array.isArray(c.pages) ? (c.pages as Json[]) : []).find((p) => p.slug === "");
    for (const b of Array.isArray(front?.blocks) ? (front.blocks as Json[]) : []) {
      if (b.template !== "branchTabs" || !Array.isArray(b.items)) continue;
      for (const i of b.items as Json[]) {
        if (i.visual !== "tryghed") continue;
        const imgs = Array.isArray(i.images) ? (i.images as Json[]) : [];
        // Only the team's tab as we left it: the two Tolne pictures (and our recording, if it was laid on).
        if (imgs.length !== 2 || imgs.some((im, n) => im.src !== TOLNE_PICS[n])) continue;
        if (isObj(i.reel) && i.reel.src !== REELS["fane-special"].src) continue;
        delete i.reel;
        delete i.story;
        imgs.push({ src: "/site/img/ft-tolne-morgenmad.webp", alt: "Tolne Efterskoles tour: stedet, hvor dagen starter med morgenmad, med dagens program nederst", caption: "Tolne: her spiser man morgenmad" });
        i.images = imgs;
        i.taps = [{ x: 84, y: 35, screen: 1 }];
      }
    }
    return c;
  },
};

export const OWN_PATCHES: OwnPatch[] = [frontPage2026, yourBranch2026, fonts2026, atyp2026, seo2026, seoNoExample2026, branchLine2026, hjemmeside2026, tourIsFront2026, hjSteps2026, omOs2026, omOs2026b, omOs2026c, kontakt2026, omOs2026d, tourSmallT2026, teamCards2026, cofounder2026, ourWork2026, selection2026, noKinds2026, logos2026, noPrices2026, drone2026, drone2026c, drone2026d, mapAndOrder2026, workTours2026, linksOrder2026, sceneFilms2026, bookFilm2026, reels2026, reels2026b, stidsholtCase2026, stidsholtCase2026b, tolneTab2026];

/** The note a version made from a patch gets (with the tag, so it isn't offered again). */
export const ownPatchNote = (tag: string) => `Indholdsrettelse fra udviklingen (${tag})`;
