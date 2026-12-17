"use client";

import { useEffect, useRef } from "react";
import type { CameraPose, MpSdk, Vec3 } from "../matterport";
import { inFront } from "./info";

/*
 * "Følg barnet" (GuideSetup.follow) on a child's tour: Matterport's grey circles become small drawn children (ours -
 * not real ones). Each stands on the floor where the scan point is, as a real object in Matterport's own 3D scene
 * (Scene API, as staging-3d.ts) and turns to face the visitor. A tap walks there. Matterport doesn't draw its room
 * into the depth buffer while it shows a 360° picture, so walls don't hide the children by themselves: each one is
 * checked against Matterport's 3D model (a ray from the camera) and shown only when nothing stands in front of it.
 */

// Matterport's own THREE (context.three) - its types aren't installed here, so loosely typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj3 = any;
type Scene = {
  register(name: string, factory: () => unknown): Promise<unknown>;
  createObjects(n: number): Promise<SceneObject[]>;
};
type SceneObject = { addNode(): { addComponent(name: string, inputs?: Record<string, unknown>): { inputs: Record<string, unknown> } }; start(): void; stop(): void };

/** The canvas the child is drawn on: the child in the middle (feet at FEET), the speech bubble up to the right. */
const CW = 768;
const CH = 512;
const FEET = 466;
/** Drawing units -> canvas pixels (the drawing is ~120 units tall, feet at 0). */
const U = 3.1;
/** How tall the child stands in the room, in metres (about a 5-year-old). */
const KID_M = 1.05;
/** The plane's height in metres: the child's ~118 units fill KID_M of it. */
const PLANE_H = (CH / (118 * U)) * KID_M;
const PLANE_W = (PLANE_H * CW) / CH;

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}

/** The child's clothes (GuideSetup.shirt): shirt colour, a collar and a white mark on the chest. */
export type KidLook = { color: string; collar: string | null; badge: HTMLCanvasElement | null };
const PLAIN: KidLook = { color: "#2f7de1", collar: null, badge: null };

/** One frame of the child: `hop` 0..1 (up), `wave` 0..1 (arm up), `bubble` 0..1 (shown). */
function draw(g: CanvasRenderingContext2D, label: string, hop: number, wave: number, bubble: number, look: KidLook = PLAIN) {
  g.clearRect(0, 0, CW, CH);
  g.save();
  g.translate(CW / 2, FEET);
  g.scale(U, U);
  // The body hops; the shadow on the floor shrinks a little as it goes up.
  g.save();
  g.scale(1 - hop * 0.15, 1);
  g.beginPath();
  g.ellipse(0, 2, 34, 9, 0, 0, Math.PI * 2);
  g.fillStyle = "rgba(0,0,0,.18)";
  g.fill();
  g.restore();
  g.translate(0, -hop * 8);
  round(g, -20, -62, 40, 44, 16, look.color); // body
  round(g, -24, -60, 14, 30, 6, "#ffb020"); // school bag
  round(g, -14, -20, 11, 22, 5, "#27407a"); // legs
  round(g, 3, -20, 11, 22, 5, "#27407a");
  // The waving arm, turning at the shoulder.
  g.save();
  g.translate(21, -58);
  g.rotate((-150 * Math.PI * wave) / 180);
  round(g, -5, -2, 10, 30, 5, look.color);
  g.beginPath();
  g.arc(0, 28, 6, 0, Math.PI * 2);
  g.fillStyle = "#f2c29b";
  g.fill();
  g.restore();
  if (look.collar) {
    g.beginPath();
    g.moveTo(-9, -62);
    g.quadraticCurveTo(0, -54, 9, -62);
    g.lineWidth = 4;
    g.lineCap = "round";
    g.strokeStyle = look.collar;
    g.stroke();
  }
  // The mark on the chest, between the bag and the arm.
  if (look.badge) {
    const b = look.badge;
    const k = Math.min(22 / b.width, 22 / b.height);
    g.drawImage(b, 2 - (b.width * k) / 2, -41 - (b.height * k) / 2, b.width * k, b.height * k);
  }
  // Head, hair, eyes, smile.
  g.beginPath();
  g.arc(0, -82, 22, 0, Math.PI * 2);
  g.fillStyle = "#f2c29b";
  g.fill();
  g.fillStyle = "#7a4a24";
  g.fill(new Path2D("M-22 -86 Q-20 -108 0 -106 Q22 -108 22 -86 Q12 -96 -2 -94 Q-14 -98 -22 -86Z"));
  g.fillStyle = "#222";
  for (const x of [-8, 8]) {
    g.beginPath();
    g.arc(x, -82, 2.6, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath();
  g.moveTo(-7, -72);
  g.quadraticCurveTo(0, -66, 7, -72);
  g.strokeStyle = "#c0392b";
  g.lineWidth = 2.4;
  g.lineCap = "round";
  g.stroke();
  g.restore();
  if (bubble <= 0 || !label) return;
  // The speech bubble, up to the right of the head.
  g.save();
  g.globalAlpha = bubble;
  g.font = "700 46px system-ui, -apple-system, sans-serif";
  const bx = CW / 2 + 40;
  const tw = Math.min(g.measureText(label).width, CW - bx - 16 - 48);
  const by = 30;
  const bw = tw + 48;
  const bh = 78;
  g.shadowColor = "rgba(0,0,0,.18)";
  g.shadowBlur = 14;
  g.shadowOffsetY = 4;
  g.beginPath();
  g.roundRect(bx, by, bw, bh, 39);
  g.moveTo(bx + 34, by + bh - 4);
  g.lineTo(bx + 6, by + bh + 34);
  g.lineTo(bx + 66, by + bh - 4);
  g.fillStyle = "#ffffff";
  g.fill();
  g.shadowColor = "transparent";
  g.fillStyle = "#27407a";
  g.textBaseline = "middle";
  g.fillText(label, bx + 24, by + bh / 2 + 2, tw);
  g.restore();
}

/** The children's size: about 0.58 m tall in the room. */
const SCALE = 0.55;
/** Height above the floor (m) of the points checked for walls in front: middle and head of the child. */
const CHECK_AT = [0.3, 0.52];
/** How long after Matterport lands on a scan point the children show (the picture needs a moment), and fade in. */
const SETTLE_MS = 250;
const FADE_MS = 200;

type Comp = { inputs: { at: Vec3 | null; seen: boolean | null; look: KidLook | null; onTap: (() => void) | null } };

/** The component Matterport runs for each child (its component style: inputs, onInit, onTick, onEvent …). */
function factory() {
  return function Kid(this: {
    inputs: Comp["inputs"];
    outputs: { objectRoot: unknown; collider: unknown };
    events: Record<string, boolean>;
    context: { three: Obj3; camera?: Obj3 };
    root?: Obj3;
    kid?: Obj3;
    canvas?: HTMLCanvasElement;
    texture?: Obj3;
    placed?: Vec3 | null;
    look?: KidLook | null;
    shownAt?: number | null;
    onInit(): void;
    onTick(): void;
    onEvent(type: string): void;
    onDestroy(): void;
  }) {
    this.inputs = { at: null, seen: null, look: null, onTap: null };
    this.events = { "INTERACTION.CLICK": true };
    this.onInit = function () {
      const THREE = this.context.three;
      this.canvas = document.createElement("canvas");
      this.canvas.width = CW;
      this.canvas.height = CH;
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
      this.kid = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_W, PLANE_H), mat);
      // The plane's bottom edge a few cm under the feet (the canvas has a margin under them), standing on the floor.
      this.kid.position.set(0, PLANE_H / 2 - ((CH - FEET) / CH) * PLANE_H, 0);
      this.root = new THREE.Group();
      this.root.add(this.kid);
      this.root.scale.setScalar(SCALE);
      this.root.visible = false;
      this.outputs.objectRoot = this.root;
      this.outputs.collider = this.kid;
    };
    this.onTick = function () {
      if (!this.root || !this.kid || !this.canvas || !this.texture) return;
      const at = this.inputs.at;
      // Moved to another scan point (the children are reused as the visitor walks): stand there.
      if (at !== this.placed) {
        this.placed = at;
        if (at) this.root.position.set(at.x, at.y, at.z);
      }
      if (this.inputs.look !== this.look) {
        this.look = this.inputs.look;
        const g = this.canvas.getContext("2d");
        if (g) draw(g, "", 0, 0, 0, this.look ?? undefined);
        this.texture.needsUpdate = true;
      }
      const cam = cameraAt ?? this.context.camera?.position;
      const t = performance.now();
      // Shown when Matterport has landed and shows the room, nothing stands in front of it, and the visitor isn't on it.
      const show = at != null && cam != null && this.inputs.seen === true && landedAt != null && t - landedAt > SETTLE_MS && Math.hypot(cam.x - at.x, cam.z - at.z) >= 1.2;
      if (!show) {
        this.root.visible = false;
        this.shownAt = null;
        return;
      }
      this.shownAt ??= t;
      this.root.visible = true;
      this.kid.material.opacity = Math.min(1, (t - this.shownAt) / FADE_MS);
      // Turned to the visitor around the upright axis only (it never tips).
      this.kid.lookAt(cam.x, this.root.position.y + this.kid.position.y * SCALE, cam.z);
    };
    this.onEvent = function (type: string) {
      if (type === "INTERACTION.CLICK" && this.inputs.at && this.root?.visible) this.inputs.onTap?.();
    };
    this.onDestroy = function () {
      this.texture?.dispose();
      if (this.kid) {
        this.kid.geometry.dispose();
        this.kid.material.dispose();
      }
      this.kid = this.root = this.texture = this.canvas = undefined;
    };
  };
}

const registered = new WeakSet<object>();

/** The camera (from the SDK's own pose) - the children turn to it, and walls are checked from it. */
let cameraAt: Vec3 | null = null;
let poseNow: CameraPose | null = null;
/** The scan point Matterport stands on and when it landed there (null while it loads or moves between two). */
let landedAt: number | null = null;
let landedOn: string | null = null;
/** Can a child on scan point B be seen from scan point A ("A>B")? Asked once per pair - the building doesn't move. */
const seenFrom = new Map<string, boolean>();

type Renderer = { getWorldPositionData?(screen: { x: number; y: number }): Promise<{ position?: Vec3 }> };

/**
 * Is anything in front of the child (a wall, a door)? A ray from the camera through its middle and its head into
 * Matterport's 3D model: free when the model is hit no nearer than the child. Null when it is not on the screen now
 * (asked again when the visitor turns to it).
 */
async function inSight(sdk: MpSdk, pose: CameraPose, size: { w: number; h: number }, at: Vec3): Promise<boolean | null> {
  const r = (sdk as unknown as { Renderer?: Renderer }).Renderer;
  if (!r?.getWorldPositionData || !sdk.Conversion) return true;
  const c = pose.position;
  let asked = 0;
  for (const up of CHECK_AT) {
    const p = { x: at.x, y: at.y + up, z: at.z };
    if (!inFront(pose, p)) continue;
    const s = sdk.Conversion.worldToScreen(p, pose, size);
    if (!(s.x > 2 && s.x < size.w - 2 && s.y > 2 && s.y < size.h - 2)) continue;
    asked++;
    const hit = (await r.getWorldPositionData({ x: s.x, y: s.y }).catch(() => null))?.position;
    if (!hit || Math.hypot(hit.x - c.x, hit.y - c.y, hit.z - c.z) >= Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) - 0.3) return true;
  }
  return asked ? false : null;
}

/**
 * The chest mark as a white picture: dark parts of the upload become white, light parts and the background clear - so a
 * coloured emblem on white or on nothing both work. Only pictures we host (our own files), never an outside address;
 * null when it can't be read.
 */
function whiteMark(src: string): Promise<HTMLCanvasElement | null> {
  let url: URL;
  try {
    url = new URL(src, location.href);
  } catch {
    return Promise.resolve(null);
  }
  if (url.origin !== location.origin && !/\.blob\.vercel-storage\.com$/.test(url.hostname)) return Promise.resolve(null);
  return new Promise((done) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const k = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext("2d");
        if (!g) return done(null);
        g.drawImage(img, 0, 0, c.width, c.height);
        const d = g.getImageData(0, 0, c.width, c.height);
        const px = d.data;
        for (let i = 0; i < px.length; i += 4) {
          const light = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
          px[i + 3] = Math.round(px[i + 3] * Math.min(1, Math.max(0, (0.85 - light) / 0.5)));
          px[i] = px[i + 1] = px[i + 2] = 255;
        }
        g.putImageData(d, 0, 0);
        done(c);
      } catch {
        done(null);
      }
    };
    img.src = url.href;
  });
}

export type KidMarker = { id: string; at: Vec3 };

/**
 * On a child's tour: a small child stands on every scan point around - in place of Matterport's grey circles (hidden
 * while the tour runs) - also when the visitor walks about on their own. A tap walks there (`onWalk`). `markers` is
 * asked five times a second (the scan points are Matterport's, not React's). `shirt` dresses them (GuideSetup.shirt).
 * `frame` is Matterport's iframe (its size, for the wall check).
 */
export function useKidMarkers(
  sdk: MpSdk | null,
  on: boolean,
  markers: () => KidMarker[],
  onWalk: (id: string) => void,
  shirt: { color?: string; collar?: string; badge?: string } | undefined,
  frame: { current: HTMLElement | null }
) {
  const scene = (sdk as unknown as { Scene?: Scene } | null)?.Scene;
  const ask = useRef(markers);
  const walk = useRef(onWalk);
  useEffect(() => {
    ask.current = markers;
    walk.current = onWalk;
  });
  const color = shirt?.color;
  const collar = shirt?.collar;
  const badge = shirt?.badge;
  useEffect(() => {
    if (!scene || !sdk || !on) return;
    // Children are made once and moved from scan point to scan point as the visitor walks - quicker than new ones.
    const slots: { obj: SceneObject; comp: Comp; id: string | null }[] = [];
    let alive = true;
    let busy = false;
    // The clothes first (the mark is a picture to load), so every child is drawn once, dressed.
    const look = (async (): Promise<KidLook> => ({ color: color || PLAIN.color, collar: collar || null, badge: badge ? await whiteMark(badge) : null }))();
    const sync = async () => {
      const dressed = await look;
      if (!registered.has(scene)) {
        registered.add(scene);
        const Kid = factory() as unknown as new () => object;
        await scene.register("nv.kid", () => new Kid());
      }
      const want = landedOn ? ask.current() : [];
      const ids = new Set(want.map((m) => m.id));
      for (const s of slots) {
        if (s.id && !ids.has(s.id)) {
          s.id = null;
          s.comp.inputs.at = null;
          s.comp.inputs.seen = null;
        }
      }
      const fresh = want.filter((m) => !slots.some((s) => s.id === m.id));
      const missing = fresh.length - slots.filter((s) => !s.id).length;
      if (missing > 0) {
        const made = await scene.createObjects(missing);
        if (!alive) return made.forEach((o) => o.stop());
        for (const obj of made) {
          const slot = { obj, comp: null as unknown as Comp, id: null as string | null };
          slot.comp = obj.addNode().addComponent("nv.kid", { at: null, seen: null, look: dressed, onTap: () => slot.id && walk.current(slot.id) }) as unknown as Comp;
          obj.start();
          slots.push(slot);
        }
      }
      for (const m of fresh) {
        const slot = slots.find((s) => !s.id);
        if (!slot) break;
        slot.id = m.id;
        slot.comp.inputs.look = dressed;
        slot.comp.inputs.seen = seenFrom.get(`${landedOn}>${m.id}`) ?? null;
        slot.comp.inputs.at = m.at;
      }
      // The wall check, for the children not asked about from here yet - once the camera stands still on the point.
      const pose = poseNow;
      const el = frame.current;
      if (!pose || !el || landedAt == null || performance.now() - landedAt < SETTLE_MS) return;
      const from = landedOn;
      const size = { w: el.clientWidth, h: el.clientHeight };
      for (const s of slots) {
        if (!s.id || s.comp.inputs.seen != null || !s.comp.inputs.at) continue;
        const id = s.id;
        const seen = await inSight(sdk, pose, size, s.comp.inputs.at);
        if (seen == null || landedOn !== from || s.id !== id) continue;
        seenFrom.set(`${from}>${id}`, seen);
        s.comp.inputs.seen = seen;
      }
    };
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      sync()
        .catch((err: unknown) => console.warn("Følg barnet: figurerne kunne ikke laves", err))
        .finally(() => (busy = false));
    }, 200);
    return () => {
      alive = false;
      clearInterval(timer);
      for (const s of slots) s.obj.stop();
      slots.length = 0;
    };
  }, [scene, sdk, on, color, collar, badge, frame]);
  // The camera, from the SDK's own pose; and where Matterport stands - the children wait while it loads or moves.
  useEffect(() => {
    const current = (sdk as unknown as { Sweep?: { current?: { subscribe(cb: (s: { sid?: string }) => void): { cancel(): void } } } } | null)?.Sweep?.current;
    if (!sdk?.Camera?.pose || !current || !on) return;
    const a = sdk.Camera.pose.subscribe((pose) => {
      poseNow = pose;
      cameraAt = pose.position;
    });
    const b = current.subscribe((s) => {
      landedAt = s?.sid ? performance.now() : null;
      landedOn = s?.sid || null;
    });
    return () => {
      a.cancel();
      b.cancel();
      landedAt = null;
      landedOn = null;
    };
  }, [sdk, on]);
  // Matterport's own circles off while the children stand in their place - back when the tour is done.
  useEffect(() => {
    const settings = (sdk as unknown as { Settings?: { update(key: string, value: unknown): Promise<unknown> } } | null)?.Settings;
    if (!settings || !on) return;
    void settings.update("features/sweep_pucks", false).catch(() => {});
    return () => void settings.update("features/sweep_pucks", true).catch(() => {});
  }, [sdk, on]);
}
