/*
 * vercel-build: the website engine's renderer (site-engine/, `npm run
 * build:renderer`) - the small bundle the Website-builder renders and
 * publishes sites with (src/lib/sites/renderer.ts). The engine's own packages
 * are only needed here, at build time; the renderer itself is self-contained.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";

const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "site-engine");
const run = (args) => execFileSync("npm", args, { cwd: dir, stdio: "inherit", env: { ...process.env, NODE_OPTIONS: "" } });
run(["ci", "--omit=dev", "--no-audit", "--no-fund"]);
run(["run", "build:renderer"]);
