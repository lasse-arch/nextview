import "server-only";
import sharp from "sharp";
import { bytesOf } from "@/lib/logo-fix";
import { storeTourFile } from "@/lib/tour-files";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * A tour's favicon without its background: many sites' icons (apple-touch-icon
 * above all) are a round or shaped mark on a solid square - in the browser tab
 * that square looks like a sticker. The solid colour around the mark is made
 * transparent (filled in from the edges, so the same colour inside the mark
 * stays), the empty edge is cut away, and the mark is kept square with a little
 * air, as a 256 px PNG with the tour's files. An icon that is already
 * transparent, or a photo without one solid colour around it, is left as it is.
 * The file is outside content: read with size caps, only ever decoded here.
 */

const SIZE = 256;
/** Colour distance (0-441) under which a pixel counts as the background, and over which it is the mark (between: a soft edge). */
const NEAR = 40;
const FAR = 90;

/** The biggest picture in a .ico: a PNG inside, or a 32-bit bitmap (the kinds browsers still get). */
function fromIco(buf: Buffer): { png: Buffer } | { raw: Buffer; width: number; height: number } | null {
  if (buf.length < 22 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return null;
  const count = buf.readUInt16LE(4);
  let best: { size: number; offset: number; length: number } | null = null;
  for (let i = 0; i < count && 6 + i * 16 + 16 <= buf.length; i++) {
    const e = 6 + i * 16;
    const w = buf[e] || 256;
    const length = buf.readUInt32LE(e + 8);
    const offset = buf.readUInt32LE(e + 12);
    if (offset + length > buf.length) continue;
    if (!best || w > best.size) best = { size: w, offset, length };
  }
  if (!best) return null;
  const img = buf.subarray(best.offset, best.offset + best.length);
  if (img.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { png: img };
  // BITMAPINFOHEADER: width, height (doubled - the mask), 32 bits a pixel, bottom row first, BGRA.
  if (img.length < 40 || img.readUInt32LE(0) < 40 || img.readUInt16LE(14) !== 32) return null;
  const width = img.readInt32LE(4);
  const height = Math.abs(img.readInt32LE(8)) / 2;
  const start = img.readUInt32LE(0);
  if (width <= 0 || height <= 0 || width > 512 || height > 512 || start + width * height * 4 > img.length) return null;
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = start + ((height - 1 - y) * width + x) * 4;
      const d = (y * width + x) * 4;
      raw[d] = img[s + 2];
      raw[d + 1] = img[s + 1];
      raw[d + 2] = img[s];
      raw[d + 3] = img[s + 3];
    }
  }
  return { raw, width, height };
}

/** The icon as SIZE×SIZE RGBA pixels (contained, transparent around). */
async function pixels(bytes: Buffer, url: string): Promise<Buffer | null> {
  const ico = /\.ico(\?|$)/i.test(url) || (bytes.readUInt16LE(0) === 0 && bytes.readUInt16LE(2) === 1) ? fromIco(bytes) : null;
  const svg = /\.svg(\?|$)/i.test(url) || bytes.subarray(0, 300).toString("utf8").includes("<svg");
  const img = ico
    ? "png" in ico
      ? sharp(ico.png)
      : sharp(ico.raw, { raw: { width: ico.width, height: ico.height, channels: 4 } })
    : sharp(bytes, { density: svg ? 300 : undefined, limitInputPixels: 40_000_000 });
  return img
    .ensureAlpha()
    .resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer()
    .catch(() => null);
}

/**
 * The icon at `url` without its solid background, stored with the tour - its
 * address, or null when there is nothing to take away (or it can't be read).
 */
export async function cleanFavicon(slug: string, url: string): Promise<string | null> {
  const bytes = await bytesOf(url).catch(() => null);
  if (!bytes || bytes.length < 16) return null;
  const out = await faviconWithoutBackground(bytes, url);
  return out ? storeTourFile(slug, "favicon-uden-baggrund.png", "image/png", out, /^https:\/\//.test(url) ? url : undefined) : null;
}

/** The icon's bytes without their solid background, as a square PNG - null when there is none to take away. */
export async function faviconWithoutBackground(bytes: Buffer, url: string): Promise<Buffer | null> {
  const px = await pixels(bytes, url);
  if (!px) return null;
  const N = SIZE;
  const at = (x: number, y: number) => (y * N + x) * 4;

  // The edge of the picture (where the icon itself is - "contain" leaves a transparent band beside a wide one).
  let minX = N, minY = N, maxX = -1, maxY = -1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (px[at(x, y) + 3] > 8) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  if (maxX < 0) return null;
  const ring: number[] = [];
  for (let x = minX; x <= maxX; x++) ring.push(at(x, minY), at(x, maxY));
  for (let y = minY; y <= maxY; y++) ring.push(at(minX, y), at(maxX, y));
  const opaque = ring.filter((i) => px[i + 3] > 200);
  // Already transparent around the mark: nothing to take away.
  if (opaque.length < ring.length * 0.6) return null;
  // The background: the most common edge colour - and most of the edge must be it (else it's a photo, left alone).
  const key = (i: number) => `${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`;
  const counts = new Map<string, number[]>();
  for (const i of opaque) counts.set(key(i), [...(counts.get(key(i)) ?? []), i]);
  const top = [...counts.values()].sort((a, b) => b.length - a.length)[0];
  const bg = [0, 1, 2].map((c) => Math.round(top.reduce((s, i) => s + px[i + c], 0) / top.length));
  const dist = (i: number) => Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]);
  const onBg = ring.filter((i) => px[i + 3] > 200 && dist(i) < NEAR).length;
  if (onBg < ring.length * 0.8) return null;

  // Filled in from the edges: background-coloured pixels joined to the edge become transparent.
  const gone = new Uint8Array(N * N);
  const stack: number[] = [];
  for (let x = minX; x <= maxX; x++) stack.push(minY * N + x, maxY * N + x);
  for (let y = minY; y <= maxY; y++) stack.push(y * N + minX, y * N + maxX);
  while (stack.length) {
    const p = stack.pop()!;
    if (p < 0 || p >= N * N || gone[p]) continue;
    const x = p % N;
    const y = (p - x) / N;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    const i = p * 4;
    if (px[i + 3] > 8 && dist(i) >= NEAR) continue;
    gone[p] = 1;
    stack.push(p - 1, p + 1, p - N, p + N);
  }
  let left = 0;
  for (let p = 0; p < N * N; p++) {
    if (gone[p]) px[p * 4 + 3] = 0;
    else if (px[p * 4 + 3] > 8) left++;
  }
  // Almost nothing left (a mark in the background's own colour): the original stays.
  if (left < N * N * 0.04) return null;
  // A soft edge: pixels next to the cut-away background, between the two colours, partly see-through.
  for (let p = 0; p < N * N; p++) {
    if (gone[p]) continue;
    const x = p % N;
    if (!(gone[p - 1] || gone[p + 1] || gone[p - N] || gone[p + N]) || x === 0 || x === N - 1) continue;
    const i = p * 4;
    const t = Math.min(1, Math.max(0, (dist(i) - NEAR) / (FAR - NEAR)));
    px[i + 3] = Math.round(px[i + 3] * t);
  }

  // Trimmed to the mark, square, with a little air - as a PNG kept with the tour.
  const out = await sharp(px, { raw: { width: N, height: N, channels: 4 } })
    .trim({ threshold: 1 })
    .resize(Math.round(SIZE * 0.92), Math.round(SIZE * 0.92), { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: 10, bottom: 10, left: 10, right: 10, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .resize(SIZE, SIZE)
    .png()
    .toBuffer()
    .catch(() => null);
  return out;
}

/** The setup with its favicon's background taken away (left as it is when there is none to take). */
export async function withCleanFavicon(slug: string, c: TourConfig): Promise<TourConfig> {
  if (!c.favicon) return c;
  const clean = await cleanFavicon(slug, c.favicon).catch(() => null);
  return clean ? { ...c, favicon: clean } : c;
}
