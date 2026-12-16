"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { DK_H, DK_PATH, DK_W } from "../../../site-engine/src/skins/nextview360/sections/dk-map";
import type { CustomerMapPoint } from "@/lib/customer-map-data";
import { placeForCustomerMap } from "@/lib/actions/customer-map";

/*
 * "Vores kunder i Danmark" on Arpo's front page, drawn like the map on nextview360.dk (WorkMap.astro): the same outline
 * and projection, white land on lavender, blue dots with a soft ring. Next to it "Kunder tæt på": an address, postal
 * code or town -> the nearest customers with the distance, marked on the map. Positions are the customer's town
 * (lib/geocode.ts), so distances are about.
 */

/** The outline's projection (site-engine dk-map.ts). The outline reaches past DK_W with Bornholm, so the drawing is wider. */
const L0 = 7.9, L1 = 12.85, B0 = 54.52, B1 = 57.8;
const VIEW_W = 1480;
const toMap = (lat: number, lon: number) => ({ x: ((lon - L0) / (L1 - L0)) * DK_W, y: ((B1 - lat) / (B1 - B0)) * DK_H });
const onMap = (lat: number, lon: number) => lon >= L0 - 0.3 && lon <= 15.3 && lat >= B0 - 0.2 && lat <= B1 + 0.2;

/**
 * A spot on land: positions are the town's middle, and a coastal town (or the dots spread around it) can fall in the
 * water on a drawing this coarse - then the nearest point on land, looked for in widening rings.
 */
function toLand(land: SVGGeometryElement, x: number, y: number, taken: { x: number; y: number }[]) {
  // The whole dot on land (its middle and its edge all round), not just its middle on the coastline.
  const inside = (px: number, py: number) =>
    land.isPointInFill(new DOMPoint(px, py)) &&
    Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2).every((a) => land.isPointInFill(new DOMPoint(px + 10 * Math.cos(a), py + 10 * Math.sin(a))));
  const free = (px: number, py: number) => inside(px, py) && !taken.some((t) => (t.x - px) ** 2 + (t.y - py) ** 2 < 15 ** 2);
  if (free(x, y)) return { x, y };
  for (let r = 4; r <= 120; r += 4) {
    const steps = Math.max(12, Math.round(r / 2));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
      if (free(px, py)) return { x: px, y: py };
    }
  }
  return { x, y };
}
/** How far apart the dots of one town lie (a sunflower spiral, as on the website). */
const SPREAD = 17;
/** How many of the nearest customers are marked on the map (the list scrolls on through all of them). */
const NEAREST = 10;

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function DenmarkMap({ points }: { points: CustomerMapPoint[] }) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [spot, setSpot] = useState<{ lat: number; lon: number; label: string } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, start] = useTransition();
  // The outline, once drawn, so dots can be kept on land (isPointInFill).
  const [land, setLand] = useState<SVGPathElement | null>(null);

  // One dot per customer: the first on its spot, the rest around it, so none hides another.
  const positions = useMemo(() => {
    const groups = new Map<string, CustomerMapPoint[]>();
    for (const p of points) {
      if (!onMap(p.lat, p.lon)) continue;
      const key = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    const out = new Map<string, { x: number; y: number }>();
    const taken: { x: number; y: number }[] = [];
    for (const g of groups.values()) {
      const c = toMap(g[0].lat, g[0].lon);
      g.forEach((p, k) => {
        const r = SPREAD * Math.sqrt(k), a = k * 2.39996;
        const at = { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
        const placed = land ? toLand(land, at.x, at.y, taken) : at;
        taken.push(placed);
        out.set(p.id, placed);
      });
    }
    return out;
  }, [points, land]);

  const ranked = useMemo(() => (spot ? points.map((p) => ({ p, d: km(spot, p) })).sort((a, b) => a.d - b.d) : []), [points, spot]);
  const nearest = ranked.slice(0, NEAREST);
  const near = new Set(nearest.map((n) => n.p.id));

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    start(async () => {
      const at = await placeForCustomerMap(q).catch(() => null);
      setNotFound(!at);
      setSpot(at ? { ...at, label: q } : null);
    });
  };

  const hovered = points.find((p) => p.id === hoveredId) ?? null;
  const hoveredPos = hoveredId ? positions.get(hoveredId) : null;
  const pin = spot && onMap(spot.lat, spot.lon) ? toMap(spot.lat, spot.lon) : null;
  // The ring around the searched spot reaches the farthest of the nearest customers.
  const ring = pin && nearest.length ? (nearest[nearest.length - 1].d / ((L1 - L0) * 111 * Math.cos((56 * Math.PI) / 180))) * DK_W : 0;

  return (
    <div className="grid overflow-hidden rounded-2xl border border-[#E0D7FB] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="relative bg-[#F1ECFF] px-6 py-8">
        <p className="absolute left-5 top-5 z-[1] inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px] font-bold text-[#121D3B] shadow-[0_12px_30px_-14px_rgba(18,29,59,.35)]">
          <i className="h-3 w-3 rounded-full bg-[#2C47C4] shadow-[0_0_0_3px_#AEC6FF]" aria-hidden="true" />
          {points.length} kunder
        </p>
        <div className="relative mx-auto mt-8 w-full max-w-[620px]">
          <svg viewBox={`0 0 ${VIEW_W} ${DK_H}`} className="block h-auto w-full overflow-visible" role="img" aria-label="Danmarkskort med en prik for hver kunde">
            <path ref={setLand} d={DK_PATH} fill="#fff" stroke="#E0D7FB" strokeWidth={2} style={{ filter: "drop-shadow(0 24px 40px rgba(18,29,59,.10))" }} />
            {pin && ring > 0 && <circle cx={pin.x} cy={pin.y} r={ring + 14} fill="#2C47C4" fillOpacity={0.06} stroke="#2C47C4" strokeOpacity={0.35} strokeWidth={2} strokeDasharray="8 8" />}
            {points.map((p) => {
              const pos = positions.get(p.id);
              return pos ? <circle key={`h${p.id}`} cx={pos.x} cy={pos.y} r={19} fill="#AEC6FF" opacity={spot && !near.has(p.id) ? 0.15 : 0.45} /> : null;
            })}
            {points.map((p) => {
              const pos = positions.get(p.id);
              if (!pos) return null;
              const dim = spot && !near.has(p.id);
              return (
                <circle
                  key={p.id}
                  cx={pos.x}
                  cy={pos.y}
                  r={hoveredId === p.id ? 12 : 8}
                  fill={dim ? "#A9B4DE" : "#2C47C4"}
                  stroke="#fff"
                  strokeWidth={3}
                  className="cursor-pointer transition-all"
                  onMouseEnter={() => setHoveredId(p.id)}
                  onMouseLeave={() => setHoveredId((cur) => (cur === p.id ? null : cur))}
                />
              );
            })}
            {pin && (
              <g transform={`translate(${pin.x} ${pin.y})`} pointerEvents="none">
                <path d="M0 0 C -6 -14 -22 -26 -22 -44 A 22 22 0 1 1 22 -44 C 22 -26 6 -14 0 0 Z" fill="#121D3B" stroke="#fff" strokeWidth={3} />
                <circle cy={-44} r={8} fill="#fff" />
              </g>
            )}
          </svg>
          {hovered && hoveredPos && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-[#121D3B] px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg"
              style={{ left: `${(hoveredPos.x / VIEW_W) * 100}%`, top: `${(hoveredPos.y / DK_H) * 100}%`, marginTop: "-10px" }}
            >
              {hovered.name}
              {spot && <span className="ml-1.5 font-normal text-white/70">ca. {Math.round(km(spot, hovered))} km</span>}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col bg-white p-6">
        <h3 className="text-base font-semibold tracking-tight text-[#121D3B]">Kunder tæt på</h3>
        <p className="mt-1 text-[13px] text-slate-500">Skriv en adresse, et postnummer eller en by - så ser du de nærmeste kunder.</p>
        <form onSubmit={search} className="mt-4 flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Fx Vesterbro 12, 9000 Aalborg"
            maxLength={200}
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#2C47C4] focus:bg-white focus:ring-4 focus:ring-[#2C47C4]/10"
          />
          <button type="submit" disabled={busy || !query.trim()} className="rounded-xl bg-[#121D3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1d2b55] disabled:opacity-50">
            {busy ? "Finder …" : "Find"}
          </button>
        </form>
        {notFound && <p className="mt-3 text-[13px] text-[#c4314b]">Kunne ikke finde stedet. Prøv med postnummer og by, fx 9000 Aalborg.</p>}
        {spot && nearest.length > 0 && (
          <>
            <div className="mt-5 flex items-baseline justify-between">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">Nærmest {spot.label}</p>
              <button type="button" className="text-[12px] text-slate-500 hover:text-slate-900" onClick={() => (setSpot(null), setQuery(""))}>
                Ryd
              </button>
            </div>
            <ol className="mt-2 max-h-[440px] divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1">
              {ranked.map(({ p, d }, i) => (
                <li key={p.id} onMouseEnter={() => setHoveredId(p.id)} onMouseLeave={() => setHoveredId((cur) => (cur === p.id ? null : cur))}>
                  <Link href={`/arpo/deals/${p.id}`} className="flex items-center gap-3 rounded-lg px-1.5 py-2 hover:bg-[#F1ECFF]/60">
                    <span className={`grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1 text-[11px] font-bold ${i < NEAREST ? "bg-[#2C47C4] text-white" : "bg-slate-100 text-slate-500"}`}>{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{p.name}</span>
                    <span className="shrink-0 text-[13px] tabular-nums text-slate-500">{d < 1 ? "samme by" : `ca. ${Math.round(d)} km`}</span>
                  </Link>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[11px] text-slate-400">Alle {ranked.length} kunder, nærmeste først. De 10 nærmeste er markeret på kortet. Afstande er målt i luftlinje fra byen.</p>
          </>
        )}
        {!spot && !notFound && (
          <div className="mt-6 grid flex-1 place-items-center rounded-xl border border-dashed border-slate-200 p-6 text-center text-[13px] text-slate-400">
            Godt før et møde: se hvem i nærheden der allerede har en tour.
          </div>
        )}
      </div>
    </div>
  );
}
