/*
 * Kundens egen kode (src/kode-rules.ts): every sites/<site>/kode/*.astro is
 * checked against the rules before the engine is built - a file that breaks
 * them stops the build, so it can never reach a page.
 */
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { checkKode } from "../src/kode-rules.ts";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const sites = path.join(root, "sites");
let bad = 0;
let count = 0;
for (const d of await readdir(sites, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  const dir = path.join(sites, d.name, "kode");
  if (!existsSync(dir)) continue;
  for (const f of await readdir(dir)) {
    if (f === "README.md") continue;
    if (!f.endsWith(".astro")) {
      console.error(`sites/${d.name}/kode/${f}: kun .astro-filer hører til i kode-mappen.`);
      bad++;
      continue;
    }
    count++;
    const problems = checkKode(f.replace(/\.astro$/, ""), await readFile(path.join(dir, f), "utf8"));
    for (const p of problems) console.error(`sites/${d.name}/kode/${f}: ${p}`);
    bad += problems.length;
  }
}
if (bad) {
  console.error(`\nKundekoden overholder ikke reglerne (src/kode-rules.ts): ${bad} problem(er).`);
  process.exit(1);
}
if (count) console.log(`Kundekode: ${count} fil(er) tjekket.`);
