/*
 * After the renderer is built (npm run build:renderer): every font the engine
 * has goes into dist-renderer/client/fonts (a site only publishes the ones its
 * design uses, src/theme.ts), and dist-renderer/files.json lists the shared
 * files a published site needs - the stylesheet and scripts Astro made - with
 * their content type. Arpo reads that list when it publishes.
 */
import { cp, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FONTS } from "../src/schema.ts";
import { FONT_SUBSETS, fontSlug } from "../src/theme.ts";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const client = path.join(root, "dist-renderer/client");
await mkdir(path.join(client, "fonts"), { recursive: true });
for (const family of FONTS) {
  const slug = fontSlug(family);
  for (const [sub] of FONT_SUBSETS) await cp(path.join(root, `node_modules/@fontsource-variable/${slug}/files/${slug}-${sub}-wght-normal.woff2`), path.join(client, "fonts", `${slug}-${sub}.woff2`));
}
// The skins' stylesheet and script (skins/<name>/skin.css and skin.js), published only by a site with that skin.
await mkdir(path.join(client, "skins"), { recursive: true });
for (const name of await readdir(path.join(root, "skins"))) {
  for (const ext of ["css", "js"]) await cp(path.join(root, "skins", name, `skin.${ext}`), path.join(client, "skins", `${name}.${ext}`));
  for (const f of await readdir(path.join(root, "skins", name))) if (f.endsWith(".woff2")) await cp(path.join(root, "skins", name, f), path.join(client, "skins", `${name}-${f}`));
}
const TYPES = { css: "text/css", js: "application/javascript", woff2: "font/woff2" };
const shared = [];
for (const name of await readdir(path.join(client, "_astro"))) {
  const type = TYPES[name.split(".").pop()];
  if (!type) throw new Error(`Uventet fil i rendereren: _astro/${name}`);
  shared.push({ path: `/_astro/${name}`, type });
}
await writeFile(path.join(root, "dist-renderer/files.json"), JSON.stringify({ shared }, null, 1));
console.log(`Rendereren er klar: ${shared.length} fælles filer, ${FONTS.length} skrifter.`);
