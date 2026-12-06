import type { SiteTheme } from "./content";
import { FONTS } from "./content";
import { contrast, mix } from "./design-presets";

/*
 * Inspiration (the Design stage): sites the customer likes - competitors or
 * something from another trade - read by Arpo (lib/sites/inspiration-run.ts)
 * and described by nextviewAI in four parts: the structure (pages and the
 * front page's order, in the engine's blocks), the design (colours, type,
 * air, corners), the functions (in the engine's blocks, or missing) and the
 * tone. The team mixes across them - the structure from one, the design from
 * another, a function from a third - into a new direction and structure in
 * our engine. Principles, never a copy: no text, picture or logo is taken,
 * the customer's own colour stays the accent, and the særpræg check (distinct.ts)
 * goes red when the structure and the design come from the same site.
 * Pure code (editor and server).
 */

/** The engine's blocks nextviewAI may map a section or function to. */
export const MIX_BLOCKS = ["hero", "facts", "services", "textImage", "team", "news", "faq", "contact", "signup", "cta", "steps", "pricing", "text", "gallery", "reviews", "hours", "map", "video", "tour", "logos"] as const;
export type MixBlock = (typeof MIX_BLOCKS)[number];

export type InspirationResult = {
  summary: string;
  strengths: string[];
  structure: { pages: { name: string; purpose: string }[]; front: { section: string; block: MixBlock | "andet" }[] };
  design: {
    colors: { background: string; surface: string; ink: string; muted: string; accent: string; soft: string; dark: string };
    headingFont: (typeof FONTS)[number];
    bodyFont: (typeof FONTS)[number];
    headingWeight: number;
    fontsSeen: string;
    density: "airy" | "normal" | "compact";
    buttonRadius: number;
    cardRadius: number;
    headingCase: "normal" | "tight";
    imagery: string;
    feel: string[];
  };
  functions: { name: string; what: string; block: MixBlock | "mangler" }[];
  tone: { words: string[]; description: string };
};

export type Inspiration = { id: string; url: string; host: string; status: "RUNNING" | "DONE" | "FAILED"; result: InspirationResult | null; error: string | null; at: string };

/** Where each part of the mix comes from (the hosts) - kept in the strategy, so the særpræg check can see it. */
export type MixSources = { structure: string; design: string; tone: string };
export const EMPTY_MIX: MixSources = { structure: "", design: "", tone: "" };

/** A run that never finished (the function was stopped) counts as failed after this. */
export const INSPIRATION_STALE_MS = 6 * 60_000;
export const MAX_INSPIRATIONS = 6;

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
export const pageSlug = (name: string) => slugify(name);

/**
 * A direction from one site's design: its colours, type and shape - with the
 * customer's own colour as the accent when there is one (the soft and dark
 * colours drawn from it), so it is theirs and not the other site's.
 */
export function themeFromInspiration(d: InspirationResult["design"], host: string, brand: string | undefined, structureHost: string): SiteTheme {
  const accent = brand ?? d.colors.accent;
  const c = d.colors;
  return {
    name: `Mix: ${host}`.slice(0, 60),
    note: `Luft, skrift og former som ${host}${structureHost && structureHost !== host ? `, opbygning som ${structureHost}` : ""}${brand ? ", i jeres egen farve" : ""}.`,
    colors: {
      background: c.background,
      surface: c.surface,
      ink: c.ink,
      muted: c.muted,
      accent,
      accentInk: contrast(accent, "#ffffff") >= 4.5 ? "#ffffff" : "#111111",
      soft: brand ? mix(brand, c.background, 0.9) : c.soft,
      dark: brand ? mix(brand, "#0b0b0b", 0.78) : c.dark,
    },
    fonts: { heading: d.headingFont, body: d.bodyFont, headingWeight: d.headingWeight },
    radius: { button: d.buttonRadius, card: d.cardRadius },
    scale: { body: d.density === "airy" ? 18 : 17, heading: d.headingCase === "tight" ? 1.45 : 1.3 },
    density: d.density,
    headingCase: d.headingCase,
  };
}

/** The mix is a copy when the structure and the design are the same site's. */
export const mixIsCopy = (m: MixSources) => Boolean(m.structure) && m.structure === m.design;
