import { BlockedAddress, readLimited, safeFetch } from "@/lib/safe-fetch";
import "server-only";
import { put } from "@vercel/blob";
import { prisma } from "@/lib/db";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * A tour's files (logo, photos, svg, videos) kept by us, so a tour never
 * breaks because a customer changed or removed something on their website.
 * With Vercel Blob set up (BLOB_READ_WRITE_TOKEN) every file goes there - fast,
 * and big videos too. Without it, files up to 4 MB live in the database and
 * are served by /api/tour-files/<id> (a serverless response can't be larger).
 */

export const blobReady = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
export const DB_MAX = 4 * 1024 * 1024;
const BLOB_MAX = 200 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/avif": "avif",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  // A document sent to nextviewAI in the editor's chat (e.g. a customer's list of corrections) - read, not shown in the tour.
  "application/pdf": "pdf",
};
export const ALLOWED_TYPES = Object.keys(EXT);

/** Longest side of a picture we keep - sharp on a big screen and as a surface on a wall, not a 6000 px photo. */
const MAX_SIDE = 2400;

/**
 * A big photo or PNG (e.g. a poster for a wall, 5-10 MB) made light before it is kept: at most 2400 px, WebP (with its
 * transparency). 360° photos keep their size. Only when that is clearly smaller - GIFs (they may move), SVGs and icons stay as they are, and a picture
 * that can't be read is kept untouched.
 */
async function lighter(type: string, bytes: Buffer): Promise<{ type: string; bytes: Buffer }> {
  if (!["image/png", "image/jpeg", "image/webp", "image/avif"].includes(type) || bytes.length < 300_000) return { type, bytes };
  try {
    const { default: sharp } = await import("sharp");
    const image = sharp(bytes, { failOn: "error", limitInputPixels: 80_000_000 });
    const meta = await image.metadata();
    // A 360° photo (twice as wide as high, e.g. the drone picture) keeps every pixel - shrunk, it's blurred in the tour.
    const pano = Boolean(meta.width && meta.height && Math.abs(meta.width / meta.height - 2) < 0.05);
    const turned = image.rotate();
    const out = await (pano ? turned : turned.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true }))
      .webp(meta.hasAlpha ? { quality: 86, alphaQuality: 90 } : { quality: pano ? 90 : 82 })
      .toBuffer();
    return out.length < bytes.length * 0.8 ? { type: "image/webp", bytes: out } : { type, bytes };
  } catch {
    return { type, bytes };
  }
}

/** Stores a file for a tour and returns the address the tour uses. */
export async function storeTourFile(slug: string, name: string, contentType: string, bytes: Buffer, sourceUrl?: string): Promise<string> {
  let type = contentType.split(";")[0].trim().toLowerCase();
  if (!EXT[type]) throw new Error(`${name}: filtypen ${type || "(ukendt)"} kan ikke bruges (billeder, svg, video og lyd).`);
  ({ type, bytes } = await lighter(type, bytes));
  if (blobReady()) {
    if (bytes.length > BLOB_MAX) throw new Error(`${name} er for stor (max 200 MB).`);
    const base = name.replace(/\.[a-z0-9]+$/i, "").replace(/[^a-zA-Z0-9-]+/g, "-").slice(0, 60) || "fil";
    const blob = await put(`tours/${slug}/${base}.${EXT[type]}`, bytes, { access: "public", contentType: type, addRandomSuffix: true });
    await prisma.tourFile.create({ data: { tourSlug: slug, name, contentType: type, size: bytes.length, url: blob.url, sourceUrl } });
    return blob.url;
  }
  if (bytes.length > DB_MAX) throw new Error(`${name} er ${(bytes.length / 1048576).toFixed(1)} MB - filer over 4 MB (fx video) kræver Vercel Blob.`);
  const row = await prisma.tourFile.create({ data: { tourSlug: slug, name, contentType: type, size: bytes.length, data: new Uint8Array(bytes), sourceUrl }, select: { id: true } });
  return `/api/tour-files/${row.id}`;
}

/** A Google Drive "view" link as a direct download (we often get videos and pictures that way). */
function downloadable(url: string): string {
  const drive = /drive\.google\.com\/file\/d\/([\w-]+)/.exec(url) ?? /drive\.google\.com\/(?:open|uc)\?(?:.*&)?id=([\w-]+)/.exec(url);
  return drive ? `https://drive.usercontent.google.com/download?id=${drive[1]}&export=download&confirm=t` : url;
}

/** Copies one outside file to us (or reuses the copy made before). */
export async function copyToTour(slug: string, url: string): Promise<string> {
  const known = await prisma.tourFile.findFirst({ where: { tourSlug: slug, sourceUrl: url }, select: { id: true, url: true } });
  if (known) return known.url ?? `/api/tour-files/${known.id}`;
  const parsed = new URL(url);
  // Only public websites, every redirect checked (safeFetch) - never our own server or a private network.
  const res = await safeFetch(downloadable(url), { signal: AbortSignal.timeout(60_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; ArpoTourBuilder/1.0)" } }).catch((err) => {
    throw err instanceof BlockedAddress ? new Error(`${url}: ikke en offentlig adresse.`) : err;
  });
  if (!res.ok) throw new Error(`${parsed.hostname} svarede ${res.status}.`);
  const max = blobReady() ? BLOB_MAX : DB_MAX;
  if (Number(res.headers.get("content-length") ?? 0) > max) throw new Error(`${parsed.pathname.split("/").pop()} er for stor${blobReady() ? "" : " - filer over 4 MB (fx video) kræver Vercel Blob"}.`);
  const bytes = await readLimited(res, max);
  const name = decodeURIComponent(parsed.pathname.split("/").pop() || parsed.hostname);
  let type = res.headers.get("content-type") ?? "";
  if (!EXT[type.split(";")[0]]) type = /\.svg$/i.test(name) ? "image/svg+xml" : /\.mp3$/i.test(name) ? "audio/mpeg" : /\.m4a$/i.test(name) ? "audio/mp4" : type;
  return storeTourFile(slug, name, type, bytes, url);
}

/** Is this address someone else's - a file that could disappear? (Matterport's photo links expire too.) */
export function isOutside(src: string | undefined): src is string {
  if (!src || !/^https?:\/\//i.test(src)) return false;
  const host = new URL(src).hostname;
  // explore.nextview360.dk is MPSkins (the old tour host), not ours - its files are copied over like any other site's.
  if (host === "explore.nextview360.dk") return true;
  return !/(^|\.)(arpo\.dk|nextview360\.dk|blob\.vercel-storage\.com|localhost)$/.test(host);
}

type Slot = { get: () => string | undefined; set: (v: string) => void };
/** Every place in a setup that holds a file. */
export function fileSlots(c: TourConfig): Slot[] {
  const slots: Slot[] = [
    { get: () => c.logo, set: (v) => (c.logo = v) },
    { get: () => c.favicon, set: (v) => (c.favicon = v) },
    { get: () => c.logos?.corner, set: (v) => (c.logos!.corner = v) },
    { get: () => c.logos?.welcome, set: (v) => (c.logos!.welcome = v) },
    { get: () => c.logos?.menu, set: (v) => (c.logos!.menu = v) },
    { get: () => c.cover?.image, set: (v) => (c.cover!.image = v) },
    { get: () => c.cover?.imageMobile, set: (v) => (c.cover!.imageMobile = v) },
    { get: () => c.intro?.poster, set: (v) => (c.intro!.poster = v) },
    { get: () => c.map?.image, set: (v) => (c.map!.image = v) },
    { get: () => c.sitePlan?.image, set: (v) => (c.sitePlan!.image = v) },
  ];
  c.places?.forEach((p) => slots.push({ get: () => p.image, set: (v) => (p.image = v) }));
  c.intro?.sources.forEach((s) => slots.push({ get: () => s.src, set: (v) => (s.src = v) }));
  c.info?.forEach((i) => slots.push({ get: () => i.image, set: (v) => (i.image = v) }));
  c.guide?.stops.forEach((s) => "audio" in s && slots.push({ get: () => s.audio, set: (v) => (s.audio = v) }));
  // "Sådan ser en dag ud": the stops' photos and the lines' trips.
  const stopImages = (s: { images?: string[] }) => s.images?.forEach((_, i) => slots.push({ get: () => s.images![i], set: (v) => (s.images![i] = v) }));
  c.lineDays?.shared.forEach(stopImages);
  c.lineDays?.lines.forEach((l) => {
    l.day.forEach((d) => typeof d !== "string" && stopImages(d));
    l.trips?.forEach((t) => slots.push({ get: () => t.image, set: (v) => (t.image = v) }));
  });
  // "Personer" (Mød os): their photos - e.g. taken from the customer's "Om os" page.
  c.team?.people.forEach((p) => slots.push({ get: () => p.image, set: (v) => (p.image = v) }));
  // "Se det i brug": the photo and the more photos.
  c.inUse?.forEach((i) => {
    if (i.kind === "image") slots.push({ get: () => i.src, set: (v) => (i.src = v) });
    stopImages(i);
  });
  // Virtual staging: pictures (and a school's own treasure chest) on the walls - loaded into the 3D scene, so a slow
  // or large outside file shows as a picture appearing bit by bit on the wall.
  c.staging?.forEach((i) => {
    if (i.kind === "image" || i.kind === "treasure") slots.push({ get: () => i.src, set: (v) => (i.src = v) });
  });
  // The year wheel: the opening picture and each event's pictures.
  if (c.yearWheel) {
    const w = c.yearWheel;
    slots.push({ get: () => w.image, set: (v) => (w.image = v) });
    w.months.forEach((m) =>
      m.events.forEach((e) => {
        slots.push({ get: () => e.image, set: (v) => (e.image = v) });
        stopImages(e);
      })
    );
  }
  // Points that aren't rooms: their photos and their own 360°.
  c.points?.forEach((p) => {
    stopImages(p);
    slots.push({ get: () => p.pano, set: (v) => (p.pano = v) });
  });
  return slots;
}

/** Copies every outside file of a setup to us and points the setup at the copies. */
export async function hostFiles(slug: string, config: TourConfig): Promise<{ config: TourConfig; copied: number; failed: string[] }> {
  const next = structuredClone(config);
  let copied = 0;
  const failed: string[] = [];
  for (const slot of fileSlots(next)) {
    const src = slot.get();
    if (!isOutside(src)) continue;
    try {
      slot.set(await copyToTour(slug, src));
      copied++;
    } catch (err) {
      failed.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { config: next, copied, failed };
}

/**
 * The files nextviewAI put into a setup in an edit (outside addresses that
 * weren't there before): copied to us at once, so the tour doesn't hang on
 * another site. One that can't be fetched isn't kept: the logo and favicon
 * fall back to what they were, anything else is left for the user to fix -
 * and `failed` says what, so nextviewAI's reply can tell.
 */
export async function hostNewFiles(slug: string, before: TourConfig, after: TourConfig): Promise<{ config: TourConfig; failed: string[] }> {
  const known = new Set(fileSlots(structuredClone(before)).map((s) => s.get()).filter(isOutside));
  const next = structuredClone(after);
  const failed: string[] = [];
  const slots = fileSlots(next);
  for (const [i, slot] of slots.entries()) {
    const src = slot.get();
    if (!isOutside(src) || known.has(src)) continue;
    try {
      slot.set(await copyToTour(slug, src));
    } catch (err) {
      const what = i === 0 ? "Logoet" : i === 1 ? "Faviconet" : "Et billede";
      failed.push(`${what} (${src}) kunne ikke hentes: ${err instanceof Error ? err.message : String(err)}`);
      if (i === 0) next.logo = before.logo;
      if (i === 1) next.favicon = before.favicon;
    }
  }
  return { config: next, failed };
}
