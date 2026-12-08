import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { zip, type ZipEntry } from "@/lib/zip";
import { arpoOrigin, buildSiteFiles, counterEndpoint, formEndpoint, headersFile, redirectsFile } from "./publish";
import { mediaIn, privacyFacts, renderer, siteMedia, type SiteContent } from "./renderer";

/*
 * "Hent siden" under Udgivelse: one version of a site as a ZIP the customer can keep or host anywhere.
 *  - side/: every file exactly as it is published (the same buildSiteFiles), with _headers and _redirects for
 *    Cloudflare Pages or Netlify. Open to Google (it is meant for the customer's own domain).
 *  - indhold.json: the content, as saved in Arpo.
 *  - astro/ (optional): the engine's source with this site's content file and pictures, built with
 *    `npm ci && SITE_FILE=sites/<id>.json npm run build`. Only the site's own skin goes along.
 * Team only (the route guards); nothing here reads a request.
 */

const ENGINE = path.join(process.cwd(), "site-engine");
/** The engine's own files at its root that a build needs. */
const ROOT_FILES = ["README.md", "astro.config.mjs", "package.json", "package-lock.json", "tsconfig.json", "renderer/entry.mjs"];

async function walk(dir: string, skip: (rel: string) => boolean, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rel = path.relative(base, full).split(path.sep).join("/");
    if (e.name.startsWith(".") || skip(rel)) continue;
    if (e.isDirectory()) out.push(...(await walk(full, skip, base)));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

/** The engine's source for one site (src without generated/, scripts, the site's own skin), as paths under site-engine/. */
async function engineSource(skin: string | undefined): Promise<string[]> {
  const files = [...ROOT_FILES];
  files.push(...(await walk(path.join(ENGINE, "src"), (rel) => rel === "generated" || rel.startsWith("generated/"))).map((f) => `src/${f}`));
  files.push(...(await walk(path.join(ENGINE, "scripts"), () => false)).map((f) => `scripts/${f}`));
  if (skin && /^[a-z0-9-]+$/.test(skin)) files.push(...(await walk(path.join(ENGINE, "skins", skin), () => false).catch(() => [])).map((f) => `skins/${skin}/${f}`));
  return files;
}

const readme = (name: string, version: number, contentId: string, build: string | null) =>
  [
    `# ${name}: hjemmesiden, version ${version}`,
    "",
    `Hentet fra Nextview360 ${new Date().toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" })}.`,
    "",
    "## side/",
    "",
    "Den færdige side, præcis som den er udgivet. Læg indholdet af mappen på et hvilket som helst webhotel, der kan vise statiske filer.",
    "",
    "- `_headers` og `_redirects` virker på Cloudflare Pages og Netlify. Andre steder skal sikkerhedsheaders og omdirigeringerne sættes op på serveren.",
    "- Formularer, tælling af besøg og hjælperen sender til Nextview360. De virker, så længe aftalen med Nextview360 løber.",
    "- Siden er åben for Google. Læg den kun på det rigtige domæne.",
    "",
    "## indhold.json",
    "",
    "Alt indhold og design i én fil, som det ligger i Arpo.",
    ...(build
      ? [
          "",
          "## astro/",
          "",
          "Motoren som Astro-projekt med sidens indhold og billeder. Byg siden igen sådan (Node 22):",
          "",
          "```",
          "cd astro",
          "npm ci",
          build,
          "```",
          "",
          "Siden ligger derefter i `astro/dist/`. Adresserne i kommandoen er dem, formularer, tælling og hjælper sender til hos Nextview360. Uden dem virker formularerne ikke.",
          `Lad \`SITE_INDEXABLE=1\` være med, når siden skal ligge på det rigtige domæne. Uden den er siden lukket for Google. Indholdet er \`sites/${contentId}.json\`.`,
        ]
      : []),
    "",
  ].join("\n");

export type SiteExport = { file: Buffer; filename: string };

/** One version (default: the one that is out, else the newest) as a ZIP. Throws in Danish when it can't be built. */
export async function exportSite(siteId: string, opts: { version?: number; astro?: boolean } = {}): Promise<SiteExport> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, slug: true, liveVersion: true } });
  if (!site) throw new Error("Hjemmesiden findes ikke.");
  const number = opts.version ?? site.liveVersion ?? (await prisma.siteVersion.findFirst({ where: { siteId }, orderBy: { number: "desc" }, select: { number: true } }))?.number;
  if (!number) throw new Error("Siden har ingen gemt version endnu.");
  const version = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number } }, select: { content: true } });
  if (!version) throw new Error("Versionen findes ikke.");

  const checked = (await renderer()).check(version.content);
  if (!checked.ok) throw new Error("Indholdet passer ikke til kontrakten.");
  const content = checked.site as SiteContent & { skin?: string };
  const files = await buildSiteFiles(site.slug, site.id, version.content, true);
  const entries: ZipEntry[] = [];
  const root = site.slug;
  for (const f of files) entries.push({ name: `${root}/side${f.path}`, data: f.body });
  entries.push({ name: `${root}/side/_headers`, data: headersFile(true) });
  const redirects = redirectsFile(version.content as unknown as SiteContent);
  if (redirects) entries.push({ name: `${root}/side/_redirects`, data: redirects });
  const json = `${JSON.stringify(version.content, null, 1)}\n`;
  entries.push({ name: `${root}/indhold.json`, data: json });

  if (opts.astro) {
    const id = /^[a-z0-9-]{1,60}$/.test(String(content.id)) ? String(content.id) : site.slug;
    for (const rel of await engineSource(content.skin)) entries.push({ name: `${root}/astro/${rel}`, data: await readFile(path.join(ENGINE, rel)) });
    entries.push({ name: `${root}/astro/sites/${id}.json`, data: json });
    const plan = (await renderer()).plan(content);
    for (const rel of new Set([...mediaIn(content), ...(plan.media ?? [])])) {
      const got = await siteMedia(site.slug, rel);
      if (got) entries.push({ name: `${root}/astro/sites/${id}/public/${rel}`, data: got.body });
    }
    const facts = await privacyFacts(site.id);
    const env = [
      `SITE_FILE=sites/${id}.json`,
      "SITE_INDEXABLE=1",
      `SITE_FORM_ENDPOINT=${formEndpoint(site.id)}`,
      `SITE_COUNTER=${counterEndpoint(site.id)}`,
      ...(facts.helper ? [`SITE_HELPER=${arpoOrigin()}/api/sites/${site.id}/hjaelper`] : []),
      `SITE_FACTS='${JSON.stringify(facts)}'`,
    ];
    entries.push({ name: `${root}/README.md`, data: readme(content.business.name, number, id, `${env.join(" \\\n  ")} \\\n  npm run build`) });
  } else entries.push({ name: `${root}/README.md`, data: readme(content.business.name, number, "", null) });

  return { file: zip(entries), filename: `${site.slug}-version-${number}${opts.astro ? "-astro" : ""}.zip` };
}
