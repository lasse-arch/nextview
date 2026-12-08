"use client";

import { useEffect, useRef, useState } from "react";
import type { Celebration } from "@/lib/celebrations";

/*
 * The celebration on top of Arpo (lib/celebrations.ts says what): a banner over the page, fireworks the first time it's
 * seen in a session (and again on "Skyd en raket af"), snow at Christmas. Nothing can be clicked through the effects,
 * they stop when the tab is hidden, and with "reduce motion" only the banner is shown. Closed, a banner stays away for
 * the rest of the day on this computer.
 */

const STYLE: Record<Celebration["kind"], { bg: string; icon: string }> = {
  salg: { bg: "linear-gradient(100deg,#1d2b53,#7e2553 55%,#ff8a00)", icon: "🎆" },
  team: { bg: "linear-gradient(100deg,#0f5132,#1d4ed8 55%,#9333ea)", icon: "🏆" },
  jul: { bg: "linear-gradient(100deg,#7f1d1d,#b91c1c 50%,#14532d)", icon: "🎄" },
  nytaar: { bg: "linear-gradient(100deg,#0b1026,#312e81 55%,#a16207)", icon: "🥂" },
};

const today = () => new Date().toISOString().slice(0, 10);
const store = {
  get: (s: Storage | undefined, k: string) => {
    try {
      return s?.getItem(k) ?? null;
    } catch {
      return null;
    }
  },
  set: (s: Storage | undefined, k: string, v: string) => {
    try {
      s?.setItem(k, v);
    } catch {}
  },
};

export function CelebrationBar({ items }: { items: Celebration[] }) {
  const [closed, setClosed] = useState<string[]>([]);
  // Read in the browser after the first draw (the server can't know what was closed or the motion setting).
  const [ready, setReady] = useState(false);
  const [calm, setCalm] = useState(true);
  const [fire, setFire] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setCalm(still);
      setClosed(items.filter((c) => store.get(window.localStorage, `fejring-lukket:${c.key}`) === today()).map((c) => c.key));
      setReady(true);
      // Fireworks once a session for each new celebration with fireworks.
      const fresh = items.filter((c) => c.kind !== "jul" && !store.get(window.sessionStorage, `fejring-set:${c.key}`));
      if (fresh.length && !still) {
        fresh.forEach((c) => store.set(window.sessionStorage, `fejring-set:${c.key}`, "1"));
        setFire((n) => n + 1);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [items]);

  const shown = ready ? items.filter((c) => !closed.includes(c.key)) : [];
  const christmas = items.some((c) => c.kind === "jul");

  return (
    <>
      {fire > 0 && <Fireworks key={fire} />}
      {christmas && ready && !calm && <Snow />}
      {shown.map((c) => (
        <div key={c.key} className="relative mx-4 mt-3 overflow-hidden rounded-2xl px-5 py-4 text-white shadow-lg sm:mx-6 md:mx-10" style={{ background: STYLE[c.kind].bg }} role="status">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-3xl" aria-hidden>
              {STYLE[c.kind].icon}
            </span>
            <div className="min-w-[200px] flex-1">
              <div className="text-lg font-bold leading-tight sm:text-xl">{c.title}</div>
              <div className="text-sm text-white/85">{c.text}</div>
            </div>
            <div className="ml-auto flex items-center gap-2">
            {c.kind !== "jul" && (
              <button type="button" onClick={() => !calm && setFire((n) => n + 1)} className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/30 hover:bg-white/25">
                Skyd en raket af 🚀
              </button>
            )}
            <button
              type="button"
              aria-label="Luk"
              onClick={() => {
                store.set(window.localStorage, `fejring-lukket:${c.key}`, today());
                setClosed((x) => [...x, c.key]);
              }}
              className="rounded-full px-2 py-1 text-white/70 hover:bg-white/15 hover:text-white"
            >
              ✕
            </button>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

/** A canvas over the whole window that nothing can be clicked through to - drawn until `stop` says so. */
function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => boolean) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    const size = () => {
      const r = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * r;
      canvas.height = window.innerHeight * r;
      ctx.setTransform(r, 0, 0, r, 0, 0);
    };
    size();
    window.addEventListener("resize", size);
    const start = performance.now();
    const loop = (now: number) => {
      if (document.hidden) {
        raf = requestAnimationFrame(loop);
        return;
      }
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (drawRef.current(ctx, window.innerWidth, window.innerHeight, now - start)) raf = requestAnimationFrame(loop);
      else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
    };
  }, []);
  return ref;
}

const canvasClass = "pointer-events-none fixed inset-0 z-[60] h-full w-full";

type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };
type Rocket = { x: number; y: number; vy: number; top: number; color: string };
const COLORS = ["#ff4d4d", "#ffd23f", "#3ddc97", "#4dabff", "#c77dff", "#ff8a00", "#ffffff"];

/** About 7 seconds of rockets going up and bursting, then quiet. */
function Fireworks() {
  const state = useRef({ sparks: [] as Spark[], rockets: [] as Rocket[], next: 0 });
  const ref = useCanvas((ctx, w, h, t) => {
    const s = state.current;
    if (t < 6000 && t >= s.next) {
      s.rockets.push({ x: w * (0.15 + Math.random() * 0.7), y: h, vy: -(9 + Math.random() * 4), top: h * (0.15 + Math.random() * 0.3), color: COLORS[Math.floor(Math.random() * COLORS.length)] });
      s.next = t + 250 + Math.random() * 350;
    }
    for (const r of s.rockets) {
      r.y += r.vy;
      ctx.fillStyle = r.color;
      ctx.fillRect(r.x - 1.5, r.y, 3, 10);
      if (r.y <= r.top) {
        const n = 70 + Math.floor(Math.random() * 40);
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i) / n;
          const sp = 2 + Math.random() * 4;
          s.sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color: Math.random() < 0.8 ? r.color : "#ffffff" });
        }
        r.y = -1e9;
      }
    }
    s.rockets = s.rockets.filter((r) => r.y > -1e8);
    for (const p of s.sparks) {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.97;
      p.vy = p.vy * 0.97 + 0.07;
      p.life -= 0.012;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    s.sparks = s.sparks.filter((p) => p.life > 0);
    return t < 6000 || s.rockets.length > 0 || s.sparks.length > 0;
  });
  return <canvas ref={ref} className={canvasClass} aria-hidden />;
}

/** Light snow falling the whole time (few flakes, so it's quiet on the eye and the computer). */
function Snow() {
  const flakes = useRef<{ x: number; y: number; r: number; v: number; d: number }[]>([]);
  const ref = useCanvas((ctx, w, h, t) => {
    if (!flakes.current.length) flakes.current = Array.from({ length: 70 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.5, v: 0.3 + Math.random() * 0.8, d: Math.random() * Math.PI * 2 }));
    ctx.fillStyle = "rgba(160,190,220,0.75)";
    for (const f of flakes.current) {
      f.y += f.v;
      f.x += Math.sin(t / 1500 + f.d) * 0.4;
      if (f.y > h + 5) {
        f.y = -5;
        f.x = Math.random() * w;
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  });
  return <canvas ref={ref} className={canvasClass} aria-hidden />;
}
