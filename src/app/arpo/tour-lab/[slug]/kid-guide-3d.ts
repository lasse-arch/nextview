"use client";

import { useEffect, useRef } from "react";
import type { MpSdk, Vec3 } from "../matterport";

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

/** The component Matterport runs for the child (its component style: inputs, onInit, onTick, onEvent …). */
function factory() {
  return function KidGuide(this: {
    inputs: { at: Vec3 | null; label: string; still: boolean; onTap: (() => void) | null };
    outputs: { objectRoot: unknown; collider: unknown };
    events: Record<string, boolean>;
    context: { three: Obj3; camera?: Obj3 };
    root?: Obj3;
    kid?: Obj3;
    canvas?: HTMLCanvasElement;
    texture?: Obj3;
    shownAt?: number;
    lastDraw?: number;
    onInit(): void;
    onTick(): void;
    onInputsUpdated(): void;
    onEvent(type: string): void;
    onDestroy(): void;
  }) {
    this.inputs = { at: null, label: "", still: false, onTap: null };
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
      const near = !at || !cam || Math.hypot(cam.x - at.x, cam.z - at.z) < 1.2;
      this.root.visible = !near;
      if (near) return;
      // Turned to the visitor around the upright axis only (it never tips).
      const p = this.root.position;
      this.kid.lookAt(cam.x, p.y + this.kid.position.y, cam.z);
      // Pops up when it arrives at a new spot.
      const t = performance.now();
      const since = (t - (this.shownAt ?? t)) / 1000;
      const grow = this.inputs.still ? 1 : Math.min(1, since / 0.35);
      this.root.scale.setScalar(0.6 + 0.4 * (1 - (1 - grow) ** 3));
      // About 25 frames a second is plenty for a drawing.
      if (t - (this.lastDraw ?? 0) < 40) return;
      this.lastDraw = t;
      const g = this.canvas.getContext("2d");
      if (!g) return;
      if (this.inputs.still) draw(g, this.inputs.label, 0, 0.6, 1);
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

type Want = { at: Vec3 | null; label: string };
function apply(c: { inputs: Record<string, unknown> } | null, w: Want) {
  if (!c) return;
  const had = c.inputs.at as Vec3 | null;
  if (c.inputs.label !== w.label) c.inputs.label = w.label;
  if (w.at?.x !== had?.x || w.at?.y !== had?.y || w.at?.z !== had?.z) c.inputs.at = w.at;
}

/**
 * Shows the child at the spot `where` gives (a spot on the floor, or null = not shown) - asked after every render, as
 * the scan points' data is Matterport's, not React's. One scene object for the tour's life, moved as
 * the guide goes on. Matterport's grey circles are hidden while `on` and come back after.
 */
export function useKidGuide3d(sdk: MpSdk | null, on: boolean, where: () => Vec3 | null, label: string, onTap: () => void) {
  const scene = (sdk as unknown as { Scene?: Scene } | null)?.Scene;
  const comp = useRef<{ inputs: Record<string, unknown> } | null>(null);
  const tap = useRef(onTap);
  const want = useRef<Want>({ at: null, label: "" });
  // The newest wishes, handed to the child as they change.
  useEffect(() => {
    tap.current = onTap;
    want.current = { at: on ? where() : null, label };
    apply(comp.current, want.current);
  });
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
      comp.current = o.addNode().addComponent("nv.kid", { at: null, label: "", still, onTap: () => tap.current() });
      o.start();
      apply(comp.current, want.current);
    })().catch((err: unknown) => console.warn("Følg barnet: figuren kunne ikke laves", err));
    return () => {
      alive = false;
      obj?.stop();
      comp.current = null;
    };
  }, [scene, on]);
  // The camera, from the SDK's own pose.
  useEffect(() => {
    if (!sdk?.Camera?.pose || !on) return;
    const sub = sdk.Camera.pose.subscribe((pose) => {
      cameraAt = pose.position;
    });
    return () => sub.cancel();
  }, [sdk, on]);
  // Matterport's own circles off while the child shows the way - back when it's done.
  useEffect(() => {
    const settings = (sdk as unknown as { Settings?: { update(key: string, value: unknown): Promise<unknown> } } | null)?.Settings;
    if (!settings || !on) return;
    void settings.update("features/sweep_pucks", false).catch(() => {});
    return () => void settings.update("features/sweep_pucks", true).catch(() => {});
  }, [sdk, on]);
}
