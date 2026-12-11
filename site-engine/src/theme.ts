import type { Site } from "./schema";

/*
 * A site's design as CSS: the chosen theme's values as CSS variables
 * (engine.css uses only these), and its fonts as @font-face rules for our
 * own copies of the @fontsource-variable files (no call to Google). Every
 * value has been checked by the schema (colours are #hex, numbers in range),
 * so nothing here can break out of the stylesheet.
 */

const SERIF = ["Newsreader", "Fraunces", "Source Serif 4"];
const stack = (f: string) => `"${f}", ${SERIF.includes(f) ? "Georgia, serif" : '"Helvetica Neue", Arial, sans-serif'}`;

export function themeCss(site: Site): string {
  const theme = site.themes[site.theme];
  const c = theme.colors;
  const { body, heading } = theme.scale;
  const pad = { airy: "clamp(72px, 9vw, 128px)", normal: "clamp(64px, 8vw, 112px)", compact: "clamp(44px, 6vw, 80px)" }[theme.density];
  const vars: Record<string, string> = {
    "--bg": c.background,
    "--surface": c.surface,
    "--ink": c.ink,
    "--text": c.muted,
    "--muted": `color-mix(in srgb, ${c.muted} 72%, ${c.background})`,
    "--accent": c.accent,
    "--accent-ink": c.accentInk,
    "--accent-2": c.accent2 ?? `color-mix(in srgb, ${c.accent} 82%, #fff)`,
    "--soft": c.soft,
    "--dark": c.dark,
    "--line": `color-mix(in srgb, ${c.ink} 11%, ${c.background})`,
    "--font-h": stack(theme.fonts.heading),
    "--font-b": stack(theme.fonts.body),
    "--h-weight": String(theme.fonts.headingWeight),
    "--h-track": theme.headingCase === "tight" ? "-0.025em" : "-0.01em",
    "--r-btn": `${theme.radius.button}px`,
    "--r-card": `${theme.radius.card}px`,
    "--body": `${body}px`,
    "--h1": `clamp(${Math.round(body * 1.75 * heading)}px, 5.4vw, ${Math.round(body * 3 * heading)}px)`,
    "--h2": `clamp(${Math.round(body * 1.35 * heading)}px, 3.6vw, ${Math.round(body * 2.1 * heading)}px)`,
    "--h3": `${Math.round(body * 1.0 * heading)}px`,
    "--sec": pad,
  };
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;
}

const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF";
/** Every font file the engine has: @fontsource-variable/<slug>/files/<slug>-<subset>-wght-normal.woff2, served as /fonts/<slug>-<subset>.woff2. */
export const FONT_SUBSETS = [["latin-ext", LATIN_EXT], ["latin", LATIN]] as const;
export const fontSlug = (family: string) => family.toLowerCase().replace(/\s+/g, "-");

/** The site's fonts: the @font-face rules, the files they need, and the ones worth preloading. */
export function fontFaces(site: Site): { css: string; files: string[]; preload: string[] } {
  const { heading, body } = site.themes[site.theme].fonts;
  const faces: string[] = [];
  const files: string[] = [];
  const preload: string[] = [];
  for (const family of new Set([heading, body])) {
    // A bought font: its own files (one per weight, published with the site's /site/ files).
    const own = (site.ownFonts ?? []).find((f) => f.family === family);
    if (own) {
      for (const f of own.files) faces.push(`@font-face{font-family:"${family}";font-style:normal;font-weight:${f.weight};font-display:swap;src:url(${f.src}) format("woff2")}`);
      const main = family === heading ? [...own.files].sort((a, b) => Math.abs(a.weight - 700) - Math.abs(b.weight - 700))[0] : own.files.find((f) => f.weight === 400) ?? own.files[0];
      preload.push(main.src);
      continue;
    }
    const slug = fontSlug(family);
    for (const [sub, range] of FONT_SUBSETS) {
      const name = `${slug}-${sub}.woff2`;
      files.push(name);
      faces.push(`@font-face{font-family:"${family}";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/${name}) format("woff2");unicode-range:${range}}`);
      if (sub === "latin") preload.push(`/fonts/${name}`);
    }
  }
  return { css: faces.join(""), files, preload };
}
