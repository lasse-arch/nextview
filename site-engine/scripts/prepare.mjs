/*
 * Gets one site ready to build: reads its content file (SITE_FILE, default
 * sites/nextview360.json), checks it against the contract (src/schema.ts - the
 * file may come from an AI or a customer, so nothing is trusted before this),
 * and writes what the pages are built from into src/generated/: the checked
 * content, the design as CSS variables and the fonts as our own files (no call
 * to Google). The site's own pictures (sites/<id>/public) are copied to public/.
 * Run with --experimental-strip-types (package.json) so the schema is the one
 * the pages use.
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { siteSchema } from "../src/schema.ts";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const file = path.resolve(root, process.env.SITE_FILE || "sites/nextview360.json");

const raw = JSON.parse(await readFile(file, "utf8"));
const parsed = siteSchema.safeParse(raw);
if (!parsed.success) {
  console.error(`\n${path.relative(root, file)} passer ikke til kontrakten:\n`);
  for (const i of parsed.error.issues) console.error(`  ${i.path.join(".") || "(roden)"}: ${i.message}`);
  process.exit(1);
}
const site = parsed.data;
const theme = site.themes[site.theme];
const gen = path.join(root, "src/generated");
await rm(gen, { recursive: true, force: true });
await mkdir(gen, { recursive: true });
await writeFile(path.join(gen, "site.json"), JSON.stringify(site, null, 1));

// The design: every value already checked by the schema (colours are #hex, numbers are in range).
const c = theme.colors;
const { body, heading } = theme.scale;
const pad = { airy: "clamp(72px, 9vw, 128px)", normal: "clamp(64px, 8vw, 112px)", compact: "clamp(44px, 6vw, 80px)" }[theme.density];
const stack = (f) => `"${f}", ${["Newsreader", "Fraunces", "Source Serif 4"].includes(f) ? "Georgia, serif" : '"Helvetica Neue", Arial, sans-serif'}`;
const vars = {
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
await writeFile(path.join(gen, "theme.css"), `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}\n`);

// Fonts: the variable files from @fontsource-variable, latin + latin-ext, copied to public/fonts.
const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF";
const fontsOut = path.join(root, "public/fonts");
await rm(fontsOut, { recursive: true, force: true });
await mkdir(fontsOut, { recursive: true });
const faces = [];
const preload = [];
for (const family of new Set([theme.fonts.heading, theme.fonts.body])) {
  const slug = family.toLowerCase().replace(/\s+/g, "-");
  for (const [sub, range] of [["latin-ext", LATIN_EXT], ["latin", LATIN]]) {
    const src = path.join(root, `node_modules/@fontsource-variable/${slug}/files/${slug}-${sub}-wght-normal.woff2`);
    if (!existsSync(src)) continue;
    const name = `${slug}-${sub}.woff2`;
    await cp(src, path.join(fontsOut, name));
    faces.push(`@font-face{font-family:"${family}";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/${name}) format("woff2");unicode-range:${range}}`);
    if (sub === "latin") preload.push(`/fonts/${name}`);
  }
}
await writeFile(path.join(gen, "fonts.css"), faces.join("\n") + "\n");
await writeFile(path.join(gen, "preload.json"), JSON.stringify(preload));

// The site's own files (logo, pictures).
const own = path.join(path.dirname(file), site.id, "public");
const media = path.join(root, "public/site");
await rm(media, { recursive: true, force: true });
if (existsSync(own)) await cp(own, media, { recursive: true, dereference: true });

console.log(`${site.business.name}: ${site.pages.length} sider, designet "${theme.name}"`);
