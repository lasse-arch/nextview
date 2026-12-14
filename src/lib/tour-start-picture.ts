import "server-only";
import sharp from "sharp";
import { fetchScanImages } from "@/lib/matterport-graph";
import { modelIdFrom, uLinkTarget } from "@/app/arpo/tour-lab/matterport";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * "Hent fra touren": a flat picture of the view a tour opens on - its start scan point, looking the way the tour
 * starts - drawn from that scan point's six cube faces (Matterport's public model graph). Used for the tiles under
 * "Vores arbejde" on nextview360.dk, so a tile can show the tour's own first view without a screenshot by hand.
 *
 * Matterport's faces: 0 up, 1-4 the walls (front, right, back, left - turning right), 5 down. Front looks along -Z,
 * which is yaw 0 in the viewer; a positive yaw turns left.
 */

const W = 1600;
const H = 1200;
/** How wide the picture sees, in degrees - about what the tour shows on a computer. */
const HFOV = 96;

type Face = { data: Buffer; size: number };

/** Where on which face a direction lands (u, v from the face's top left, 0-1). */
function lookup(x: number, y: number, z: number): { f: number; u: number; v: number } {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  if (ay >= ax && ay >= az) {
    // Up and down: drawn with the front at the bottom (up) / at the top (down).
    return y > 0 ? { f: 0, u: (x / ay + 1) / 2, v: (z / ay + 1) / 2 } : { f: 5, u: (x / ay + 1) / 2, v: (-z / ay + 1) / 2 };
  }
  if (az >= ax) return z < 0 ? { f: 1, u: (x / az + 1) / 2, v: (-y / az + 1) / 2 } : { f: 3, u: (-x / az + 1) / 2, v: (-y / az + 1) / 2 };
  return x > 0 ? { f: 2, u: (z / ax + 1) / 2, v: (-y / ax + 1) / 2 } : { f: 4, u: (-z / ax + 1) / 2, v: (-y / ax + 1) / 2 };
}

/** The view (pitch and yaw in degrees, Matterport's own angles) drawn from the six faces, as a JPEG. */
export async function drawView(faces: Buffer[], view: { pitch: number; yaw: number }): Promise<Buffer> {
  const raw: Face[] = await Promise.all(
    faces.map(async (b) => {
      const { data, info } = await sharp(b, { limitInputPixels: 40_000_000 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data, size: info.width };
    })
  );
  const out = Buffer.alloc(W * H * 3);
  const rad = Math.PI / 180;
  const h = -view.yaw * rad; // turning right from the front
  const p = view.pitch * rad;
  const t = Math.tan((HFOV / 2) * rad);
  // The camera's axes: forward, right and up.
  const fx = Math.sin(h) * Math.cos(p), fy = Math.sin(p), fz = -Math.cos(h) * Math.cos(p);
  const rx = Math.cos(h), rz = Math.sin(h);
  const ux = -Math.sin(h) * Math.sin(p), uy = Math.cos(p), uz = Math.cos(h) * Math.sin(p);
  for (let j = 0; j < H; j++) {
    const sy = (1 - (2 * (j + 0.5)) / H) * t * (H / W);
    for (let i = 0; i < W; i++) {
      const sx = ((2 * (i + 0.5)) / W - 1) * t;
      const { f, u, v } = lookup(fx + sx * rx + sy * ux, fy + sy * uy, fz + sx * rz + sy * uz);
      const face = raw[f];
      const px = Math.min(face.size - 1, Math.max(0, Math.floor(u * face.size)));
      const py = Math.min(face.size - 1, Math.max(0, Math.floor(v * face.size)));
      const from = (py * face.size + px) * 3;
      const to = (j * W + i) * 3;
      out[to] = face.data[from];
      out[to + 1] = face.data[from + 1];
      out[to + 2] = face.data[from + 2];
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 88 }).toBuffer();
}

/** A face from Matterport's CDN: only from there, only a JPEG, and not too big. */
async function face(url: string): Promise<Buffer> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !/(^|\.)matterport\.com$/.test(u.hostname)) throw new Error("Billedet kommer ikke fra Matterport.");
  const res = await fetch(u, { signal: AbortSignal.timeout(20_000), cache: "no-store", redirect: "error" });
  if (!res.ok) throw new Error(`Matterport svarede ${res.status}.`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 8_000_000 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error("Matterport sendte ikke et billede.");
  return buf;
}

/** The picture of the tour's first view: its start scan point and direction. */
export async function tourStartPicture(tour: Pick<TourConfig, "modelId" | "start">): Promise<Buffer> {
  const modelId = tour.modelId ?? modelIdFrom(tour.start ?? "");
  const at = uLinkTarget(tour.start ?? "");
  if (!modelId || !at) throw new Error("Touren har ikke et startsted, der kan laves et billede ud fra.");
  const scan = (await fetchScanImages(modelId)).find((s) => s.ss === at.ss);
  const template = scan?.high ?? scan?.low;
  if (!template) throw new Error("Matterport har ikke billeder af tourens startsted.");
  const faces = await Promise.all([0, 1, 2, 3, 4, 5].map((n) => face(template.replace("<face>", String(n)))));
  return drawView(faces, { pitch: at.rotation?.x ?? 0, yaw: at.rotation?.y ?? 0 });
}
