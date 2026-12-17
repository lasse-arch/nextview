"use client";

import { useEffect, useRef } from "react";
import type { MpSdk, Vec3 } from "../matterport";

/*
 * Find vej's line as a real ribbon on the floor in Matterport's own 3D scene (Scene API, as staging-3d.ts): the room's
 * tables, chairs and walls hide it where they stand in front of it, so it never seems to run through them - as the
 * flat line drawn over the picture did. Little white dots flow along it towards the goal.
 */

// Matterport's own THREE (context.three) - its types aren't installed here, so loosely typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj3 = any;
type Scene = {
  register(name: string, factory: () => unknown): Promise<unknown>;
  createObjects(n: number): Promise<SceneObject[]>;
};
type SceneObject = { addNode(): { addComponent(name: string, inputs?: Record<string, unknown>): { inputs: Record<string, unknown> } }; start(): void; stop(): void };

/** The ribbon's width and its height over the floor, in metres. */
const WIDTH = 0.24;
const LIFT = 0.04;
/** One dot every DOT metres along the line. */
const DOT = 0.55;

/** The ribbon's look: the tour's colour, see-through, with a white dot in the middle (repeated along the line). */
function dotTexture(color: string): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 128;
  const g = cv.getContext("2d")!;
  g.globalAlpha = 0.55;
  g.fillStyle = color || "#2f7de1";
  g.beginPath();
  g.roundRect(4, 0, 56, 128, 0);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(32, 64, 15, 0, Math.PI * 2);
  g.fill();
  return cv;
}

/** A flat strip along the points (mitred at the bends, so it's one even band), u across and v along it in DOTs. */
function ribbon(THREE: Obj3, pts: Vec3[]): Obj3 {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let along = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    // The direction here (the bends' two directions averaged), and the side across it on the floor.
    const d1 = norm(i > 0 ? p.x - a.x : b.x - p.x, i > 0 ? p.z - a.z : b.z - p.z);
    const d2 = norm(i < pts.length - 1 ? b.x - p.x : p.x - a.x, i < pts.length - 1 ? b.z - p.z : p.z - a.z);
    const t = norm(d1[0] + d2[0], d1[1] + d2[1]);
    const side = [-t[1], t[0]];
    // Wider at a bend (a mitre), but never more than twice - a sharp turn doesn't spike.
    const cos = Math.max(0.5, t[0] * d2[0] + t[1] * d2[1]);
    const half = WIDTH / 2 / cos;
    if (i > 0) along += Math.hypot(p.x - a.x, p.z - a.z);
    const y = p.y + LIFT;
    pos.push(p.x + side[0] * half, y, p.z + side[1] * half, p.x - side[0] * half, y, p.z - side[1] * half);
    uv.push(0, along / DOT, 1, along / DOT);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

function norm(x: number, z: number): [number, number] {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

function factory() {
  return function RouteRibbon(this: {
    inputs: { points: Vec3[]; color: string; still: boolean };
    outputs: { objectRoot: unknown };
    context: { three: Obj3 };
    mesh?: Obj3;
    texture?: Obj3;
    color?: string;
    onInit(): void;
    onInputsUpdated(): void;
    onTick(delta: number): void;
    onDestroy(): void;
  }) {
    this.inputs = { points: [], color: "", still: false };
    this.onInit = function () {
      const THREE = this.context.three;
      // Drawn a little in front of the floor in depth: Matterport's floor is a rough mesh, which would cut it into pieces.
      const mat = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
      this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      this.mesh.renderOrder = 2;
      this.outputs.objectRoot = this.mesh;
      this.onInputsUpdated();
    };
    this.onInputsUpdated = function () {
      const THREE = this.context.three;
      if (!this.mesh) return;
      if (this.color !== this.inputs.color || !this.texture) {
        this.texture?.dispose();
        this.color = this.inputs.color;
        this.texture = new THREE.CanvasTexture(dotTexture(this.inputs.color));
        this.texture.colorSpace = THREE.SRGBColorSpace;
        this.texture.wrapS = THREE.ClampToEdgeWrapping;
        this.texture.wrapT = THREE.RepeatWrapping;
        this.mesh.material.map = this.texture;
        this.mesh.material.needsUpdate = true;
      }
      const pts = this.inputs.points ?? [];
      this.mesh.geometry.dispose();
      this.mesh.geometry = pts.length > 1 ? ribbon(THREE, pts) : new THREE.BufferGeometry();
      this.mesh.visible = pts.length > 1;
    };
    this.onTick = function (delta: number) {
      // The dots flow towards the goal (about 0.8 m a second).
      if (this.texture && !this.inputs.still) this.texture.offset.y -= ((delta || 16) / 1000) * (0.8 / DOT);
    };
    this.onDestroy = function () {
      this.texture?.dispose();
      if (this.mesh) {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
      }
      this.mesh = this.texture = undefined;
    };
  };
}

const registered = new WeakSet<object>();

/**
 * Find vej's line in 3D: `points` on the floor, from where the visitor stands to the goal ([] = none). Returns false
 * when the viewer has no Scene API - the flat line over the picture (RouteLine) is used then.
 */
export function useRoute3d(sdk: MpSdk | null, points: Vec3[], color: string): boolean {
  const scene = (sdk as unknown as { Scene?: Scene } | null)?.Scene;
  const comp = useRef<{ inputs: Record<string, unknown> } | null>(null);
  const want = useRef({ points, color });
  const key = JSON.stringify(points);
  useEffect(() => {
    want.current = { points, color };
    const c = comp.current;
    if (!c) return;
    c.inputs.color = color;
    c.inputs.points = points;
    // `key` stands for the points.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, color]);
  useEffect(() => {
    if (!scene) return;
    let obj: SceneObject | null = null;
    let alive = true;
    (async () => {
      if (!registered.has(scene)) {
        registered.add(scene);
        const Ribbon = factory() as unknown as new () => object;
        await scene.register("nv.route", () => new Ribbon());
      }
      const [o] = await scene.createObjects(1);
      if (!alive) return o.stop();
      obj = o;
      const still = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      comp.current = o.addNode().addComponent("nv.route", { ...want.current, still });
      o.start();
    })().catch((err: unknown) => console.warn("Find vej: stregen i 3D kunne ikke laves", err));
    return () => {
      alive = false;
      obj?.stop();
      comp.current = null;
    };
  }, [scene]);
  return Boolean(scene);
}
