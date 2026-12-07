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

/** A site file's address in the content: pictures as /site/u/<id>.webp, PDFs as /site/u/<id>.pdf. */
export const siteFilePath = (id: string, contentType = "image/webp") => `/site/u/${id}.${contentType === "application/pdf" ? "pdf" : "webp"}`;
/** The id in a /site/u/<id>.webp or .pdf address (as `rel`, without /site/), or null. */
export const siteFileId = (rel: string) => /^u\/([a-z0-9]{20,32})\.(?:webp|pdf)$/.exec(rel)?.[1] ?? null;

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

export async function storeSiteFile(siteId: string, name: string, bytes: Buffer, who: string): Promise<SiteFileRow> {
  if (bytes.length > UPLOAD_MAX) throw new Error(`${name} er for stor (højst 25 MB).`);
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return storePdf(siteId, name, bytes, who);
  if (/^\s*</.test(bytes.subarray(0, 200).toString("utf8")) || /\.svg$/i.test(name)) throw new Error("SVG kan ikke bruges - gem logoet som PNG eller WebP.");
  let image: Sharp;
  let meta: Metadata;
  try {
    image = sharp(bytes, { failOn: "error", limitInputPixels: 80_000_000 });
    meta = await image.metadata();
  } catch {
    throw new Error(`${name} er ikke et billede, der kan læses (brug JPG, PNG, WebP eller AVIF).`);
  }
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
