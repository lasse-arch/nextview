import type { SiteTheme } from "./content";

/*
 * Starting points for a design direction - deliberately far apart, so a
 * choice between directions is a real one. They are starting points, not
 * designs: the særpræg check flags a direction that is still an unchanged
 * preset, and the accent should become the customer's own colour
 * (themeFromBrand does that from the strategy's colours).
 */

export const PRESETS: { key: string; theme: SiteTheme }[] = [
  {
    key: "redaktionel",
    theme: {
      name: "Redaktionel",
      note: "Serif-overskrifter og papirfarvet baggrund: for dem, der har noget at fortælle (advokater, skoler, kultur).",
      colors: { background: "#f7f4ee", surface: "#fffdf9", ink: "#1f1b16", muted: "#5b5348", accent: "#9b2c1d", accentInk: "#ffffff", soft: "#efe9df", dark: "#231d17" },
      fonts: { heading: "Newsreader", body: "Hanken Grotesk", headingWeight: 500 },
      radius: { button: 2, card: 4 },
      scale: { body: 18, heading: 1.4 },
      density: "airy",
      headingCase: "normal",
    },
  },
  {
    key: "nordisk",
    theme: {
      name: "Nordisk ro",
      note: "Dæmpede naturfarver og meget luft: for steder, man skal føle sig tryg ved (bosteder, natur, sundhed).",
      colors: { background: "#f3f5f1", surface: "#ffffff", ink: "#17211c", muted: "#4d5a52", accent: "#2f6b4f", accentInk: "#ffffff", soft: "#e6ebe4", dark: "#16231d" },
      fonts: { heading: "Source Serif 4", body: "Manrope", headingWeight: 600 },
      radius: { button: 6, card: 10 },
      scale: { body: 17, heading: 1.3 },
      density: "airy",
      headingCase: "normal",
    },
  },
  {
    key: "kontrast",
    theme: {
      name: "Kraftig kontrast",
      note: "Store, tætte overskrifter, skarpe hjørner og én stærk farve: for dem, der vil ses (fitness, events, håndværk).",
      colors: { background: "#ffffff", surface: "#ffffff", ink: "#111111", muted: "#4a4a4a", accent: "#e4572e", accentInk: "#ffffff", soft: "#f1f0ee", dark: "#111111" },
      fonts: { heading: "Hanken Grotesk", body: "Hanken Grotesk", headingWeight: 800 },
      radius: { button: 0, card: 0 },
      scale: { body: 17, heading: 1.5 },
      density: "compact",
      headingCase: "tight",
    },
  },
  {
    key: "lokal",
    theme: {
      name: "Varm og lokal",
      note: "Bløde former, varme toner og en skrift med personlighed: for det lokale sted (café, camping, butik).",
      colors: { background: "#fffaf3", surface: "#ffffff", ink: "#2b2118", muted: "#6b5a4a", accent: "#b85c1a", accentInk: "#ffffff", soft: "#f6ecdf", dark: "#2b2118" },
      fonts: { heading: "Fraunces", body: "DM Sans", headingWeight: 600 },
      radius: { button: 999, card: 16 },
      scale: { body: 17, heading: 1.3 },
      density: "normal",
      headingCase: "normal",
    },
  },
];

const hex = (h: string) => {
  const s = h.replace("#", "");
  const full = s.length === 3 ? s.split("").map((c) => c + c).join("") : s.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
/** a mixed towards b: t = 0 is a, 1 is b. */
export const mix = (a: string, b: string, t: number) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
/** WCAG relative luminance. */
export function luminance(h: string) {
  const [r, g, b] = hex(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** Hue (0-360), saturation and lightness (0-1). */
export function hsl(h: string) {
  const [r, g, b] = hex(h).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hue = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return { h: hue, s, l };
}
/** How far apart two colours are (0 = the same, ~441 = black to white). */
export const distance = (a: string, b: string) => Math.hypot(...hex(a).map((v, i) => v - hex(b)[i]));

/** A preset with the customer's own colour as the accent, and the soft and dark colours drawn from it. */
export function themeFromBrand(base: SiteTheme, brand: string): SiteTheme {
  const accentInk = contrast(brand, "#ffffff") >= 4.5 ? "#ffffff" : "#111111";
  return {
    ...base,
    name: `${base.name} i kundens farve`,
    colors: { ...base.colors, accent: brand, accentInk, soft: mix(brand, base.colors.background, 0.9), dark: mix(brand, "#0b0b0b", 0.78) },
  };
}

/** True when a direction is one of the presets with nothing changed. */
export function isUnchangedPreset(t: SiteTheme) {
  const sig = (x: SiteTheme) => JSON.stringify([x.colors, x.fonts.heading, x.fonts.body]);
  return PRESETS.some((p) => sig(p.theme) === sig(t));
}
