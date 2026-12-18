import { z } from "astro/zod";
import { LANGS } from "./i18n.ts";

/*
 * The one contract between Arpo (the design studio, the design agent, /kunde)
 * and the engine: a site is a business, one or more design directions
 * (themes) and pages made of blocks. Everything is checked here before a page
 * is built - the content can come from an AI or a customer, so it's untrusted:
 * text is always escaped (src/richtext.ts allows a small markdown subset),
 * links and pictures must be https, relative, tel: or mailto:, colours must be
 * colours. A block the engine doesn't know fails the build instead of
 * rendering something half.
 */

const text = (max = 400) => z.string().trim().max(max);
/** https, a path on the site, tel: or mailto: - never javascript:, data: or http:. */
export const safeHref = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^(https:\/\/|\/(?!\/)|#|tel:\+?[\d\s-]+$|mailto:[^\s<>"]+$)/i.test(v), "Link skal være https, en sti på siden, tel: eller mailto:");
/** A film: an .mp4 on the site, or one uploaded in Arpo (Vercel Blob - the pages' media-src allows only that host). */
const filmSrc = z
  .string()
  .trim()
  .max(400)
  .regex(/^(\/(?!\/)[^\s"'<>]+|https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[^\s"'<>]+)\.mp4$/i, "Filmen skal være en .mp4-fil på siden eller uploadet i Arpo");

/** A picture: https or a file on the site. */
export const safeSrc = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^(https:\/\/|\/(?!\/))/i.test(v), "Billede skal være https eller en fil på siden");
const color = z.string().trim().regex(/^#[0-9a-f]{3,8}$/i, "Farve skal være #rrggbb");
const image = z.object({ src: safeSrc, alt: text(200), caption: text(200).optional() });
const link = z.object({ label: text(60), href: safeHref });
/** The person a visitor can call themselves ("Eller ring selv til Victor"): a real person at the business, never made up. */
const caller = z.object({ name: text(60), photo: image.optional(), phone: z.string().regex(/^\+?[\d\s]{6,20}$/).optional() });
/** "Bliv ringet op": a short form with only name and phone (an ad's landing page). */
const callback = z.object({
  label: text(80).default("Bliv ringet op. Det tager 10 sekunder."),
  button: text(30).default("Ring mig op"),
  /** Left out = the business's own phone, without a name. */
  caller: caller.optional(),
  thanks: text(200).default("Tak! Vi ringer dig op hurtigst muligt."),
});
/** A date as ÅÅÅÅ-MM-DD. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dato skal være ÅÅÅÅ-MM-DD");
/** Rich text: paragraphs, - lists, **fed**, *kursiv* and [links](https://…). */
const rich = text(6000);

/** A video link as what the page plays: YouTube (no-cookie) and Vimeo (do not track) by their id, or a file. Anything else = null. */
export function videoOf(url: string): { kind: "youtube" | "vimeo"; id: string; embed: string } | { kind: "file"; src: string } | null {
  const v = url.trim();
  const yt = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$/.exec(v);
  if (yt) return { kind: "youtube", id: yt[1], embed: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0` };
  const vm = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{6,12})(?:[/?#].*)?$/.exec(v);
  if (vm) return { kind: "vimeo", id: vm[1], embed: `https://player.vimeo.com/video/${vm[1]}?dnt=1&autoplay=1` };
  if (/^(https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]+)\.mp4$/i.test(v)) return { kind: "file", src: v };
  return null;
}

/** A 360° tour link as the address the page frames: our own tours and Matterport, nothing else. */
export function tourOf(url: string): string | null {
  const v = url.trim();
  const own = /^https:\/\/tour\.nextview360\.dk\/([a-z0-9-]{1,80})\/?(\?[A-Za-z0-9=&,._-]{0,200})?$/.exec(v);
  if (own) return `https://tour.nextview360.dk/${own[1]}${own[2] ?? ""}`;
  const mp = /^https:\/\/my\.matterport\.com\/show\/?\?(?:[A-Za-z0-9=&,._-]*&)?m=([A-Za-z0-9]{8,20})([A-Za-z0-9=&,._-]{0,200})$/.exec(v);
  if (mp) return `https://my.matterport.com/show/?m=${mp[1]}${mp[2] ?? ""}`;
  return null;
}

/** A tour from our own tour engine only (tour.nextview360.dk/<tour>), as the address the page frames - else null. */
export function ownTourOf(url: string): string | null {
  const t = tourOf(url);
  return t?.startsWith("https://tour.nextview360.dk/") ? t : null;
}

/** Fonts the engine has as its own files (no calls to Google). */
export const FONTS = ["Hanken Grotesk", "Newsreader", "Inter", "Fraunces", "DM Sans", "Manrope", "Source Serif 4", "Plus Jakarta Sans"] as const;
/** A font's family name: plain letters, digits and spaces, so it can stand in CSS as it is. */
const fontFamily = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ]{1,39}$/, "Skriftens navn må kun have bogstaver, tal og mellemrum");
/**
 * A font the site has bought with a web licence (Atyp Display, ...): its own .woff2 files, kept with the site
 * (uploaded in Arpo as /site/u/<id>.woff2, or kept with the engine as /site/fonts/<name>.woff2), one per weight.
 */
export const ownFont = z.object({
  family: fontFamily,
  files: z.array(z.object({ weight: z.number().int().min(100).max(900), src: z.string().regex(/^\/site\/(?:u\/[a-z0-9]{20,32}|fonts\/[a-z0-9-]{1,60})\.woff2$/) })).min(1).max(8),
  /** Where it was bought (the foundry's page), so the licence can be found again. */
  shop: z.string().regex(/^https:\/\/[^\s"'<>]{4,200}$/).optional(),
});

export const themeSchema = z.object({
  name: text(60),
  /** Why this direction - shown to the customer next to it. */
  note: text(600).optional(),
  colors: z.object({
    background: color,
    surface: color,
    ink: color,
    muted: color,
    accent: color,
    accentInk: color.default("#ffffff"),
    accent2: color.optional(),
    soft: color,
    dark: color,
  }),
  /** heading/body: one of the engine's FONTS or a font the site has bought (ownFonts), by its family name. */
  fonts: z.object({
    heading: fontFamily,
    body: fontFamily,
    headingWeight: z.number().int().min(300).max(900).default(600),
    /** A font to buy for the headings (Arpo's premium catalog): the draft shows heading, a free font like it, until it is bought and uploaded. Not used by the engine. */
    buy: fontFamily.optional(),
  }),
  /** Corners: 0 = sharp, 999 = pills (buttons). */
  radius: z.object({ button: z.number().min(0).max(999).default(6), card: z.number().min(0).max(40).default(12) }),
  /** Base size of body text in px, and how much bigger headings get. */
  scale: z.object({ body: z.number().min(15).max(20).default(17), heading: z.number().min(1.1).max(1.6).default(1.3) }).prefault({}),
  /** Section spacing. */
  density: z.enum(["airy", "normal", "compact"]).default("normal"),
  headingCase: z.enum(["normal", "tight"]).default("normal"),
});

/** Icons the engine draws itself (line icons, src/icons.ts). */
export const ICONS = ["camera", "screen", "chart", "map", "star", "heart", "building", "school", "tent", "sun", "phone", "mail", "check", "clock", "people", "globe", "key", "leaf", "shield", "cart", "burst", "plus"] as const;

/** The nextview360 skin's section templates (src/skins/nextview360/sections). */
export const SECTION_TEMPLATES = [
  "customers", "why", "solution", "orbit", "branchTabs", "features", "portal", "teamIntro", "split", "caseCards", "links", "solutions",
  "feat", "sell", "shots", "portalPhones", "loop", "marquee", "branchGrid", "values", "numbers", "cards", "facts", "showcase", "process", "closing",
  "workGrid", "branchSearch", "journey", "callers", "sitemap", "text", "toptoe", "scenes",
  "seoHero", "seoThree", "seoRank", "seoAi", "seoScore", "seoDo", "seoTour",
  "hjHero", "hjSay", "hjTwo", "hjProc", "hjGrid", "hjSteps", "hjSeo", "hjSys", "omHero",
  "workHero", "workAll", "workMap", "caseTour", "reels",
  "drHero", "drThree", "drSplit", "drSyn",
] as const;
/** Fixed drawings a section or an item can show (the old site's animated mock-ups). */
export const SECTION_VISUALS = ["skoler", "tryghed", "oplev", "camping", "erhverv", "guide", "find", "live", "stats", "tdemo", "orbit", "walk", "book", "data", "jeres"] as const;
/** A screen recording of a real tour (ReelPhone): see sectionItem.reel. */
const reelSchema = z.object({
  src: filmSrc,
  poster: safeSrc,
  dur: z.number().min(1).max(120),
  marks: z
    .array(z.object({ t: z.number().min(0).max(120), x: z.number().min(0).max(100).optional(), y: z.number().min(0).max(100).optional(), caption: text(120).optional() }))
    .max(40)
    .default([]),
});
const sectionItem = z.object({
  label: text(120).optional(),
  title: text(200).optional(),
  /** The small line above an item's heading, and the heading itself, where the item has both a name and a heading (a tab and its panel). */
  kicker: text(200).optional(),
  heading: text(200).optional(),
  text: text(1500).optional(),
  value: text(40).optional(),
  href: safeHref.optional(),
  linkLabel: text(60).optional(),
  image: image.optional(),
  /** More pictures side by side, where one step shows several (three customers' tours, two views of a portal). */
  images: z.array(image).max(4).default([]),
  icon: z.enum(ICONS).optional(),
  list: z.array(text(300)).max(30).default([]),
  meta: z.array(z.object({ label: text(40), value: text(160) })).max(6).default([]),
  actions: z.array(link).max(3).default([]),
  visual: z.enum(SECTION_VISUALS).optional(),
  /** A screen recording from a real tour (.mp4, muted, looped) in place of the drawn scene ("Det kan jeres tour"); image = its still. */
  video: filmSrc.optional(),
  /** How the recording is framed: "phone" (an upright phone recording, in the phone frame) or a screen (default). */
  videoFrame: z.enum(["phone", "screen"]).optional(),
  /** Words the branch search matches, or the kind a filter shows. */
  tags: text(200).optional(),
  /** "Vores arbejde": the logo (images[0]) straight on the picture, made white with a soft shadow - instead of on a white plate. */
  logoFree: z.boolean().optional(),
  /**
   * Where a finger presses on the item's pictures (branch tabs, up to four): x and y in % of the screen, screen = which
   * picture (0-3). After a picture's presses the phone slides on to the next one, so the next picture should show what
   * the press opens; a picture without presses is shown a moment by itself.
   */
  taps: z.array(z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), screen: z.number().int().min(0).max(3).default(0) })).max(8).default([]),
  /**
   * An animation in a phone, made from still pictures of a real tour (taken from a screen recording): the pictures
   * follow each other, each for ms; tap = where a finger presses before the next picture (x, y in % of the screen);
   * zoom = the picture glides slowly closer (walking); caption = the small line under the phone from that picture on.
   * Shown in place of the drawing, film or pictures (scenes, branch tabs, case chapters).
   */
  story: z
    .array(
      z.object({
        src: safeSrc,
        caption: text(120).optional(),
        ms: z.number().int().min(150).max(8000).default(1600),
        tap: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional(),
        zoom: z.boolean().optional(),
      }),
    )
    .max(48)
    .default([]),
  /**
   * A screen recording of a real tour in a phone (comes before story): the film plays muted and loops, and at each
   * mark (t = seconds into the film) a finger presses at x, y (% of the screen) and/or the line under the phone changes.
   * poster = the film's first picture (shown until it plays, and alone with reduced motion); dur = the film's length in
   * seconds (a branch tab stays that long). Films are 720x1280 (a phone screen without its bars), shown under a dark
   * strip like a status bar, so nothing is cut off.
   */
  reel: reelSchema.optional(),
});

const blockBase = {
  id: z.string().trim().max(40).optional(),
  anchor: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
  /** The small line above the heading. */
  eyebrow: text(60).optional(),
  /** The section's background: the page's own, the soft colour or the dark one. */
  tone: z.enum(["plain", "soft", "dark"]).default("plain"),
  /**
   * The block's look, chosen by the team in Arpo ("Udseende") or by nextviewAI - fixed choices that work on every
   * site and skin and on phones, so nobody needs to touch the design's code for them. Left out = the design's own.
   * space: the room above and under the block (tight = less, wide = more). show: only on phones ("mobile") or only on
   * bigger screens ("desktop"). heading: the size of the block's big heading (s, m = the design's own, l).
   * button: where the play button sits on a hero's film (low = at the bottom, the design's own; middle; high).
   */
  look: z
    .object({
      space: z.enum(["tight", "normal", "wide"]).optional(),
      show: z.enum(["all", "mobile", "desktop"]).optional(),
      heading: z.enum(["s", "m", "l"]).optional(),
      button: z.enum(["low", "middle", "high"]).optional(),
    })
    .optional(),
};

export const blockSchema = z.discriminatedUnion("type", [
  z.object({
    ...blockBase,
    type: z.literal("hero"),
    /**
     * showcase, page, pageCenter, work, branches, case and callers are the nextview360 skin's openings: the front page,
     * the other pages, the centred one, Cases, Brancher (with the search), a case (film and facts) and "ringet op".
     * lead = an ad's landing page: the problem as the heading, "Bliv ringet op" right under it, "Valgt af" and the
     * tiles' pictures in a phone beside it (they take turns).
     */
    variant: z.enum(["split", "image", "tiles", "minimal", "band", "showcase", "page", "pageCenter", "work", "branches", "case", "callers", "lead"]).default("split"),
    /** *ord* in the title is set apart (italic, the accent colour). */
    title: text(160),
    lead: text(400).optional(),
    actions: z.array(link).max(3).default([]),
    image: image.optional(),
    tiles: z.array(z.object({ title: text(60), image, href: safeHref.optional() })).max(4).default([]),
    /** A film under the opening (.mp4 on the site), plays muted on its own; image = its still. */
    video: filmSrc.optional(),
    /** A screen recording of the tour in a phone beside the heading (variant case), in place of the film in a browser frame. */
    reel: reelSchema.optional(),
    /** The same film in full quality, played when the visitor turns the sound on (on big screens). */
    videoHd: filmSrc.optional(),
    /** Where the muted film starts on the page, in seconds (picked in Arpo with its still); the skin's own default when left out. */
    videoStart: z.number().min(0).max(600).optional(),
    /** The line under the film or picture. */
    note: text(200).optional(),
    /** Small proof points under the buttons ("50+" rundvisninger leveret). */
    proof: z.array(z.object({ value: text(12), text: text(80) })).max(4).default([]),
    /** A fixed animation in place of the picture (nextview360 skin): "tfly" flies through the tiles' three pictures. */
    visual: z.enum(["tfly"]).optional(),
    /**
     * A headline per search word (an ad's landing page): when the address's utm_term (the ad's keyword) holds one of
     * the words, the title and lead are swapped for these - in the browser, from the address only, nothing stored. The
     * page itself (and Google) always has the ordinary title.
     */
    matches: z.array(z.object({ words: z.array(z.string().trim().toLowerCase().min(2).max(40)).min(1).max(8), title: text(160).min(1), lead: text(400).optional() })).max(6).default([]),
    /** "Bliv ringet op" in the opening (variant lead). */
    callback: callback.optional(),
    /** Up to three short lines with a tick under the lead (variant lead): what the call gives, never prices. */
    ticks: z.array(text(120)).max(3).default([]),
    /**
     * "Valgt af": real customers by name (only those who have said yes to being shown). On nextview360.dk Arpo puts
     * their logos in when the page is sent (lib/site-customers.ts); elsewhere the names are shown.
     */
    chosenBy: z.object({ label: text(40).default("Valgt af"), names: z.array(text(80)).min(1).max(16) }).optional(),
  }),
  z.object({
    ...blockBase,
    type: z.literal("facts"),
    variant: z.enum(["row", "cards"]).default("row"),
    title: text(120).optional(),
    intro: text(400).optional(),
    /** value = the big number ("50+", "24/7") - only true ones. */
    items: z.array(z.object({ value: text(12).optional(), title: text(80), text: text(300).optional() })).min(1).max(4),
  }),
  z.object({
    ...blockBase,
    type: z.literal("services"),
    variant: z.enum(["grid", "list", "numbered"]).default("grid"),
    title: text(120),
    intro: text(400).optional(),
    items: z
      .array(z.object({ title: text(80), text: text(300), href: safeHref.optional(), linkLabel: text(40).optional(), icon: z.enum(ICONS).optional(), image: image.optional(), label: text(80).optional(), note: text(160).optional() }))
      .min(1)
      .max(24),
    actions: z.array(link).max(2).default([]),
  }),
  z.object({
    ...blockBase,
    type: z.literal("textImage"),
    variant: z.enum(["imageLeft", "imageRight"]).default("imageLeft"),
    title: text(120),
    body: rich,
    image: image.optional(),
    steps: z.array(z.object({ title: text(60), text: text(200) })).max(6).default([]),
    actions: z.array(link).max(2).default([]),
  }),
  z.object({
    ...blockBase,
    type: z.literal("team"),
    variant: z.enum(["cards", "compact", "contact"]).default("cards"),
    title: text(120),
    intro: text(400).optional(),
    people: z
      .array(z.object({ name: text(80), role: text(120), phone: z.string().regex(/^\+?[\d\s]{6,20}$/).optional(), email: z.email().optional(), photo: image.optional(), areas: z.array(text(60)).max(6).default([]), /** Their LinkedIn profile (only linkedin.com addresses). */ linkedin: z.string().regex(/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[^\s"<>]{2,120}$/).optional() }))
      .min(1)
      .max(60),
    more: link.optional(),
  }),
  z.object({
    ...blockBase,
    type: z.literal("news"),
    variant: z.enum(["list", "cards"]).default("list"),
    title: text(120),
    items: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), title: text(200), href: safeHref.optional(), excerpt: text(300).optional() })).max(12),
    more: link.optional(),
  }),
  /**
   * A quiz that points the visitor to what fits them (an efterskole's lines, a gym's classes): each answer gives points
   * to one or more results (by their name), and the result with most points is shown. Worked out in the browser -
   * nothing is sent or stored.
   */
  z.object({
    ...blockBase,
    type: z.literal("quiz"),
    title: text(120),
    lead: text(400).optional(),
    questions: z
      .array(z.object({ q: text(160), answers: z.array(z.object({ label: text(100), to: z.array(text(60)).max(6).default([]) })).min(2).max(6) }))
      .min(1)
      .max(10),
    results: z.array(z.object({ name: text(60), text: text(500), action: link.optional() })).min(2).max(12),
    resultLabel: text(60).default("Det passer måske til dig"),
    alsoLabel: text(60).default("Kig også på"),
    submitLabel: text(40).default("Se mit resultat"),
    again: text(40).default("Tag quizzen igen"),
    missing: text(120).default("Svar på alle spørgsmålene først."),
  }),
  /**
   * "Hvad koster det?" for an efterskole: the family types their household income and other children under 18, and
   * sees the state's support per week (src/elevstotte.ts, the official rates) and, with the school's price, what they
   * pay. Worked out in the browser - the income is never sent or stored.
   */
  z.object({
    ...blockBase,
    type: z.literal("support"),
    title: text(120).default("Hvad koster et år hos os?"),
    lead: text(400).optional(),
    /** The school's price per week before support (kr.), to show what the family pays; 0 = not shown. */
    pricePerWeek: z.number().int().min(0).max(20000).optional(),
    /** Weeks in the school year, for the year's total. */
    weeks: z.number().int().min(0).max(52).optional(),
    /** Extra on top of the weekly price, e.g. "Hertil kommer indmeldelsesgebyr og rejser". */
    note: text(300).optional(),
  }),
  /**
   * Files to download (PDFs), fx "Materiale til fagfolk" for UU-vejledere and kommuner, with an optional contact
   * person for them. A file is one of the site's own (/site/u/<id>.pdf, uploaded in the Website-builder) or an https link.
   */
  z.object({
    ...blockBase,
    type: z.literal("files"),
    title: text(120).default("Materiale til fagfolk"),
    lead: text(400).optional(),
    items: z.array(z.object({ label: text(120), about: text(300).optional(), file: safeHref })).min(1).max(12),
    person: z
      .object({ name: text(80), role: text(80).optional(), phone: z.string().regex(/^\+?[\d\s]{6,20}$/).optional(), email: z.email().optional() })
      .optional(),
  }),
  /**
   * The privacy policy, written from what the site actually uses (src/components/blocks/Privacy.astro): who is
   * responsible, the forms and what they keep, the counting without cookies, the tags that only load after a yes,
   * outside services (maps, video, the tour), the family mails and the personal tour link, the rights and where to
   * complain. Every site has one: a site without a page with this block gets /privatlivspolitik by itself.
   */
  z.object({
    ...blockBase,
    type: z.literal("privacy"),
    title: text(120).default("Privatlivspolitik"),
    intro: text(400).optional(),
    /** How long messages are kept, in the business's own words (left out = "as long as needed, then deleted"). */
    retention: text(400).optional(),
    /** The business's own extra sections (fx about customers, employees or job applications). */
    extra: rich.optional(),
    /** When the policy was last changed (YYYY-MM-DD). */
    updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  z.object({ ...blockBase, type: z.literal("faq"), title: text(120), items: z.array(z.object({ q: text(200), a: rich })).min(1).max(20) }),
  /*
   * The nextview360 skin's own sections (site.skin): one block whose template picks the old site's markup; the texts,
   * pictures and links are its fields. Decorative mock-ups (the moving cards, the phone with the tour) are fixed
   * drawings chosen by `visual`, so nothing in them can be edited into something broken.
   */
  z.object({
    ...blockBase,
    type: z.literal("section"),
    template: z.enum(SECTION_TEMPLATES),
    variant: text(30).optional(),
    title: text(200).optional(),
    lead: text(800).optional(),
    body: rich.optional(),
    image: image.optional(),
    images: z.array(image).max(12).default([]),
    items: z.array(sectionItem).max(40).default([]),
    /** Short lines (the chips, the orbit's names, the "more" list). */
    list: z.array(text(120)).max(24).default([]),
    actions: z.array(link).max(3).default([]),
    note: text(400).optional(),
    visual: z.enum(SECTION_VISUALS).optional(),
  }),
  z.object({
    ...blockBase,
    type: z.literal("contact"),
    /** page = the skin's contact page opening (the heading, the details and the form side by side); callback = "Bliv ringet op", name and phone only. */
    variant: z.enum(["form", "info", "page", "callback"]).default("form"),
    /** callback: the person to call instead (left out = the business's phone). */
    caller: caller.optional(),
    /** How fast you answer ("Samme dag på hverdage"), with the contact details. */
    answerTime: text(60).optional(),
    title: text(120),
    lead: text(400).optional(),
    /** Which form fields to show (name and e-mail are always there). */
    fields: z.array(z.enum(["phone", "company", "message"])).default(["phone", "message"]),
    /** "Hvad er du interesseret i?" - left out = no such field. */
    interests: z.array(text(60)).max(8).default([]),
    /** An efterskole's questions (each left out = not asked): which line, which school year, and who is writing. */
    lines: z.array(text(60)).max(12).default([]),
    years: z.array(text(20)).max(4).default([]),
    askRole: z.boolean().default(false),
    /** Shown under the button, and after it's sent. */
    note: text(200).optional(),
    thanks: text(200).default("Tak! Vi har modtaget din besked og vender tilbage hurtigst muligt."),
    submitLabel: text(40).default("Send"),
    privacy: text(300).optional(),
  }),
  /** "Ønsk et besøg": the family says which days and times suit them (and the line, school year, who is writing); the school picks a time in Arpo. */
  z.object({
    ...blockBase,
    type: z.literal("visit"),
    title: text(120),
    lead: text(400).optional(),
    lines: z.array(text(60)).max(12).default([]),
    years: z.array(text(20)).max(4).default([]),
    askRole: z.boolean().default(true),
    /** The times of day to tick ("Formiddag", "Eftermiddag"). */
    times: z.array(text(30)).max(4).default(["Formiddag", "Eftermiddag"]),
    /** How many days they can suggest (1-3). */
    days: z.number().int().min(1).max(3).default(3),
    note: text(200).optional(),
    thanks: text(200).default("Tak! Vi vender tilbage med et tidspunkt, der passer."),
    submitLabel: text(40).default("Send ønske om besøg"),
    privacy: text(300).optional(),
  }),
  /**
   * Ledige stillinger: each opens to its full text, with a button to apply (a mail or the customer's own job page). With
   * a "posted" date, Google Jobs can show it (JobPosting); a position past its deadline when the site is built says so
   * and is left out of Google Jobs.
   */
  z.object({
    ...blockBase,
    type: z.literal("jobs"),
    title: text(120),
    intro: text(400).optional(),
    items: z
      .array(
        z.object({
          title: text(120),
          employment: z.enum(["fuldtid", "deltid", "elev", "praktik", "fritid", "vikar"]).default("fuldtid"),
          place: text(120).optional(),
          start: text(60).optional(),
          posted: day.optional(),
          deadline: day.optional(),
          body: text(5000),
          apply: link.optional(),
        })
      )
      .max(12)
      .default([]),
    /** Shown when there are no positions. */
    empty: text(300).default("Vi har ingen ledige stillinger lige nu. Du er velkommen til at sende en uopfordret ansøgning."),
    more: link.optional(),
  }),
  /**
   * Booking: what can be booked (with time and price) and a button to the customer's own booking system. Nothing from
   * that system is loaded on the page; it opens when the visitor clicks, so no cookies come with it.
   */
  z.object({
    ...blockBase,
    type: z.literal("booking"),
    title: text(120),
    intro: text(400).optional(),
    action: link,
    items: z.array(z.object({ name: text(80), duration: text(40).optional(), price: text(40).optional(), href: safeHref.optional() })).max(12).default([]),
    /** "Eller ring" with the business's phone under the button. */
    call: z.boolean().default(true),
    note: text(200).optional(),
  }),
  z.object({ ...blockBase, type: z.literal("signup"), title: text(120), lead: text(400).optional(), topic: z.string().regex(/^[a-z0-9-]{1,40}$/), submitLabel: text(40).default("Giv mig besked") }),
  z.object({
    ...blockBase,
    type: z.literal("cta"),
    variant: z.enum(["band", "dark"]).default("dark"),
    title: text(200),
    text: text(300).optional(),
    actions: z.array(link).min(1).max(2),
    /** Up to three portraits next to the text (the people the visitor will talk to). */
    people: z.array(image).max(3).default([]),
  }),
  z.object({ ...blockBase, type: z.literal("steps"), title: text(120), intro: text(400).optional(), items: z.array(z.object({ title: text(80), text: text(300) })).min(2).max(8) }),
  z.object({
    ...blockBase,
    type: z.literal("pricing"),
    title: text(120).optional(),
    intro: text(400).optional(),
    plans: z
      .array(
        z.object({
          name: text(60),
          badge: text(30).optional(),
          price: text(30),
          unit: text(30).optional(),
          note: text(120).optional(),
          features: z.array(text(120)).max(10).default([]),
          action: link.optional(),
          featured: z.boolean().default(false),
        })
      )
      .min(1)
      .max(4),
    footnote: text(200).optional(),
  }),
  z.object({ ...blockBase, type: z.literal("text"), title: text(120).optional(), body: rich }),
  /**
   * Webshop (Shopify): the shop's products as cards, each with a button straight to the product or its checkout in the
   * shop. No script from the shop and no cookies on the site - the visitor goes over to the shop to buy. Every link must
   * go to the shop's own domain.
   */
  z
    .object({
      ...blockBase,
      type: z.literal("shop"),
      title: text(120).optional(),
      intro: text(400).optional(),
      /** The shop's domain, e.g. butik.dk or navn.myshopify.com. */
      store: z.string().trim().toLowerCase().regex(/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/),
      buttonLabel: text(30).default("Køb"),
      items: z
        .array(z.object({ name: text(120), price: text(40).optional(), note: text(160).optional(), image: image.optional(), href: safeHref }))
        .min(1)
        .max(24),
      /** "Se hele butikken". */
      more: link.optional(),
    })
    .superRefine((b, c) => {
      const ok = (h: string) => {
        try {
          const u = new URL(h);
          return u.protocol === "https:" && (u.hostname === b.store || u.hostname === `www.${b.store}`);
        } catch {
          return false;
        }
      };
      b.items.forEach((it, i) => !ok(it.href) && c.addIssue({ code: "custom", path: ["items", i, "href"], message: "Linket skal gå til butikken selv (https)" }));
      if (b.more && !ok(b.more.href)) c.addIssue({ code: "custom", path: ["more", "href"], message: "Linket skal gå til butikken selv (https)" });
    }),
  /** Kundens egen kode (src/kode-rules.ts): the component sites/<site>/kode/<name>.astro, with what it needs to say in data. */
  z.object({
    ...blockBase,
    type: z.literal("kode"),
    name: z.string().regex(/^[A-Z][A-Za-z0-9]{1,40}$/),
    title: text(120).optional(),
    data: z
      .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/), z.union([text(2000), z.number().finite(), z.boolean()]))
      .refine((d) => Object.keys(d).length <= 40, "Højst 40 felter")
      .default({}),
  }),
  z.object({
    ...blockBase,
    type: z.literal("gallery"),
    /** grid = all at once; swipe = a row you swipe through on phones (and scroll on computers). */
    variant: z.enum(["grid", "swipe"]).default("grid"),
    title: text(120).optional(),
    intro: text(400).optional(),
    images: z.array(image).min(1).max(24),
  }),
  z.object({
    ...blockBase,
    type: z.literal("reviews"),
    variant: z.enum(["cards", "quote"]).default("cards"),
    title: text(120).optional(),
    intro: text(400).optional(),
    /** Only real ones, given with permission - written by the customer's customers, never by us or an AI. */
    items: z
      .array(z.object({ quote: text(600), name: text(80), role: text(120).optional(), rating: z.number().int().min(1).max(5).optional(), source: text(40).optional(), photo: image.optional() }))
      .min(1)
      .max(12),
    more: link.optional(),
  }),
  z.object({
    ...blockBase,
    type: z.literal("hours"),
    title: text(120),
    intro: text(400).optional(),
    /** "Mandag-torsdag" / "8-16"; one line per row, in the order they're read. */
    rows: z.array(z.object({ label: text(60), time: text(60) })).min(1).max(14),
    note: text(200).optional(),
    /** Shows the business's address, phone and e-mail next to the hours. */
    contact: z.boolean().default(true),
  }),
  z.object({
    ...blockBase,
    type: z.literal("map"),
    title: text(120).optional(),
    intro: text(400).optional(),
    /** Where to point the map; left out = the business's own address. */
    address: text(200).optional(),
    /** The map is fetched from Google only when the visitor clicks (no request to Google before that). */
    label: text(40).default("Vis kortet"),
  }),
  z.object({
    ...blockBase,
    type: z.literal("video"),
    title: text(120).optional(),
    intro: text(400).optional(),
    /** YouTube or Vimeo, or a video file on the site (.mp4). Only played when the visitor clicks. */
    url: z.string().trim().max(300).refine((v) => videoOf(v) !== null, "Video skal være et YouTube- eller Vimeo-link eller en .mp4-fil på siden"),
    /** The still shown before it plays (no picture = a plain box, so nothing is fetched from YouTube before the click). */
    poster: image.optional(),
    label: text(40).default("Afspil video"),
  }),
  z.object({
    ...blockBase,
    type: z.literal("tour"),
    title: text(120).optional(),
    intro: text(400).optional(),
    /** The 360° tour: tour.nextview360.dk/<tour> or a Matterport link. Loaded only when the visitor clicks. */
    url: z.string().trim().max(300).refine((v) => tourOf(v) !== null, "Rundvisningen skal være et link til tour.nextview360.dk eller my.matterport.com"),
    poster: image.optional(),
    label: text(40).default("Se stedet i 360°"),
  }),
  z.object({
    ...blockBase,
    /**
     * Tours we have made, on laptops gliding past (an ad's landing page): a tap opens the tour in a layer on the page -
     * full screen on a phone, the back button closes it - with "Ring" and "Bliv ringet op" in its top bar, never over
     * the tour. Only tours from our own tour engine (tour.nextview360.dk), never anything else in the frame.
     */
    type: z.literal("tours"),
    title: text(120),
    intro: text(400).optional(),
    items: z
      .array(z.object({ name: text(80), url: z.string().trim().max(300).refine((v) => ownTourOf(v) !== null, "Touren skal være et link til tour.nextview360.dk"), image }))
      .min(2)
      .max(10),
    /** The person in the top bar and the buttons (left out = the business's phone, without a name). */
    caller: caller.optional(),
    hint: text(40).default("Tryk og gå rundt"),
  }),
  z.object({
    ...blockBase,
    type: z.literal("logos"),
    title: text(120).optional(),
    intro: text(400).optional(),
    /** Customers, partners or certifications - only with their permission. */
    items: z.array(z.object({ image, href: safeHref.optional() })).min(2).max(24),
  }),
]);

export const pageSchema = z.object({
  /** The page's path, "" = the front page, "omraader/energi" = /omraader/energi. */
  slug: z.string().regex(/^([a-z0-9-]+(\/[a-z0-9-]+)*)?$/),
  /** In Google and on the tab (keep it under ~60 characters). */
  title: text(70),
  /** The text under the title in Google (~120-160 characters). */
  description: text(170),
  /** In the menu, in this order (left out = not in the menu). */
  nav: z
    .object({
      label: text(30),
      order: z.number().int(),
      /** The skin's menu: the dropdown the page sits in ("Løsninger", "Brancher"), and the line under it there. */
      group: text(30).optional(),
      note: text(80).optional(),
    })
    .optional(),
  noindex: z.boolean().default(false),
  /** An ad's landing page: no menu, the logo and phone only at the top, and "Ring selv op" / "Bliv ringet op" at the bottom on phones. */
  bare: z.boolean().default(false),
  /** The page's short name in the breadcrumb (left out = its menu label, else its title). */
  crumb: text(60).optional(),
  blocks: z.array(blockSchema).min(1).max(30),
});

export const siteSchema = z.object({
  /** Arpo's id for the site (used by forms, tracking and consent). */
  id: z.string().regex(/^[a-z0-9-]{2,60}$/),
  domain: z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
  /** The language the content is written in. */
  language: z.enum(LANGS).default("da"),
  /** Extra languages: the same site at /<code>/... with a language switcher and hreflang (src/i18n.ts). */
  languages: z.array(z.enum(LANGS)).max(8).default([]),
  /**
   * Per extra language: texts = the original text -> its translation (a text without one is shown as it is), and
   * slugs = a page's slug -> its address in that language (left out = the same as the original).
   */
  translations: z
    .partialRecord(
      z.enum(LANGS),
      z.object({
        texts: z.record(z.string().max(6000), z.string().trim().max(6000)).default({}),
        slugs: z.record(z.string().max(200), z.string().trim().regex(/^[a-z0-9-]+(\/[a-z0-9-]+)*$/, "Adressen må kun have små bogstaver, tal, - og /")).default({}),
      })
    )
    .default({}),
  business: z.object({
    name: text(120),
    shortName: text(40).optional(),
    /** schema.org type: LegalService, LocalBusiness, School, Restaurant, Store … */
    kind: z.string().regex(/^[A-Za-z]{3,40}$/).default("LocalBusiness"),
    phone: z.string().regex(/^\+?[\d\s]{6,20}$/).optional(),
    email: z.email().optional(),
    cvr: z.string().regex(/^\d{8}$/).optional(),
    address: z.object({ street: text(120), zip: text(10), city: text(60), country: z.string().length(2).default("DK") }).optional(),
    /** One or two sentences about the business - for Google, AI answers (llms.txt) and the footer. */
    about: text(500),
    logo: image.optional(),
    /** The logo on dark backgrounds (the footer, a dark hero). */
    logoLight: image.optional(),
    /** The site's own picture when it's shared (Open Graph), https or a file on the site. */
    shareImage: safeSrc.optional(),
    social: z.array(link).max(6).default([]),
    /** Facts AI answers can quote (awards, rankings, numbers) - only true ones. */
    facts: z.array(text(200)).max(10).default([]),
  }),
  /** Fonts the site has bought (see ownFont); a theme uses one by naming its family. */
  ownFonts: z.array(ownFont).max(4).default([]),
  /** A whole design of its own instead of the engine's (only nextview360.dk's own site has one). */
  skin: z.enum(["nextview360"]).optional(),
  /** The design directions; `theme` is the one in use. */
  themes: z.record(z.string().regex(/^[a-z0-9-]{1,30}$/), themeSchema),
  theme: z.string(),
  /** Where forms, the counter and the consent log go (Arpo). Left out = forms fall back to e-mail, nothing is counted. */
  endpoints: z.object({ base: z.string().regex(/^https:\/\/[a-z0-9.-]+(:\d+)?$/) }).optional(),
  /** Google/Meta/LinkedIn - loaded only after the visitor says yes (src/components/Consent.astro). */
  tags: z
    .object({
      ga4: z.string().regex(/^G-[A-Z0-9]{4,12}$/).optional(),
      googleAds: z.string().regex(/^AW-\d{6,12}$/).optional(),
      metaPixel: z.string().regex(/^\d{8,20}$/).optional(),
      /** Meta's automatic events (clicks on buttons and links, found by Meta itself) - off unless set; never on sites about health. */
      metaAuto: z.boolean().optional(),
      linkedin: z.string().regex(/^\d{4,12}$/).optional(),
      /** Google Search Console's ownership check (the content of its google-site-verification meta tag) - a meta tag only, no script. */
      googleVerification: z.string().regex(/^[A-Za-z0-9_-]{20,80}$/).optional(),
      /** Bing Webmaster Tools' ownership check (msvalidate.01) - a meta tag only. */
      bingVerification: z.string().regex(/^[A-Fa-f0-9]{32}$/).optional(),
    })
    .default({}),
  /** The call button on phones (sticky at the bottom) and in the top bar. */
  callButton: z.boolean().default(true),
  /**
   * "Læs op": a button that reads the page aloud with the visitor's own browser voice (nothing is sent anywhere,
   * no cookies). For visitors who find long text hard - e.g. a special efterskole's young people and parents.
   */
  readAloud: z.boolean().default(false),
  /** The main button in the top bar and next to the call button on phones. */
  header: z.object({ cta: link.optional() }).prefault({}),
  footer: z
    .object({
      tagline: text(120).optional(),
      /** Extra link columns (the menu and the contact details are always there). */
      columns: z.array(z.object({ title: text(40), links: z.array(link).max(10) })).max(4).default([]),
      /** The skin's button under the contact details. */
      cta: link.optional(),
      /** Extra links in the bottom line, next to the copyright. */
      bottom: z.array(link).max(4).default([]),
    })
    .prefault({}),
  pages: z.array(pageSchema).min(1).max(500),
  /**
   * The moving list: the old site's addresses and where they go now (301), so Google keeps the rankings
   * and old links still work. Written into Cloudflare's _redirects when the site is published.
   */
  redirects: z
    .array(
      z.object({
        from: z.string().trim().max(300).regex(/^\/[A-Za-z0-9\-._~%/]*$/, "Den gamle adresse skal være en sti, fx /om-os.html"),
        to: z.string().trim().max(300).regex(/^(\/[A-Za-z0-9\-._~%/#]*|https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9\-._~%/#?=&]*)?)$/, "Den nye adresse skal være en sti på siden eller https"),
      })
    )
    .max(500)
    .default([]),
}).superRefine((site, ctx) => {
  // A quiz answer must point at results that exist (by name), or it gives nobody points.
  site.pages.forEach((p, pi) =>
    p.blocks.forEach((b, bi) => {
      if (b.type !== "quiz") return;
      const names = new Set(b.results.map((r) => r.name.trim().toLowerCase()));
      b.questions.forEach((q, qi) =>
        q.answers.forEach((a, ai) =>
          a.to.forEach((t) => {
            if (!names.has(t.trim().toLowerCase())) ctx.addIssue({ code: "custom", path: ["pages", pi, "blocks", bi, "questions", qi, "answers", ai, "to"], message: `"${t}" er ikke et af quizzens resultater` });
          })
        )
      );
    })
  );
  if (site.languages.includes(site.language)) ctx.addIssue({ code: "custom", path: ["languages"], message: "Sidens eget sprog skal ikke også stå som ekstra sprog" });
  for (const [lang, t] of Object.entries(site.translations)) {
    if (t && Object.keys(t.texts).length > 5000) ctx.addIssue({ code: "custom", path: ["translations", lang, "texts"], message: "Højst 5000 oversatte tekster pr. sprog" });
  }
  if (!site.themes[site.theme]) ctx.addIssue({ code: "custom", path: ["theme"], message: `Designet "${site.theme}" findes ikke i themes` });
  // A theme's fonts must be ones the engine has or the site has bought.
  const fonts = new Set<string>([...FONTS, ...site.ownFonts.map((f) => f.family)]);
  for (const [name, t] of Object.entries(site.themes))
    for (const k of ["heading", "body"] as const)
      if (!fonts.has(t.fonts[k])) ctx.addIssue({ code: "custom", path: ["themes", name, "fonts", k], message: `Skriften "${t.fonts[k]}" findes ikke (hverken i motoren eller blandt sidens købte skrifter)` });
  const seen = new Set<string>();
  site.pages.forEach((p, i) => {
    if (seen.has(p.slug)) ctx.addIssue({ code: "custom", path: ["pages", i, "slug"], message: `To sider har adressen "/${p.slug}"` });
    seen.add(p.slug);
  });
  if (!seen.has("")) ctx.addIssue({ code: "custom", path: ["pages"], message: "Der mangler en forside (slug \"\")" });
  const from = new Set<string>();
  site.redirects.forEach((r, i) => {
    const key = r.from.replace(/\/+$/, "") || "/";
    if (from.has(key)) ctx.addIssue({ code: "custom", path: ["redirects", i, "from"], message: `${r.from} står to gange i flyttelisten` });
    from.add(key);
    // A live page must never be sent away (it would vanish), and a redirect may not point at itself.
    if (seen.has(key.slice(1))) ctx.addIssue({ code: "custom", path: ["redirects", i, "from"], message: `${r.from} er en side på den nye hjemmeside` });
    if ((r.to.replace(/\/+$/, "") || "/") === key) ctx.addIssue({ code: "custom", path: ["redirects", i, "to"], message: `${r.from} peger på sig selv` });
  });
}).transform((site) => {
  // Every site has a privacy policy: one written from what the site uses, unless it has its own page for it.
  if (site.pages.some((p) => p.slug === PRIVACY_SLUG || p.blocks.some((b) => b.type === "privacy"))) return site;
  const page: Page = {
    slug: PRIVACY_SLUG,
    title: `Privatlivspolitik - ${site.business.shortName || site.business.name}`.slice(0, 70),
    description: `Sådan behandler ${site.business.name} dine personoplysninger, og hvilke rettigheder du har.`.slice(0, 170),
    noindex: false,
    bare: false,
    crumb: "Privatlivspolitik",
    blocks: [{ type: "privacy", tone: "plain", title: "Privatlivspolitik" }],
  };
  return { ...site, pages: [...site.pages, page] };
});

/** Where the privacy policy made by itself lives. */
export const PRIVACY_SLUG = "privatlivspolitik";
/** The page with the site's privacy policy (the one with the block, else /privatlivspolitik). */
export const privacyPage = (site: { pages: Page[] }) => site.pages.find((p) => p.blocks.some((b) => b.type === "privacy")) ?? site.pages.find((p) => p.slug === PRIVACY_SLUG) ?? null;

export type Site = z.output<typeof siteSchema>;
export type Theme = z.infer<typeof themeSchema>;
export type Page = z.infer<typeof pageSchema>;
export type Block = z.infer<typeof blockSchema>;
