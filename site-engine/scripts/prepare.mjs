/*
 * Gets one site ready to build: reads its content file (SITE_FILE, default
 * sites/nextview360.json), checks it against the contract (src/schema.ts - the
 * file may come from an AI or a customer, so nothing is trusted before this),
 * and writes what the pages are built from into src/generated/: the checked
 * content and the fonts the design uses as our own files (no call to Google). The site's own pictures (sites/<id>/public) are copied to public/.
 * Run with --experimental-strip-types (package.json) so the schema is the one
 * the pages use.
 */
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { siteSchema } from "../src/schema.ts";
import { fontFaces } from "../src/theme.ts";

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

// Fonts: the variable files from @fontsource-variable that the design uses, copied to public/fonts (src/theme.ts writes the rules).
const fontsOut = path.join(root, "public/fonts");
await rm(fontsOut, { recursive: true, force: true });
await mkdir(fontsOut, { recursive: true });
for (const name of fontFaces(site).files) {
  const [, slug, sub] = name.match(/^(.+)-(latin(?:-ext)?)\.woff2$/);
  await cp(path.join(root, `node_modules/@fontsource-variable/${slug}/files/${slug}-${sub}-wght-normal.woff2`), path.join(fontsOut, name));
}

// The site's own files (logo, pictures).
const own = path.join(path.dirname(file), site.id, "public");
const media = path.join(root, "public/site");
await rm(media, { recursive: true, force: true });
if (existsSync(own)) await cp(own, media, { recursive: true, dereference: true });

// A skin's stylesheet and script (the site's own design, src/skins), served at /skins/<name>.css and .js.
const skinsOut = path.join(root, "public/skins");
await rm(skinsOut, { recursive: true, force: true });
if (site.skin) {
  await mkdir(skinsOut, { recursive: true });
  for (const ext of ["css", "js"]) await cp(path.join(root, "skins", site.skin, `skin.${ext}`), path.join(skinsOut, `${site.skin}.${ext}`));
  // Its own font files, next to the stylesheet that names them.
  for (const f of await readdir(path.join(root, "skins", site.skin))) if (f.endsWith(".woff2")) await cp(path.join(root, "skins", site.skin, f), path.join(skinsOut, `${site.skin}-${f}`));
}

console.log(`${site.business.name}: ${site.pages.length} sider, designet "${theme.name}"`);
