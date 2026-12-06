import { z } from "astro/zod";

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
/** A picture: https or a file on the site. */
export const safeSrc = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^(https:\/\/|\/(?!\/))/i.test(v), "Billede skal være https eller en fil på siden");
const color = z.string().trim().regex(/^#[0-9a-f]{3,8}$/i, "Farve skal være #rrggbb");
const image = z.object({ src: safeSrc, alt: text(200), caption: text(200).optional() });
const link = z.object({ label: text(60), href: safeHref });
/** Rich text: paragraphs, - lists, **fed**, *kursiv* and [links](https://…). */
const rich = text(6000);

/** Fonts the engine has as its own files (no calls to Google). */
export const FONTS = ["Hanken Grotesk", "Newsreader", "Inter", "Fraunces", "DM Sans", "Manrope", "Source Serif 4", "Plus Jakarta Sans"] as const;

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
  fonts: z.object({ heading: z.enum(FONTS), body: z.enum(FONTS), headingWeight: z.number().int().min(300).max(900).default(600) }),
  /** Corners: 0 = sharp, 999 = pills (buttons). */
  radius: z.object({ button: z.number().min(0).max(999).default(6), card: z.number().min(0).max(40).default(12) }),
  /** Base size of body text in px, and how much bigger headings get. */
  scale: z.object({ body: z.number().min(15).max(20).default(17), heading: z.number().min(1.1).max(1.6).default(1.3) }).prefault({}),
  /** Section spacing. */
  density: z.enum(["airy", "normal", "compact"]).default("normal"),
  headingCase: z.enum(["normal", "tight"]).default("normal"),
});

/** Icons the engine draws itself (line icons, src/icons.ts). */
export const ICONS = ["camera", "screen", "chart", "map", "star", "heart", "building", "school", "tent", "sun", "phone", "mail", "check", "clock", "people", "globe", "key", "leaf", "shield", "cart"] as const;

const blockBase = {
  id: z.string().trim().max(40).optional(),
  anchor: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
  /** The small line above the heading. */
  eyebrow: text(60).optional(),
  /** The section's background: the page's own, the soft colour or the dark one. */
  tone: z.enum(["plain", "soft", "dark"]).default("plain"),
};

export const blockSchema = z.discriminatedUnion("type", [
  z.object({
    ...blockBase,
    type: z.literal("hero"),
    variant: z.enum(["split", "image", "tiles", "minimal", "band"]).default("split"),
    /** *ord* in the title is set apart (italic, the accent colour). */
    title: text(160),
    lead: text(400).optional(),
    actions: z.array(link).max(3).default([]),
    image: image.optional(),
    tiles: z.array(z.object({ title: text(60), image, href: safeHref.optional() })).max(4).default([]),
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
    variant: z.enum(["cards", "compact"]).default("cards"),
    title: text(120),
    intro: text(400).optional(),
    people: z
      .array(z.object({ name: text(80), role: text(120), phone: z.string().regex(/^\+?[\d\s]{6,20}$/).optional(), email: z.email().optional(), photo: image.optional(), areas: z.array(text(60)).max(6).default([]) }))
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
  z.object({ ...blockBase, type: z.literal("faq"), title: text(120), items: z.array(z.object({ q: text(200), a: rich })).min(1).max(20) }),
  z.object({
    ...blockBase,
    type: z.literal("contact"),
    variant: z.enum(["form", "info"]).default("form"),
    title: text(120),
    lead: text(400).optional(),
    /** Which form fields to show (name and e-mail are always there). */
    fields: z.array(z.enum(["phone", "company", "message"])).default(["phone", "message"]),
    /** "Hvad er du interesseret i?" - left out = no such field. */
    interests: z.array(text(60)).max(8).default([]),
    /** Shown under the button, and after it's sent. */
    note: text(200).optional(),
    thanks: text(200).default("Tak! Vi har modtaget din besked og vender tilbage hurtigst muligt."),
    submitLabel: text(40).default("Send"),
    privacy: text(300).optional(),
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
]);

export const pageSchema = z.object({
  /** The page's path, "" = the front page, "omraader/energi" = /omraader/energi. */
  slug: z.string().regex(/^([a-z0-9-]+(\/[a-z0-9-]+)*)?$/),
  /** In Google and on the tab (keep it under ~60 characters). */
  title: text(70),
  /** The text under the title in Google (~120-160 characters). */
  description: text(170),
  /** In the menu, in this order (left out = not in the menu). */
  nav: z.object({ label: text(30), order: z.number().int() }).optional(),
  noindex: z.boolean().default(false),
  blocks: z.array(blockSchema).min(1).max(30),
});

export const siteSchema = z.object({
  /** Arpo's id for the site (used by forms, tracking and consent). */
  id: z.string().regex(/^[a-z0-9-]{2,60}$/),
  domain: z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
  language: z.enum(["da", "en", "de", "sv", "no"]).default("da"),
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
      linkedin: z.string().regex(/^\d{4,12}$/).optional(),
      /** Google Search Console's ownership check (the content of its google-site-verification meta tag) - a meta tag only, no script. */
      googleVerification: z.string().regex(/^[A-Za-z0-9_-]{20,80}$/).optional(),
      /** Bing Webmaster Tools' ownership check (msvalidate.01) - a meta tag only. */
      bingVerification: z.string().regex(/^[A-Fa-f0-9]{32}$/).optional(),
    })
    .default({}),
  /** The call button on phones (sticky at the bottom) and in the top bar. */
  callButton: z.boolean().default(true),
  /** The main button in the top bar and next to the call button on phones. */
  header: z.object({ cta: link.optional() }).prefault({}),
  footer: z
    .object({
      tagline: text(120).optional(),
      /** Extra link columns (the menu and the contact details are always there). */
      columns: z.array(z.object({ title: text(40), links: z.array(link).max(10) })).max(3).default([]),
    })
    .prefault({}),
  pages: z.array(pageSchema).min(1).max(500),
}).superRefine((site, ctx) => {
  if (!site.themes[site.theme]) ctx.addIssue({ code: "custom", path: ["theme"], message: `Designet "${site.theme}" findes ikke i themes` });
  const seen = new Set<string>();
  site.pages.forEach((p, i) => {
    if (seen.has(p.slug)) ctx.addIssue({ code: "custom", path: ["pages", i, "slug"], message: `To sider har adressen "/${p.slug}"` });
    seen.add(p.slug);
  });
  if (!seen.has("")) ctx.addIssue({ code: "custom", path: ["pages"], message: "Der mangler en forside (slug \"\")" });
});

export type Site = z.infer<typeof siteSchema>;
export type Theme = z.infer<typeof themeSchema>;
export type Page = z.infer<typeof pageSchema>;
export type Block = z.infer<typeof blockSchema>;
