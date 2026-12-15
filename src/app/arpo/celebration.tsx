"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Celebration } from "@/lib/celebrations";
import { celebrationFaces, type Face } from "@/lib/actions/celebration-faces";

/*
 * The celebration on top of Arpo (lib/celebrations.ts says what): a banner over the page, fireworks the first time it's
 * seen in a session (and again on "Fyr en raket af"), the seller's picture (the whole team's for the team's millions)
 * spinning round the screen on "Spin mig rundt", beer flooding the page on "Drik en øl på Arpo" (champagne on "Skål i champagne" New Year's Eve), snow at Christmas. Nothing can be clicked through the effects,
 * they stop when the tab is hidden, and with "reduce motion" only the banner is shown. Closed, a banner stays away for
 * the rest of the day on this computer.
 */

const STYLE: Record<Celebration["kind"], { bg: string; icon: string }> = {
  salg: { bg: "linear-gradient(100deg,#1d2b53,#7e2553 55%,#ff8a00)", icon: "🎆" },
  team: { bg: "linear-gradient(100deg,#0f5132,#1d4ed8 55%,#9333ea)", icon: "🏆" },
  jul: { bg: "linear-gradient(100deg,#7f1d1d,#b91c1c 50%,#14532d)", icon: "🎄" },
  nytaar: { bg: "linear-gradient(100deg,#0b1026,#312e81 55%,#a16207)", icon: "🥂" },
};

const party = "rounded-full bg-white/15 px-2 py-1 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/25 sm:px-3 sm:py-1.5 sm:text-xs";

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
  const [beer, setBeer] = useState(0);
  const [bubbly, setBubbly] = useState(0);
  const [spin, setSpin] = useState<{ n: number; faces: Face[] } | null>(null);
  const spinIt = async (key: string) => {
    if (calm) return;
    const faces = await celebrationFaces(key).catch(() => [] as Face[]);
    if (faces.length) setSpin((s) => ({ n: (s?.n ?? 0) + 1, faces }));
  };

  // Only on Arpo's own pages - never over a tour (a tour's page or its editor), which may be shown to a customer.
  const path = usePathname() ?? "";
  const onTour = path.startsWith("/arpo/tour-lab/") && !/^\/arpo\/tour-lab\/(personer|papirkurv)(\/|$)/.test(path);

  useEffect(() => {
    if (onTour) return;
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
  }, [items, onTour]);

  const shown = ready ? items.filter((c) => !closed.includes(c.key)) : [];
  const christmas = items.some((c) => c.kind === "jul");
  if (onTour) return null;

  return (
    <>
      {fire > 0 && <Fireworks key={fire} />}
      {beer > 0 && <Beer key={`b${beer}`} />}
      {bubbly > 0 && <Beer key={`c${bubbly}`} champagne />}
      {spin && <Spin key={`s${spin.n}`} faces={spin.faces} />}
      {christmas && ready && !calm && <Snow />}
      {shown.map((c) => (
        <div key={c.key} className="relative mx-4 mt-2 overflow-hidden rounded-xl px-3 py-2 text-white shadow-md sm:mx-6 sm:mt-3 sm:rounded-2xl sm:px-5 sm:py-4 sm:shadow-lg md:mx-10" style={{ background: STYLE[c.kind].bg }} role="status">
          <div className="flex items-center gap-2.5 sm:gap-4">
            <span className="text-xl sm:text-3xl" aria-hidden>
              {STYLE[c.kind].icon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold leading-tight sm:text-xl">{c.title}</div>
              <div className="hidden text-sm text-white/85 sm:block">{c.text}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {c.kind !== "jul" && (
                <button type="button" onClick={() => !calm && setFire((n) => n + 1)} title="Fyr en raket af" aria-label="Fyr en raket af" className={party}>
                  <span className="hidden sm:inline">Fyr en raket af </span>🚀
                </button>
              )}
              {(c.kind === "salg" || c.kind === "team") && (
                <button type="button" onClick={() => spinIt(c.key)} title={c.kind === "team" ? "Spin os rundt" : "Spin mig rundt"} aria-label={c.kind === "team" ? "Spin os rundt" : "Spin mig rundt"} className={party}>
                  <span className="hidden sm:inline">{c.kind === "team" ? "Spin os rundt" : "Spin mig rundt"} </span>🌀
                </button>
              )}
              {(c.kind === "salg" || c.kind === "team") && (
                <button type="button" onClick={() => !calm && setBeer((n) => n + 1)} title="Drik en øl på Arpo" aria-label="Drik en øl på Arpo" className={party}>
                  <span className="hidden sm:inline">Drik en øl på Arpo </span>🍺
                </button>
              )}
              {c.kind === "nytaar" && (
                <button type="button" onClick={() => !calm && setBubbly((n) => n + 1)} title="Skål i champagne" aria-label="Skål i champagne" className={party}>
                  <span className="hidden sm:inline">Skål i champagne </span>🍾
                </button>
              )}
              <button
                type="button"
                aria-label="Luk"
                onClick={() => {
                  store.set(window.localStorage, `fejring-lukket:${c.key}`, today());
                  setClosed((x) => [...x, c.key]);
                }}
                className="rounded-full px-1.5 py-1 text-sm text-white/70 hover:bg-white/15 hover:text-white sm:px-2"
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

/**
 * "Drik en øl på Arpo": beer rises up the page with foam and bubbles, stays a moment and runs out again (about 7
 * seconds). `champagne` (New Year's Eve): pale gold, many fine bubbles, a thin mousse instead of the beer's foam.
 */
function Beer({ champagne = false }: { champagne?: boolean }) {
  const bubbles = useRef<{ x: number; y: number; r: number; v: number }[]>([]);
  const ref = useCanvas((ctx, w, h, t) => {
    const up = 2600;
    const stay = 1800;
    const down = 2400;
    if (t > up + stay + down) return false;
    const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    const share = t < up ? ease(t / up) : t < up + stay ? 1 : 1 - ease((t - up - stay) / down);
    const top = h - share * h * 0.78;
    // The beer, with a wavy top.
    const wave = (x: number) => top + Math.sin(x / 55 + t / 260) * 7 + Math.sin(x / 23 - t / 180) * 3;
    const g = ctx.createLinearGradient(0, top, 0, h);
    g.addColorStop(0, champagne ? "rgba(250,236,170,0.9)" : "rgba(246,178,38,0.93)");
    g.addColorStop(1, champagne ? "rgba(222,190,100,0.92)" : "rgba(196,110,8,0.95)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, wave(x));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // Bubbles rising in it.
    if (bubbles.current.length < (champagne ? 320 : 140) && share > 0.05)
      for (let i = 0; i < (champagne ? 9 : 4); i++) bubbles.current.push({ x: Math.random() * w, y: h + 5, r: champagne ? 0.8 + Math.random() * 1.6 : 1 + Math.random() * 3, v: champagne ? 2 + Math.random() * 3 : 1 + Math.random() * 2.5 });
    ctx.fillStyle = champagne ? "rgba(255,255,245,0.85)" : "rgba(255,244,214,0.7)";
    for (const b of bubbles.current) {
      b.y -= b.v;
      b.x += Math.sin((b.y + b.r * 40) / 30) * 0.3;
      if (b.y < wave(b.x) + 8) b.y = h + 5 + Math.random() * 40;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // The foam on top.
    ctx.fillStyle = "rgba(255,252,240,0.97)";
    if (champagne) {
      // A thin mousse along the top.
      for (let x = -5; x <= w + 10; x += 7) {
        ctx.beginPath();
        ctx.arc(x, wave(x) - 1, 3 + Math.sin(x * 2.3) * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    }
    for (let x = -10; x <= w + 20; x += 18) {
      const y = wave(x);
      ctx.beginPath();
      ctx.arc(x, y - 4, 14 + Math.sin(x * 1.7) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(0, top - 6, w, 12);
    return true;
  });
  return <canvas ref={ref} className={canvasClass} aria-hidden />;
}

/**
 * "Spin mig rundt": the pictures fly round the whole screen, spinning and bouncing off the edges, for about 7 seconds.
 * One seller: their picture big plus a swarm of smaller copies. The team: everyone, twice. No picture: the initial.
 */
function Spin({ faces }: { faces: Face[] }) {
  type Sprite = { img: HTMLImageElement | null; name: string; x: number; y: number; vx: number; vy: number; a: number; va: number; r: number; hue: number };
  const sprites = useRef<Sprite[] | null>(null);
  const [images] = useState<(HTMLImageElement | null)[]>(() =>
    faces.map((f) => {
      if (!f.src) return null;
      const img = new Image();
      img.src = f.src;
      return img;
    }),
  );
  const ref = useCanvas((ctx, w, h, t) => {
    const total = 7000;
    if (t > total) return false;
    if (!sprites.current) {
      const base = Math.min(w, h);
      const list: { i: number; r: number }[] =
        faces.length === 1
          ? [{ i: 0, r: base * 0.2 }, ...Array.from({ length: 9 }, () => ({ i: 0, r: base * (0.06 + Math.random() * 0.06) }))]
          : faces.flatMap((_, i) => [{ i, r: base * (0.08 + Math.random() * 0.05) }, { i, r: base * (0.05 + Math.random() * 0.04) }]).slice(0, 40);
      sprites.current = list.map(({ i, r }) => {
        const speed = 4 + Math.random() * 6;
        const dir = Math.random() * Math.PI * 2;
        return {
          img: images[i],
          name: faces[i].name,
          x: r + Math.random() * Math.max(1, w - 2 * r),
          y: r + Math.random() * Math.max(1, h - 2 * r),
          vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed,
          a: Math.random() * Math.PI * 2,
          va: (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.14),
          r,
          hue: [...faces[i].name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7),
        };
      });
    }
    // Grow in at the start, fade out at the end.
    const grow = Math.min(1, t / 600);
    ctx.globalAlpha = t > total - 900 ? Math.max(0, (total - t) / 900) : 1;
    for (const s of sprites.current) {
      s.x += s.vx;
      s.y += s.vy;
      s.a += s.va;
      if (s.x < s.r || s.x > w - s.r) {
        s.vx = -s.vx;
        s.x = Math.min(Math.max(s.x, s.r), w - s.r);
      }
      if (s.y < s.r || s.y > h - s.r) {
        s.vy = -s.vy;
        s.y = Math.min(Math.max(s.y, s.r), h - s.r);
      }
      const r = s.r * (0.3 + 0.7 * grow);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.a);
      ctx.beginPath();
      ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.shadowColor = "rgba(0,0,0,.3)";
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.clip();
      if (s.img && s.img.complete && s.img.naturalWidth) {
        const k = Math.max((2 * r) / s.img.naturalWidth, (2 * r) / s.img.naturalHeight);
        const iw = s.img.naturalWidth * k;
        const ih = s.img.naturalHeight * k;
        ctx.drawImage(s.img, -iw / 2, -ih / 2, iw, ih);
      } else {
        ctx.fillStyle = `hsl(${s.hue} 70% 55%)`;
        ctx.fillRect(-r, -r, 2 * r, 2 * r);
        ctx.fillStyle = "#fff";
        ctx.font = `700 ${Math.round(r)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((s.name[0] ?? "?").toUpperCase(), 0, r * 0.05);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    return true;
  });
  return <canvas ref={ref} className={canvasClass} aria-hidden />;
}
