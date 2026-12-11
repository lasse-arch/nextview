import { z } from "zod";
import { FONTS, type SiteTheme } from "@/lib/sites/content";
import { premiumFont, PREMIUM_FONTS } from "@/lib/sites/premium-fonts";
import { contrast, distance, isUnchangedPreset, luminance, mix } from "@/lib/sites/design-presets";
import { isAiColour } from "@/lib/sites/distinct";

/*
 * A design direction as nextviewAI gives it (a "bud"), and how it becomes a
 * direction the engine takes: the customer's colour stays the accent, text is
 * readable on every background (WCAG contrast), the numbers are within what
 * the engine takes. Shared by "Nye bud fra nextviewAI" (site-directions.ts)
 * and the design import (site-import.ts).
 */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const Bud = z.object({
  name: z.string(),
  /** Why this direction - shown to the customer. */
  note: z.string(),
  /** What is different from the chosen direction, in one sentence for the team. */
  changed: z.string(),
  colors: z.object({ background: hex, surface: hex, ink: hex, muted: hex, accent: hex, soft: hex, dark: hex }),
  headingFont: z.enum(FONTS),
  bodyFont: z.enum(FONTS),
  headingWeight: z.number().int(),
  buttonRadius: z.number().int(),
  cardRadius: z.number().int(),
  density: z.enum(["airy", "normal", "compact"]),
  headingCase: z.enum(["normal", "tight"]),
  bodySize: z.number(),
  headingScale: z.number(),
});
/** The bud schema for a site: the engine's fonts plus the fonts the site has bought (schema ownFonts), so nextviewAI can pick those too. */
export const budWith = (own: string[]) => {
  const all = [...new Set([...FONTS, ...own])] as [string, ...string[]];
  return Bud.extend({ headingFont: z.enum(all), bodyFont: z.enum(all), buyHeading: z.enum(["", ...PREMIUM_FONTS.map((f) => f.name)] as [string, ...string[]]) });
};
export type BudOut = Omit<z.infer<typeof Bud>, "headingFont" | "bodyFont"> & { headingFont: string; bodyFont: string; buyHeading?: string };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const words = (s: string, n: number) => s.replace(/\s*[·—|]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, n);

/** fg pushed towards black or white until it reads on every one of bgs. */
function readable(fg: string, bgs: string[], min: number) {
  if (bgs.every((b) => contrast(fg, b) >= min)) return fg;
  const target = luminance(bgs[0]) > 0.4 ? "#000000" : "#ffffff";
  for (let t = 0.1; t < 1; t += 0.1) {
    const c = mix(fg, target, t);
    if (bgs.every((b) => contrast(c, b) >= min)) return c;
  }
  return target;
}

/** A bud as a direction the engine takes, readable, in the customer's colour. */
export function toTheme(b: BudOut, brand: string[]): SiteTheme {
  const c = Object.fromEntries(Object.entries(b.colors).map(([k, v]) => [k, v.toLowerCase()])) as BudOut["colors"];
  const accent = brand.length && !brand.some((x) => distance(x, c.accent) < 60) ? brand[0] : c.accent;
  const background = c.background;
  // A soft background close enough to the page's that the ink still reads on it.
  const soft = contrast(c.ink, c.soft) >= 4.5 ? c.soft : mix(c.soft, background, 0.6);
  const ink = readable(c.ink, [background, c.surface, soft], 7);
  const muted = readable(c.muted, [background, c.surface], 4.5);
  const dark = readable(c.dark, ["#ffffff"], 7);
  return {
    name: words(b.name, 60) || "Nyt bud",
    note: words(b.note, 600),
    colors: { background, surface: c.surface, ink, muted, accent, accentInk: contrast(accent, "#ffffff") >= 4.5 ? "#ffffff" : "#111111", soft, dark },
    fonts: { heading: premiumFont(b.buyHeading)?.draftAs ?? b.headingFont, body: b.bodyFont, headingWeight: clamp(Math.round(b.headingWeight / 100), 3, 9) * 100, ...(premiumFont(b.buyHeading) ? { buy: b.buyHeading } : {}) },
    radius: { button: b.buttonRadius >= 100 ? 999 : clamp(Math.round(b.buttonRadius), 0, 40), card: clamp(Math.round(b.cardRadius), 0, 40) },
    scale: { body: clamp(Math.round(b.bodySize), 15, 20), heading: Math.round(clamp(b.headingScale, 1.1, 1.6) * 100) / 100 },
    density: b.density,
    headingCase: b.headingCase,
  };
}

/** What makes a bud unusable (the særpræg check's design rules) - sent back once to be fixed. */
export function problems(t: SiteTheme, brand: string[]): string[] {
  const out: string[] = [];
  if (t.fonts.heading === "Inter" && t.fonts.body === "Inter") out.push(`"${t.name}" bruger Inter til både overskrifter og tekst`);
  if (!brand.length && isAiColour(t.colors.accent)) out.push(`"${t.name}" har en indigo/violet/knap-blå accent (${t.colors.accent})`);
  if (isUnchangedPreset(t)) out.push(`"${t.name}" er et uændret udgangspunkt`);
  return out;
}

