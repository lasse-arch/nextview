import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { prisma } from "@/lib/db";
import { fileMatches, siteFileId } from "./files";

/*
 * The site engine's renderer (site-engine/, built by `npm run build:renderer`
 * in vercel-build): a small, self-contained bundle with the engine's pages and
 * blocks and its content contract. Arpo hands it a site, it hands back pages -
 * the preview in Arpo and the published files come from the same code, so
 * what you see is what goes live. It is loaded from the deployment's own files
 * (next.config.ts traces them in), never from anywhere else.
 */

export type SiteContent = { id: string; domain: string; pages: { slug: string; title: string }[]; business: { name: string } } & Record<string, unknown>;
export type CheckResult = { ok: true; site: SiteContent } | { ok: false; issues: { path: string; message: string }[] };
/** What Arpo knows about a site that its content doesn't say - for the privacy policy the engine writes. */
export type PrivacyFacts = { familyMails?: boolean; tourLink?: boolean; crm?: boolean; counting?: boolean; helper?: boolean };

/** A site's privacy facts: the family mails, the personal tour link (the mails with a tour), the inquiry system. */
export async function privacyFacts(siteId: string): Promise<PrivacyFacts> {
  const s = await prisma.site.findUnique({ where: { id: siteId }, select: { familyMails: true, features: true, visitSettings: true } });
  if (!s) return {};
  const tour = (s.visitSettings as { tourUrl?: unknown } | null)?.tourUrl;
  return { familyMails: s.familyMails, tourLink: s.familyMails && typeof tour === "string" && tour.startsWith("https://"), crm: s.features.includes("crm"), counting: true, helper: s.features.includes("hjaelper") };
}

type Renderer = {
  render: (path: string, locals: { site: SiteContent; indexable?: boolean; endpoint?: string; counter?: string; facts?: PrivacyFacts; helper?: string; turnstile?: string; kode?: string }) => Promise<Response>;
  check: (raw: unknown) => CheckResult;
  /** skin = the skin's stylesheet and script (skins/<file>), media = the pictures its fixed drawings use (site/<file>). */
  plan: (site: SiteContent) => { pages: string[]; extra: string[]; fonts: string[]; skin?: string[]; media?: string[] };
  /** More languages (site-engine/src/i18n.ts): what a translation must cover, and the engine's words a language still needs. */
  languages: { translatableTexts: (site: SiteContent) => string[]; pageTexts: (site: SiteContent, slug: string) => string[]; missingUiWords: (lang: string) => string[] };
};

export const RENDERER_DIR = path.join(process.cwd(), "site-engine", "dist-renderer");

let loaded: Promise<Renderer> | null = null;
export function renderer(): Promise<Renderer> {
  loaded ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(path.join(RENDERER_DIR, "server", "entry.mjs")).href).catch((err: unknown) => {
    loaded = null;
    throw new Error(`Hjemmesidemotoren er ikke bygget (${err instanceof Error ? err.message : "ukendt fejl"}).`);
  }) as Promise<Renderer>;
  return loaded;
}

/** The engine's shared files (stylesheet, scripts) a published site needs - written by site-engine/scripts/renderer-files.mjs. */
export async function sharedFiles(): Promise<{ path: string; type: string }[]> {
  const raw = JSON.parse(await readFile(path.join(RENDERER_DIR, "files.json"), "utf8")) as { shared: { path: string; type: string }[] };
  return raw.shared;
}

const CLIENT = path.join(RENDERER_DIR, "client");
const TYPES: Record<string, string> = { css: "text/css; charset=utf-8", js: "application/javascript; charset=utf-8", woff2: "font/woff2" };
/** One of the engine's own files (/_astro/…, /fonts/…, a skin's /skins/…), or null - nothing outside those folders. */
export async function engineFile(rel: string): Promise<{ body: Buffer; type: string } | null> {
  if (!/^(_astro|fonts|skins)\/[A-Za-z0-9._-]+$/.test(rel) || rel.includes("..")) return null;
  const type = TYPES[rel.split(".").pop() ?? ""];
  if (!type) return null;
  const body = await readFile(path.join(CLIENT, rel)).catch(() => null);
  return body ? { body, type } : null;
}

const MEDIA_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", gif: "image/gif", ico: "image/x-icon", mp4: "video/mp4", webm: "video/webm", pdf: "application/pdf", woff2: "font/woff2" };
/**
 * One of a site's own files (logo, pictures), addressed as /site/<rel> in its
 * content: uploaded in the Website-builder (/site/u/<id>.webp, kept in the
 * database - lib/sites/files.ts) or kept with the engine in
 * site-engine/sites/<slug>/public. Only that site's uploads, only plain file
 * names under that folder, and only picture/video/PDF types.
 */
export async function siteMedia(slug: string, rel: string): Promise<{ body: Buffer; type: string } | null> {
  const uploaded = siteFileId(rel);
  if (uploaded) {
    const row = await prisma.siteFile.findFirst({ where: { id: uploaded, site: { slug } }, select: { data: true, contentType: true } });
    // The address's ending must match what the file is (a picture is never served as a PDF or the other way round).
    if (!row || !fileMatches(row.contentType, rel)) return null;
    return { body: Buffer.from(row.data), type: row.contentType };
  }
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*\.[a-z0-9]+$/.test(rel) || rel.split("/").some((p) => p.startsWith("."))) return null;
  const type = MEDIA_TYPES[rel.split(".").pop()!.toLowerCase()];
  if (!type) return null;
  const root = path.join(process.cwd(), "site-engine", "sites", slug, "public");
  const file = path.join(root, rel);
  if (!file.startsWith(root + path.sep)) return null;
  const body = await readFile(file).catch(() => null);
  return body ? { body, type } : null;
}

/** Every /site/… file a site's content points at (in any text value). */
export function mediaIn(content: unknown): string[] {
  const found = new Set<string>(["icon.png"]);
  for (const m of JSON.stringify(content).matchAll(/"\/site\/([^"?#\\]+)"/g)) found.add(m[1]);
  return [...found];
}
