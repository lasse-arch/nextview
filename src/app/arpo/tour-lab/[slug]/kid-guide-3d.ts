"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CameraPose, MpSdk, Vec3 } from "../matterport";
import { inFront } from "./info";

/*
 * "Følg barnet" (GuideSetup.follow) on a child's tour: a drawn child (ours - not a real one) stands on the floor where
 * the next stop is, hops, waves and says "Kom med mig!". A tap on it goes to the next stop. It is a real object in
 * Matterport's own 3D scene (Scene API, as staging-3d.ts): it stands on the floor, the room's walls hide it, and it
 * turns to face the visitor. Matterport's grey circles are hidden while it shows, so the child is what to follow.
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

/** One frame of the child: `hop` 0..1 (up), `wave` 0..1 (arm up), `bubble` 0..1 (shown). */
function draw(g: CanvasRenderingContext2D, label: string, hop: number, wave: number, bubble: number) {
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
  round(g, -20, -62, 40, 44, 16, "#2f7de1"); // body
  round(g, -24, -60, 14, 30, 6, "#ffb020"); // school bag
  round(g, -14, -20, 11, 22, 5, "#27407a"); // legs
  round(g, 3, -20, 11, 22, 5, "#27407a");
  // The waving arm, turning at the shoulder.
  g.save();
  g.translate(21, -58);
  g.rotate((-150 * Math.PI * wave) / 180);
  round(g, -5, -2, 10, 30, 5, "#2f7de1");
  g.beginPath();
  g.arc(0, 28, 6, 0, Math.PI * 2);
  g.fillStyle = "#f2c29b";
  g.fill();
  g.restore();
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
    inputs: { at: Vec3 | null; from: Vec3 | null; label: string; still: boolean; onTap: (() => void) | null; marker?: boolean };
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
      this.root.visible = !near;
      if (near) return;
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
        draw(g, "", 0, 0, 0);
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

/** Where the child may stand, best first: the next stop's spot on the floor, then the scan points on the way there. */
export type KidSpots = { next: Vec3 | null; route: Vec3[]; floorY: number | null };

type Renderer = { getWorldPositionData?(screen: { x: number; y: number }, height?: number, hidden?: boolean): Promise<{ position?: Vec3 }> };

const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** A point on the child: where on the screen, and where in the room. */
type Sample = { x: number; y: number; at: Vec3 };

/** Is a spot in view: the child there (feet, middle, both sides, head) in front of the camera, well inside the picture and not under the guide's card. */
function inView(sdk: MpSdk, pose: CameraPose, frame: HTMLElement, p: Vec3): Sample[] | null {
  if (!sdk.Conversion || !inFront(pose, p)) return null;
  const w = frame.clientWidth;
  const h = frame.clientHeight;
  const fr = frame.getBoundingClientRect();
  const card = document.querySelector(".gd-card")?.getBoundingClientRect();
  // Sideways on the screen: across the line from the camera to the spot.
  const d = Math.hypot(p.x - pose.position.x, p.z - pose.position.z) || 1;
  const sx = -(p.z - pose.position.z) / d;
  const sz = (p.x - pose.position.x) / d;
  const out: Sample[] = [];
  for (const [up, side] of [[0.12, 0], [0.5, 0], [0.5, 0.17], [0.5, -0.17], [0.92, 0]]) {
    const at = { x: p.x + sx * side, y: p.y + up, z: p.z + sz * side };
    const s = sdk.Conversion.worldToScreen(at, pose, { w, h });
    if (!(s.x > w * 0.08 && s.x < w * 0.92 && s.y > h * 0.08 && s.y < h * 0.95)) return null;
    if (card && s.x + fr.left > card.left - 16 && s.x + fr.left < card.right + 16 && s.y + fr.top > card.top - 16 && s.y + fr.top < card.bottom + 16) return null;
    out.push({ x: s.x, y: s.y, at });
  }
  return out;
}

/** Is anything in front of it (a wall, a cupboard)? Asked of Matterport's model at its feet, middle, sides and head - all must be free. */
async function hidden(sdk: MpSdk, pose: CameraPose, at: Sample[]): Promise<boolean> {
  const r = (sdk as unknown as { Renderer?: Renderer }).Renderer;
  if (!r?.getWorldPositionData) return false;
  const c = pose.position;
  for (const s of at) {
    const hp = (await r.getWorldPositionData({ x: s.x, y: s.y }).catch(() => null))?.position;
    if (hp && Math.hypot(hp.x - c.x, hp.y - c.y, hp.z - c.z) < Math.hypot(s.at.x - c.x, s.at.y - c.y, s.at.z - c.z) - 0.25) return true;
  }
  return false;
}

/** Spots on the floor to try (parts of the picture), best first: a little ahead, on the side away from the guide's card. */
const FLOOR_TRIES: [number, number][] = [0.78, 0.72, 0.84, 0.66, 0.9, 0.62].flatMap((fy) => [0.7, 0.8, 0.6, 0.88, 0.5, 0.4, 0.3, 0.22].map((fx): [number, number] => [fx, fy]));

/**
 * Where the child stands now - always somewhere the visitor sees it: the next stop, if it is in view; else the first
 * scan point on the way there that is; else a free bit of floor in the picture (a few metres ahead).
 */
async function pickSpot(sdk: MpSdk, pose: CameraPose, frame: HTMLElement, spots: KidSpots): Promise<Vec3 | null> {
  const cam = pose.position;
  for (const p of [spots.next, ...spots.route]) {
    if (!p) continue;
    const d = flat(p, cam);
    if (d < 1.4 || d > 9) continue;
    const at = inView(sdk, pose, frame, p);
    if (at && !(await hidden(sdk, pose, at))) return p;
  }
  // The floor in the picture: a few spots in its lower part, left and right of the card's side first.
  const r = (sdk as unknown as { Renderer?: Renderer }).Renderer;
  if (!r?.getWorldPositionData || spots.floorY == null) return null;
  const w = frame.clientWidth;
  const h = frame.clientHeight;
  for (const [fx, fy] of FLOOR_TRIES) {
    const hit = await r.getWorldPositionData({ x: w * fx, y: h * fy }).catch(() => null);
    const p = hit?.position;
    if (!p || Math.abs(p.y - spots.floorY) > 0.25) continue;
    const d = flat(p, cam);
    if (d < 1.3 || d > 6) continue;
    // Its head free too (floor under a table is no place to stand).
    const v = inView(sdk, pose, frame, p);
    if (v && !(await hidden(sdk, pose, v))) return p;
  }
  return null;
}

/**
 * The child on a child's tour: from each stop (`stop`, its index) it stands where the visitor sees it, towards the
 * next stop (`spots`, asked when it picks a place). It picks again when the visitor has turned it out of view.
 * Matterport's grey circles are hidden while `on` and come back after.
 */
export function useKidGuide3d(
  sdk: MpSdk | null,
  on: boolean,
  stop: number | null,
  spots: () => KidSpots,
  frame: React.RefObject<HTMLIFrameElement | null>,
  label: string,
  onTap: () => void
) {
  const scene = (sdk as unknown as { Scene?: Scene } | null)?.Scene;
  const comp = useRef<{ inputs: Record<string, unknown> } | null>(null);
  const tap = useRef(onTap);
  const ask = useRef(spots);
  const labelNow = useRef(label);
  const spot = useRef<Vec3 | null>(null);
  useEffect(() => {
    tap.current = onTap;
    ask.current = spots;
    labelNow.current = label;
    if (comp.current && comp.current.inputs.label !== label) comp.current.inputs.label = label;
  });
  const from = useRef<Vec3 | null>(null);
  const put = (p: Vec3 | null, cam: Vec3 | null = null) => {
    spot.current = p;
    from.current = p ? cam : null;
    const c = comp.current;
    if (!c) return;
    c.inputs.from = from.current;
    const had = c.inputs.at as Vec3 | null;
    if (p?.x !== had?.x || p?.y !== had?.y || p?.z !== had?.z) c.inputs.at = p;
  };
  // Made the first time it's needed, gone with the tour.
  useEffect(() => {
    if (!scene || !on || comp.current) return;
    let obj: SceneObject | null = null;
    let alive = true;
    (async () => {
      if (!registered.has(scene)) {
        registered.add(scene);
        const Kid = factory() as unknown as new () => object;
        await scene.register("nv.kid", () => new Kid());
      }
      const [o] = await scene.createObjects(1);
      if (!alive) return o.stop();
      obj = o;
      const still = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      comp.current = o.addNode().addComponent("nv.kid", { at: spot.current, from: from.current, label: labelNow.current, still, onTap: () => tap.current() });
      o.start();
    })().catch((err: unknown) => console.warn("Følg barnet: figuren kunne ikke laves", err));
    return () => {
      alive = false;
      obj?.stop();
      comp.current = null;
    };
  }, [scene, on]);
  // Places it, stop by stop: once the view has settled, and again when it has been out of view for a moment.
  useEffect(() => {
    put(null);
    if (!sdk?.Camera?.pose || !on || stop == null) return;
    let pose: CameraPose | null = null;
    let movedAt = performance.now();
    let offSince = 0;
    let busy = false;
    const sub = sdk.Camera.pose.subscribe((p) => {
      cameraAt = p.position;
      const was = pose;
      pose = p;
      if (!was || flat(was.position, p.position) > 0.01 || Math.abs(was.rotation.x - p.rotation.x) + Math.abs(was.rotation.y - p.rotation.y) > 0.3) movedAt = performance.now();
    });
    const timer = setInterval(() => {
      const el = frame.current;
      const now = performance.now();
      if (busy || !pose || !el || now - movedAt < 700) return;
      // The visitor has walked off (or flies on): a new place, checked from where they stand now.
      if (from.current && flat(from.current, pose.position) > 0.3) put(null);
      const cur = spot.current;
      if (cur && flat(cur, pose.position) >= 1.2 && inView(sdk, pose, el, cur)) {
        offSince = 0;
        return;
      }
      if (cur && !offSince) offSince = now;
      if (cur && now - offSince < 1500) return;
      busy = true;
      const at = pose;
      void pickSpot(sdk, at, el, ask.current())
        .then((p) => {
          offSince = 0;
          // Nowhere better to stand: it stays where it was (it comes back in view when the visitor turns).
          if (p || !cur) put(p, at.position);
        })
        .finally(() => (busy = false));
    }, 500);
    return () => {
      sub.cancel();
      clearInterval(timer);
    };
  }, [sdk, on, stop, frame]);
  // Matterport's own circles off while the child shows the way - back when it's done.
  useEffect(() => {
    const settings = (sdk as unknown as { Settings?: { update(key: string, value: unknown): Promise<unknown> } } | null)?.Settings;
    if (!settings || !on) return;
    void settings.update("features/sweep_pucks", false).catch(() => {});
    return () => void settings.update("features/sweep_pucks", true).catch(() => {});
  }, [sdk, on]);
  /** Where the guiding child stands now (null = nowhere). */
  return useCallback(() => spot.current, []);
}

/** A scan point the visitor can walk to, with the spot on the floor where its circle would be. */
export type KidMarker = { id: string; at: Vec3 };

/**
 * On a child's tour: a small child stands on every scan point around - in place of Matterport's grey circles (hidden
 * while the tour runs) - also when the visitor walks about on their own. A tap walks there (`onWalk`). `markers` is
 * asked twice a second (the scan points are Matterport's, not React's); `avoid` is where the guiding child stands, so
 * the two never stand in the same place.
 */
export function useKidMarkers(sdk: MpSdk | null, on: boolean, markers: () => KidMarker[], avoid: () => Vec3 | null, onWalk: (id: string) => void) {
  const scene = (sdk as unknown as { Scene?: Scene } | null)?.Scene;
  const ask = useRef(markers);
  const away = useRef(avoid);
  const walk = useRef(onWalk);
  useEffect(() => {
    ask.current = markers;
    away.current = avoid;
    walk.current = onWalk;
  });
  useEffect(() => {
    if (!scene || !on) return;
    const objects = new Map<string, SceneObject>();
    let alive = true;
    let busy = false;
    const sync = async () => {
      if (!registered.has(scene)) {
        registered.add(scene);
        const Kid = factory() as unknown as new () => object;
        await scene.register("nv.kid", () => new Kid());
      }
      const not = away.current();
      const want = ask.current().filter((m) => !not || flat(m.at, not) > 0.6);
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
        o.addNode().addComponent("nv.kid", { at: m.at, from: null, label: "", still: true, marker: true, onTap: () => walk.current(m.id) });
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
  }, [scene, on]);
}
