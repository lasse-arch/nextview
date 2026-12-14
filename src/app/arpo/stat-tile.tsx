"use client";

import { useLayoutEffect, useRef, useState } from "react";

export function StatTile({
  label,
  value,
  sub,
  tone = "default",
  money,
  tooltipRows,
  badge,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "good" | "critical";
  money?: boolean;
  tooltipRows?: { label: string; value: string }[];
  badge?: React.ReactNode;
}) {
  // Hover (a mouse) shows the deals as a popup; a tap (phone) opens them
  // inside the tile, which then spans the whole row so nothing runs off screen.
  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const valueColor = tone === "good" ? "text-emerald-700" : tone === "critical" ? "text-red-700" : "text-slate-900";
  const hasTooltip = Boolean(tooltipRows && tooltipRows.length > 0);
  const shown = hasTooltip && (hovered || open);
  // The popup starts at the tile's left edge; on the last tiles of a row it would run off the screen, so it then
  // lines up with the tile's right edge instead.
  const popup = useRef<HTMLDivElement>(null);
  const [alignRight, setAlignRight] = useState(false);
  useLayoutEffect(() => {
    if (!shown || !popup.current) return;
    const tile = popup.current.parentElement?.getBoundingClientRect();
    if (!tile) return;
    setAlignRight(tile.left + popup.current.offsetWidth > document.documentElement.clientWidth - 8);
  }, [shown, tooltipRows]);

  return (
    <div
      className={`relative min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${
        hasTooltip ? "cursor-pointer select-none" : ""
      } ${open ? "col-span-2 sm:col-span-1" : ""}`}
      onPointerEnter={(e) => hasTooltip && e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={(e) => {
        setHovered(false);
        if (e.pointerType === "mouse") setOpen(false);
      }}
      onClick={() => hasTooltip && setOpen((o) => !o)}
      role={hasTooltip ? "button" : undefined}
      tabIndex={hasTooltip ? 0 : undefined}
      aria-expanded={hasTooltip ? shown : undefined}
      onKeyDown={(e) => {
        if (hasTooltip && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          setOpen((o) => !o);
        }
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-h-[28px] min-w-0 flex-1 break-words text-[11px] font-semibold uppercase leading-tight tracking-wide text-slate-500">
          {label}
        </div>
        {badge}
        {hasTooltip && (
          <span aria-hidden className={`shrink-0 text-xs text-slate-400 transition-transform sm:hidden ${open ? "rotate-180" : ""}`}>
            ▾
          </span>
        )}
      </div>
      <div className={`mt-1 truncate text-xl font-semibold sm:text-2xl ${valueColor} ${money ? "money" : ""}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-400">{sub}</div>}
      {shown && (
        <div
          ref={popup}
          className={`mt-3 space-y-1 border-t border-slate-100 pt-2 text-xs sm:pointer-events-none sm:absolute ${alignRight ? "sm:right-0" : "sm:left-0"} sm:top-full sm:z-10 sm:mt-1 sm:min-w-[12rem] sm:max-w-[min(28rem,calc(100vw-2rem))] sm:space-y-0 sm:rounded-md sm:border-0 sm:bg-slate-900 sm:px-3 sm:py-2 sm:font-medium sm:text-white sm:shadow-lg`}
        >
          {tooltipRows!.map((row, i) => (
            <p key={`${i}-${row.label}`} className="flex justify-between gap-4">
              <span className="min-w-0 truncate text-slate-600 sm:text-slate-300">{row.label}</span>
              {/* Mono, so the amounts' digits line up under each other - the
                  app's Geist font has no tabular figures. */}
              <span className="money shrink-0 font-mono text-slate-900 sm:text-white">{row.value}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
