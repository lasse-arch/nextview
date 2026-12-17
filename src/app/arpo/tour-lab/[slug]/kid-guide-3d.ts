"use client";

import { useEffect, useRef } from "react";
import type { MpSdk, Vec3 } from "../matterport";

/*
 * "Følg barnet" (GuideSetup.follow) on a child's tour: Matterport's grey circles become small drawn children (ours -
 * not real ones). Each stands on the floor where the scan point is, as a real object in Matterport's own 3D scene
 * (Scene API, as staging-3d.ts): the room's walls hide it and it turns to face the visitor. A tap walks there.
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

/** A small child on each scan point around (instead of Matterport's grey circle) - this much of the guiding one. */
const MARKER = 0.55;

/** The component Matterport runs for the child (its component style: inputs, onInit, onTick, onEvent …). */
function factory() {
  return function KidGuide(this: {
    inputs: { at: Vec3 | null; from: Vec3 | null; label: string; still: boolean; onTap: (() => void) | null; marker?: boolean; look?: KidLook };
    outputs: { objectRoot: unknown; collider: unknown };
    events: Record<string, boolean>;
    context: { three: Obj3; camera?: Obj3 };
    root?: Obj3;
    kid?: Obj3;
    canvas?: HTMLCanvasElement;
    texture?: Obj3;
    shownAt?: number;
    lastDraw?: number;
    drawn?: boolean;
    onInit(): void;
    onTick(): void;
    onInputsUpdated(): void;
    onEvent(type: string): void;
    onDestroy(): void;
  }) {
    this.inputs = { at: null, from: null, label: "", still: false, onTap: null };
    this.events = { "INTERACTION.CLICK": true };
    this.onInit = function () {
      const THREE = this.context.three;
      this.canvas = document.createElement("canvas");
      this.canvas.width = CW;
      this.canvas.height = CH;
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      // The guiding child is drawn over the room: its spot was checked free from where the visitor stands (feet to
      // head), so nothing is in front of it there - and the speech bubble is never cut by a door frame. It hides as soon
      // as the camera moves. A small child on a scan point (`marker`) is hidden by the room like anything else.
      const marker = Boolean(this.inputs.marker);
      const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, toneMapped: false, depthWrite: false, depthTest: marker });
      this.kid = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_W, PLANE_H), mat);
      this.root = new THREE.Group();
      this.root.add(this.kid);
      this.root.visible = false;
      this.outputs.objectRoot = this.root;
      this.outputs.collider = this.kid;
      this.onInputsUpdated();
    };
    this.onInputsUpdated = function () {
      if (!this.root || !this.kid) return;
      const at = this.inputs.at;
      if (!at) {
        this.root.visible = false;
        return;
      }
      // The plane's bottom edge a few cm under the feet (the canvas has a margin under them), standing on the floor.
      const below = ((CH - FEET) / CH) * PLANE_H;
      this.root.position.set(at.x, at.y, at.z);
      this.kid.position.set(0, PLANE_H / 2 - below, 0);
      this.shownAt = performance.now();
      this.lastDraw = 0;
    };
    this.onTick = function () {
      if (!this.root || !this.kid || !this.canvas || !this.texture) return;
      const at = this.inputs.at;
      const cam = cameraAt ?? this.context.camera?.position;
      // Hidden while the visitor stands on (or flies through) the spot - it is the next place, not this one.
      const from = this.inputs.from;
      const near = !at || !cam || Math.hypot(cam.x - at.x, cam.z - at.z) < 1.2 || (from != null && Math.hypot(cam.x - from.x, cam.y - from.y, cam.z - from.z) > 0.3);
      // Only once Matterport has landed on a scan point and shown it - not on the black screen while it loads or moves.
      const shown = landedAt != null ? performance.now() - landedAt : -1;
      this.root.visible = !near && shown > 700;
      if (!this.root.visible) return;
      this.kid.material.opacity = Math.min(1, (shown - 700) / 300);
      // Turned to the visitor around the upright axis only (it never tips).
      const p = this.root.position;
      this.kid.lookAt(cam.x, p.y + this.kid.position.y, cam.z);
      // Pops up when it arrives at a new spot.
      const t = performance.now();
      const since = (t - (this.shownAt ?? t)) / 1000;
      const grow = this.inputs.still ? 1 : Math.min(1, since / 0.35);
      this.root.scale.setScalar((this.inputs.marker ? MARKER : 1) * (0.6 + 0.4 * (1 - (1 - grow) ** 3)));
      // About 25 frames a second is plenty for a drawing.
      if (t - (this.lastDraw ?? 0) < 40) return;
      this.lastDraw = t;
      const g = this.canvas.getContext("2d");
      if (!g) return;
      // A marker is one still drawing: arm down, no bubble.
      if (this.inputs.marker) {
        if (this.drawn) return;
        this.drawn = true;
        draw(g, "", 0, 0, 0, this.inputs.look);
      } else if (this.inputs.still) draw(g, this.inputs.label, 0, 0.6, 1);
      else {
        const s = t / 1000;
        // The bubble shows for 3.5 s, then rests 2.5 s.
        const cycle = since % 6;
        const bubble = cycle < 0.3 ? cycle / 0.3 : cycle < 3.5 ? 1 : cycle < 3.8 ? (3.8 - cycle) / 0.3 : 0;
        draw(g, this.inputs.label, Math.abs(Math.sin(s * Math.PI * 2)), (1 - Math.cos(s * Math.PI * 2)) / 2, bubble);
      }
      this.texture.needsUpdate = true;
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

/** Where the camera stands now (from the SDK's own pose) - the child turns to it, and hides when the visitor is there. */
let cameraAt: Vec3 | null = null;
/** When Matterport last landed on a scan point (null while it loads or moves between two). */
let landedAt: number | null = null;

/** A scan point the visitor can walk to, with the spot on the floor where its circle would be. */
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
 * asked twice a second (the scan points are Matterport's, not React's). `shirt` dresses them (GuideSetup.shirt).
 */
export function useKidMarkers(sdk: MpSdk | null, on: boolean, markers: () => KidMarker[], onWalk: (id: string) => void, shirt?: { color?: string; collar?: string; badge?: string }) {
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
    if (!scene || !on) return;
    const objects = new Map<string, SceneObject>();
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
      const want = ask.current();
      const ids = new Set(want.map((m) => m.id));
      for (const [id, o] of objects) {
        if (!ids.has(id)) {
          o.stop();
          objects.delete(id);
        }
      }
      for (const m of want) {
        if (objects.has(m.id)) continue;
        const [o] = await scene.createObjects(1);
        if (!alive) return o.stop();
        o.addNode().addComponent("nv.kid", { at: m.at, from: null, label: "", still: true, marker: true, look: dressed, onTap: () => walk.current(m.id) });
        o.start();
        objects.set(m.id, o);
      }
    };
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      sync()
        .catch((err: unknown) => console.warn("Følg barnet: figurerne kunne ikke laves", err))
        .finally(() => (busy = false));
    }, 500);
    return () => {
      alive = false;
      clearInterval(timer);
      for (const o of objects.values()) o.stop();
      objects.clear();
    };
  }, [scene, on, color, collar, badge]);
  // The camera, from the SDK's own pose: each child turns to it, and the one where the visitor stands hides.
  useEffect(() => {
    if (!sdk?.Camera?.pose || !on) return;
    const sub = sdk.Camera.pose.subscribe((pose) => {
      cameraAt = pose.position;
    });
    return () => sub.cancel();
  }, [sdk, on]);
  // Where Matterport stands: the children wait while it loads or moves (the room is black or half drawn then).
  useEffect(() => {
    const current = (sdk as unknown as { Sweep?: { current?: { subscribe(cb: (s: { sid?: string }) => void): { cancel(): void } } } } | null)?.Sweep?.current;
    if (!current || !on) return;
    const sub = current.subscribe((s) => {
      landedAt = s?.sid ? performance.now() : null;
    });
    return () => {
      sub.cancel();
      landedAt = null;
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
