import "server-only";
import sharp, { type Metadata, type Sharp } from "sharp";
import { prisma } from "@/lib/db";

/*
 * Pictures (and PDFs, see storePdf) uploaded in the Website-builder. Whatever comes in is untrusted:
 * it is decoded by sharp (so only real pictures pass, whatever the browser
 * said the type was), turned upright, made no wider than 2400 px and saved
 * as WebP (PNG-like files with transparency keep it) - without EXIF, so no
 * GPS position or camera details follow a photo onto a website. Kept in the
 * database with the site, addressed in its content as /site/u/<id>.webp and
 * published with it (lib/sites/publish.ts), so a site never depends on
 * somebody else's server. SVG is refused: a script in an SVG would run on the
 * customer's own address if someone opened the file directly.
 */

export const UPLOAD_MAX = 25 * 1024 * 1024;
const STORED_MAX = 4 * 1024 * 1024;
const WIDTH = 2400;

/** The ending a site file's address has for what it is. */
const ENDING: Record<string, string> = { "application/pdf": "pdf", "font/woff2": "woff2" };
/** A site file's address in the content: pictures as /site/u/<id>.webp, PDFs as .pdf, bought fonts as .woff2. */
export const siteFilePath = (id: string, contentType = "image/webp") => `/site/u/${id}.${ENDING[contentType] ?? "webp"}`;
/** The id in a /site/u/<id>.webp, .pdf or .woff2 address (as `rel`, without /site/), or null. */
export const siteFileId = (rel: string) => /^u\/([a-z0-9]{20,32})\.(?:webp|pdf|woff2)$/.exec(rel)?.[1] ?? null;
/** Whether a stored file's type is what its address says (a picture is never served as a PDF or a font, or the other way round). */
export const fileMatches = (contentType: string, rel: string) => rel.endsWith(`.${ENDING[contentType] ?? "webp"}`);

/** A bought font (.woff2) can be at most this big. */
const FONT_MAX = 1024 * 1024;
/**
 * A font the site has bought (theme fonts, schema ownFont): only WOFF2 (its own signature "wOF2", the format browsers
 * load and nothing runs in), kept as it is. Whether the licence allows it on the web is the team's to check when buying.
 */
async function storeFont(siteId: string, name: string, bytes: Buffer, who: string): Promise<SiteFileRow> {
  if (bytes.length > FONT_MAX) throw new Error(`${name} er for stor til en skrift (højst 1 MB).`);
  const row = await prisma.siteFile.create({
    data: { siteId, name: name.slice(0, 200), contentType: "font/woff2", size: bytes.length, width: 0, height: 0, data: new Uint8Array(bytes), createdByName: who },
    select: { id: true, name: true, width: true, height: true, size: true },
  });
  return { ...row, url: siteFilePath(row.id, "font/woff2") };
}

/** A PDF can be at most this big (a request to Vercel carries about 4.5 MB). */
const PDF_MAX = 4 * 1024 * 1024;
/*
 * PDF parts that can run something or carry other files: a PDF with any of them is refused. A name can be written
 * with #xx escapes (/J#61vaScript), so those are undone first. Names hidden in compressed object streams aren't seen -
 * this is a guard on top of the browsers' own PDF sandbox, and only the team can upload.
 */
const PDF_ACTIVE = /\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToE)\b/;

/** A PDF for the site (fx materiale til fagfolk): checked and kept as it is. */
async function storePdf(siteId: string, name: string, bytes: Buffer, who: string): Promise<SiteFileRow> {
  if (bytes.length > PDF_MAX) throw new Error(`${name} er for stor (højst 4 MB). Gem den mindre, fx med "Reducer filstørrelse".`);
  if (!/%%EOF\s*$/.test(bytes.subarray(-1024).toString("latin1"))) throw new Error(`${name} er ikke en hel PDF.`);
  const text = bytes.toString("latin1").replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (PDF_ACTIVE.test(text)) throw new Error(`${name} indeholder script, formularer eller vedhæftede filer. Gem den som almindelig PDF (fx "Udskriv som PDF") og prøv igen.`);
  const row = await prisma.siteFile.create({
    data: { siteId, name: name.slice(0, 200), contentType: "application/pdf", size: bytes.length, width: 0, height: 0, data: new Uint8Array(bytes), createdByName: who },
    select: { id: true, name: true, width: true, height: true, size: true },
  });
  return { ...row, url: siteFilePath(row.id, "application/pdf") };
}

export type SiteFileRow = { id: string; url: string; name: string; width: number; height: number; size: number };

/**
 * A logo given as SVG (the logo band): drawn here into an ordinary picture, so no SVG is ever served from us. Only a
 * plain drawing is taken - nothing that points outside itself (links, other files, entities, scripts, styles that
 * load something), and at most 300 kB.
 */
function svgLogo(bytes: Buffer, name: string): Buffer {
  if (bytes.length > 300_000) throw new Error(`${name}: SVG-logoet er for stort (højst 300 kB).`);
  const t = bytes.toString("utf8");
  if (!/<svg[\s>]/i.test(t)) throw new Error(`${name} er ikke en SVG.`);
  const refs = [...t.matchAll(/(?:href|src)\s*=\s*["']\s*([^"']*)/gi)].map((m) => m[1]);
  if (/<!(?:DOCTYPE|ENTITY)|<script|<foreignObject|@import|\bon[a-z]+\s*=/i.test(t) || /url\(\s*["']?(?!#)/i.test(t) || refs.some((r) => !r.startsWith("#")))
    throw new Error(`${name}: SVG'en henter noget udefra eller indeholder kode. Gem logoet som PNG, eller brug en ren SVG.`);
  return bytes;
}

export async function storeSiteFile(siteId: string, name: string, bytes: Buffer, who: string, { logo = false } = {}): Promise<SiteFileRow> {
  if (bytes.length > UPLOAD_MAX) throw new Error(`${name} er for stor (højst 25 MB).`);
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return storePdf(siteId, name, bytes, who);
  if (bytes.subarray(0, 4).toString("latin1") === "wOF2") return storeFont(siteId, name, bytes, who);
  if (/\.(?:woff|ttf|otf)$/i.test(name)) throw new Error(`${name}: skrifter skal være .woff2 (webudgaven, der følger med en weblicens).`);
  const isSvg = /^\s*(?:<\?xml[^>]*>\s*)?</.test(bytes.subarray(0, 200).toString("utf8")) || /\.svg$/i.test(name);
  if (isSvg && !logo) throw new Error("SVG kan ikke bruges - gem logoet som PNG eller WebP.");
  if (isSvg) {
    const svg = svgLogo(bytes, name);
    const drawn = await sharp(svg, { density: 300, limitInputPixels: 40_000_000 }).resize({ width: 800, height: 400, fit: "inside" }).png().toBuffer().catch(() => null);
    if (!drawn) throw new Error(`${name}: SVG'en kunne ikke tegnes. Gem logoet som PNG.`);
    bytes = drawn;
  }
  let image: Sharp;
  let meta: Metadata;
  try {
    image = sharp(bytes, { failOn: "error", limitInputPixels: 80_000_000 });
    meta = await image.metadata();
  } catch {
    throw new Error(`${name} er ikke et billede, der kan læses (brug JPG, PNG, WebP eller AVIF).`);
  }
  if (logo && meta.format !== "png") throw new Error(`${name}: et logo skal være PNG eller SVG.`);
  if (!meta.format || !["jpeg", "png", "webp", "avif", "heif", "gif", "tiff"].includes(meta.format)) throw new Error(`${name}: billedtypen ${meta.format ?? "(ukendt)"} kan ikke bruges.`);
  const out = await image
    .rotate()
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp(meta.hasAlpha ? { quality: 86, alphaQuality: 90 } : { quality: 80 })
    .toBuffer({ resolveWithObject: true });
  if (out.data.length > STORED_MAX) throw new Error(`${name} fylder for meget, selv efter komprimering.`);
  const row = await prisma.siteFile.create({
    data: { siteId, name: name.slice(0, 200), contentType: "image/webp", size: out.data.length, width: out.info.width, height: out.info.height, data: new Uint8Array(out.data), createdByName: who },
    select: { id: true, name: true, width: true, height: true, size: true },
  });
  return { ...row, url: siteFilePath(row.id) };
}

/** The site's uploaded pictures and PDFs, newest first (without the bytes). A PDF has width 0. */
export async function siteFiles(siteId: string): Promise<SiteFileRow[]> {
  const rows = await prisma.siteFile.findMany({ where: { siteId }, orderBy: { createdAt: "desc" }, take: 300, select: { id: true, name: true, width: true, height: true, size: true, contentType: true } });
  return rows.map(({ contentType, ...r }) => ({ ...r, url: siteFilePath(r.id, contentType) }));
}
