import "server-only";
import { turnstileSiteKey } from "@/lib/turnstile";
import { prisma } from "@/lib/db";
import { deployPages, ensurePagesProject, type PagesFile } from "@/lib/cloudflare-pages";
import { engineFile, mediaIn, privacyFacts, renderer, sharedFiles, siteMedia, type SiteContent } from "@/lib/sites/renderer";
import { checkAndStore, redSummary, type MobileCheckResult } from "@/lib/sites/mobile-check";
import { fillCustomerBand } from "@/lib/site-customers";
import { addSrcsets, imageVariants } from "@/lib/sites/image-sizes";
import { strategyOf } from "@/lib/sites/strategy";
import { changedPaths, isIndexNowKey, newIndexNowKey, pingIndexNow } from "@/lib/sites/indexnow";

/** The mobile check found something red: the version is not put out (lib/sites/mobile-check.ts). */
export class MobileCheckRed extends Error {}

/*
 * Publishing a website version: the renderer makes every page, the sitemap,
 * robots.txt and llms.txt from the saved (checked) content; the engine's
 * shared files, the fonts the design uses and the site's own pictures go
 * along; and the whole lot goes out as a new deployment of the site's own
 * Cloudflare Pages project (nv-site-<slug>). Going back is publishing an
 * older version again. Nothing is half-published: the deployment only starts
 * when every file is there.
 */

/** Arpo's own address - where published sites send their forms. Never the address a request came in on. */
export const arpoOrigin = () => (process.env.APP_BASE_URL || "https://nextview360.dk").replace(/\/+$/, "");
export const projectOf = (slug: string) => `nv-site-${slug}`;
/** Where a site's forms post to (app/api/sites/[id]/kontakt). */
export const formEndpoint = (siteId: string, origin = arpoOrigin()) => `${origin}/api/sites/${siteId}/kontakt`;
/** Where a published site counts its page views, without cookies (app/api/sites/[id]/tael). */
export const counterEndpoint = (siteId: string, origin = arpoOrigin()) => `${origin}/api/sites/${siteId}/tael`;

/** "/" → /index.html, "/priser" → /priser.html (Cloudflare serves it as /priser). */
const fileOf = (path: string) => (path === "/" ? "/index.html" : `${path}.html`);

export function headersFile(indexable: boolean, project?: string): string {
  return [
    // Open to Google on the customer's domain only: Cloudflare's own address (and its preview addresses) stays closed,
    // so the same site isn't found twice.
    ...(indexable && project ? ["https://:project.pages.dev/*", "  X-Robots-Tag: noindex, nofollow", "https://:version.:project.pages.dev/*", "  X-Robots-Tag: noindex, nofollow"] : []),
    "/*",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
    "  Strict-Transport-Security: max-age=31536000",
    // The page's own policy is in a <meta> (the engine); what only a header can say is here.
    "  Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    ...(indexable ? [] : ["  X-Robots-Tag: noindex, nofollow"]),
    "/_astro/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "/fonts/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
  ].join("\n");
}

/**
 * The moving list as Cloudflare's _redirects (301): each old address with and without its trailing slash,
 * since old sites differ. The contract has already checked every address (paths and https only, no spaces).
 */
export function redirectsFile(site: Record<string, unknown>): string {
  const lines: string[] = [];
  for (const r of (Array.isArray(site.redirects) ? site.redirects : []) as { from: unknown; to: unknown }[]) {
    // Belt and braces: one line per rule, so nothing with a space or a line break gets in.
    if (typeof r.from !== "string" || typeof r.to !== "string" || /\s/.test(r.from + r.to) || !r.from.startsWith("/")) continue;
    const bare = r.from.replace(/\/+$/, "") || "/";
    for (const from of bare === "/" ? ["/"] : [bare, `${bare}/`]) lines.push(`${from} ${r.to} 301`);
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}

/** Every file of one version of a site. Throws (in Danish) on anything missing - a broken site is never put out. */
export async function buildSiteFiles(slug: string, siteId: string, content: unknown, indexable: boolean): Promise<PagesFile[]> {
  const r = await renderer();
  const checked = r.check(content);
  if (!checked.ok) throw new Error(`Indholdet passer ikke til kontrakten: ${checked.issues.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join("; ")}`);
  const site: SiteContent = checked.site;
  const facts = await privacyFacts(siteId);
  const locals = { site, indexable, endpoint: formEndpoint(siteId), counter: counterEndpoint(siteId), facts, helper: facts.helper ? `${arpoOrigin()}/api/sites/${siteId}/hjaelper` : undefined, turnstile: turnstileSiteKey(), kode: slug };
  const plan = r.plan(site);
  const files: PagesFile[] = [];

  for (const path of [...plan.pages, ...plan.extra]) {
    const res = await r.render(path, locals);
    if (res.status !== 200) throw new Error(`Siden ${path} kunne ikke bygges (${res.status}).`);
    const type = res.headers.get("content-type") ?? "text/html; charset=utf-8";
    const html = type.startsWith("text/html");
    // nextview360.dk's own front page carries the customer band (lib/site-customers.ts); our own logo files get Arpo's address.
    const body = html ? Buffer.from(await fillCustomerBand(await res.text(), arpoOrigin())) : Buffer.from(await res.arrayBuffer());
    files.push({ path: html ? fileOf(path) : path, body, type });
  }
  const missing = await r.render("/404", locals);
  files.push({ path: "/404.html", body: Buffer.from(await missing.arrayBuffer()), type: "text/html; charset=utf-8" });

  for (const f of await sharedFiles()) {
    const got = await engineFile(f.path.slice(1));
    if (!got) throw new Error(`Motorens fil ${f.path} mangler.`);
    files.push({ path: f.path, body: got.body, type: got.type });
  }
  for (const name of plan.fonts) {
    const got = await engineFile(`fonts/${name}`);
    if (!got) throw new Error(`Skriften ${name} mangler i motoren.`);
    files.push({ path: `/fonts/${name}`, body: got.body, type: got.type });
  }
  for (const name of plan.skin ?? []) {
    const got = await engineFile(`skins/${name}`);
    if (!got) throw new Error(`Designets fil ${name} mangler i motoren.`);
    files.push({ path: `/skins/${name}`, body: got.body, type: got.type });
  }
  for (const rel of new Set([...mediaIn(site), ...(plan.media ?? [])])) {
    const got = await siteMedia(slug, rel);
    if (!got) {
      if (rel === "icon.png") continue;
      throw new Error(`Billedet /site/${rel} findes ikke hos siden.`);
    }
    files.push({ path: `/site/${rel}`, body: got.body, type: got.type });
  }
  // Pictures in several sizes, and each page's <img> told about them (lib/sites/image-sizes.ts).
  const { extra, widths } = await imageVariants(files);
  if (widths.size) {
    for (const f of files) if (f.type.startsWith("text/html")) f.body = Buffer.from(addSrcsets(f.body.toString("utf8"), widths));
    files.push(...extra);
  }
  return files;
}

/**
 * Puts one version out. Until the customer's own domain points at the site it
 * lives on Cloudflare's address and is closed to Google (noindex, robots
 * Disallow) - it must never compete with the site it replaces.
 *
 * Before anything goes out, the mobile check runs on exactly these files; red
 * stops the publication unless an admin chose to publish anyway (kept on the
 * check with their name).
 */
export async function publishSiteVersion(siteId: string, number: number, opts: { anyway?: boolean; byName?: string | null } = {}): Promise<{ url: string }> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, slug: true, strategy: true, liveVersion: true, liveIndexable: true, indexNowKey: true } });
  if (!site) throw new Error("Hjemmesiden findes ikke.");
  const version = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number } }, select: { content: true } });
  if (!version) throw new Error("Versionen findes ikke.");
  // Open to Google once the customer's domain points to the site ("Domænet peger på den nye side" in Flytning og
  // lancering) and the content names that domain; until then noindex everywhere - it must never compete with the old site.
  const domain = String((version.content as { domain?: unknown }).domain ?? "").trim().toLowerCase();
  const indexable = Boolean(strategyOf(site.strategy).onboarding.launch.dns) && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain);
  const files = await buildSiteFiles(site.slug, site.id, version.content, indexable);
  const key = indexable ? (isIndexNowKey(site.indexNowKey) ? site.indexNowKey : newIndexNowKey()) : null;
  if (key) files.push({ path: `/${key}.txt`, body: Buffer.from(key), type: "text/plain; charset=utf-8" });
  // Publishing anyway right after a red check of this version: that check stands, it isn't run again.
  const recent = opts.anyway ? await prisma.siteMobileCheck.findFirst({ where: { siteId, version: number, status: "roed", createdAt: { gte: new Date(Date.now() - 15 * 60_000) } }, orderBy: { createdAt: "desc" }, select: { id: true, status: true } }) : null;
  const check = recent ?? (await checkAndStore(siteId, number, files, opts.byName ?? null));
  if (check.status === "roed") {
    if (!opts.anyway && "result" in check) throw new MobileCheckRed(`Mobiltjekket fandt fejl: ${redSummary(check.result as MobileCheckResult)}`);
    await prisma.siteMobileCheck.update({ where: { id: check.id }, data: { overriddenBy: opts.byName ?? "ukendt" } });
  }
  const project = projectOf(site.slug);
  const home = await ensurePagesProject(project);
  const redirects = redirectsFile(version.content as unknown as SiteContent);
  await deployPages(project, files, { headers: headersFile(indexable, project), ...(redirects && { redirects }) });
  const now = new Date();
  await prisma.$transaction([
    prisma.site.update({ where: { id: siteId }, data: { liveVersion: number, liveAt: now, liveUrl: home, liveIndexable: indexable, ...(key && { indexNowKey: key }) } }),
    prisma.siteVersion.update({ where: { siteId_number: { siteId, number } }, data: { publishedAt: now } }),
  ]);
  if (key) {
    // The pages that changed since what was out (all of them the first time the site is open to Google).
    const prev = site.liveIndexable && site.liveVersion != null ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: site.liveVersion } }, select: { content: true } }) : null;
    const r = await renderer();
    const checked = r.check(version.content);
    const paths = checked.ok ? r.plan(checked.site).pages : [];
    type Content = Parameters<typeof changedPaths>[1];
    const said = await pingIndexNow(domain, key, changedPaths((prev?.content ?? null) as Content | null, version.content as Content, paths));
    console.log(`[indexnow] ${site.slug}: ${said}`);
  }
  return { url: home };
}
