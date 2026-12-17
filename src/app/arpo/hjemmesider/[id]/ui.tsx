"use client";

import { useState } from "react";
import { markKey } from "./text-leaves";

/* The Website-builder's building blocks - the same Apple-style fields as the tour editor. */

export const input =
  "w-full rounded-[10px] border-0 bg-[#f2f2f7] px-3 py-2 text-[15px] text-[#1d1d1f] placeholder:text-[#8e8e93] transition focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]";
export const label = "block text-[13px] font-medium text-[#6e6e73]";
export const smallBtn = "rounded-full bg-[#f2f2f7] px-3 py-1 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#e9e9eb] disabled:opacity-40";
export const blueBtn = "rounded-full bg-[#0071e3] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#0077ed] disabled:opacity-40";

export function Icon({ d, className = "h-[18px] w-[18px]" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} dangerouslySetInnerHTML={{ __html: d }} />;
}

/** A white, rounded group - like a section in the iPhone's Settings. */
export function Group({ title, hint, children, aside }: { title?: string; hint?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section>
      {(title || aside) && (
        <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
          <h3 className="text-[13px] font-medium uppercase tracking-wide text-[#6e6e73]">{title}</h3>
          {aside}
        </div>
      )}
      <div className="space-y-4 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">{children}</div>
      {hint && <p className="mt-1.5 px-1 text-[12px] leading-snug text-[#8e8e93]">{hint}</p>}
    </section>
  );
}

export function Field({ title, hint, children, count }: { title: string; hint?: string; children: React.ReactNode; count?: { n: number; good: [number, number] } }) {
  return (
    <div className="space-y-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className={label}>{title}</span>
        {count && <span className={`text-[12px] tabular-nums ${count.n >= count.good[0] && count.n <= count.good[1] ? "text-[#34c759]" : "text-[#8e8e93]"}`}>{count.n} tegn</span>}
      </span>
      {children}
      {hint && <p className="text-[12px] leading-snug text-[#8e8e93]">{hint}</p>}
    </div>
  );
}

export function Toggle({ on, onChange, title, hint }: { on: boolean; onChange: (on: boolean) => void; title: string; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>
        <span className="block text-[15px] text-[#1d1d1f]">{title}</span>
        {hint && <span className="block text-[12px] leading-snug text-[#8e8e93]">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={() => onChange(!on)}
        className={`relative h-[31px] w-[51px] flex-none rounded-full transition-colors duration-200 ${on ? "bg-[#34c759]" : "bg-[#e9e9eb]"}`}
      >
        <span className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15),0_1px_1px_rgba(0,0,0,.16)] transition-all duration-200 ${on ? "left-[22px]" : "left-[2px]"}`} />
      </button>
    </div>
  );
}

export function Choice<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const crowded = options.length > 3 && options.reduce((n, [, t]) => n + t.length, 0) > 24;
  return (
    <div className={`${crowded ? "grid grid-cols-2 gap-[2px]" : "flex"} rounded-[9px] bg-[#e9e9eb] p-[2px]`}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`flex-1 whitespace-nowrap rounded-[7px] px-2.5 py-[5px] text-[13px] font-medium transition ${v === value ? "bg-white text-[#1d1d1f] shadow-[0_3px_8px_rgba(0,0,0,.12),0_3px_1px_rgba(0,0,0,.04)]" : "text-[#1d1d1f]/70 hover:text-[#1d1d1f]"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A list of short texts, one per line. */
export function Lines({ value, onChange, placeholder, rows = 3 }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; rows?: number }) {
  return <textarea className={`${input} min-h-0 leading-snug`} rows={Math.max(rows, value.length + 1)} value={value.join("\n")} placeholder={placeholder} onChange={(e) => onChange(e.target.value.split("\n"))} onKeyDown={(e) => { const v = markKey(e); if (v != null) onChange(v.split("\n")); }} />;
}

/** Text that grows with what's written. */
export function Area({ value, onChange, placeholder, rows = 3 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return <textarea className={`${input} leading-snug`} rows={Math.max(rows, Math.min(16, Math.ceil(value.length / 48) + 1))} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { const v = markKey(e); if (v != null) onChange(v); }} />;
}

/** Something folded away under a heading line. */
export function Fold({ title, children, open: start = false, aside }: { title: React.ReactNode; children: React.ReactNode; open?: boolean; aside?: React.ReactNode }) {
  const [open, setOpen] = useState(start);
  return (
    <div className="rounded-xl ring-1 ring-black/[.06]">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[14px]">
          <span className={`text-[10px] text-[#8e8e93] transition ${open ? "rotate-90" : ""}`} aria-hidden>
            ▶
          </span>
          <span className="min-w-0 flex-1 truncate">{title}</span>
        </button>
        {aside}
      </div>
      {open && <div className="space-y-3 border-t border-black/[.06] p-3">{children}</div>}
    </div>
  );
}

export const ICONS = {
  opstart: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  seo: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  gennemsyn: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  lancering: '<path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M9 15l-3-3c1.5-4.5 5.5-9 13-9 0 7.5-4.5 11.5-9 13z"/><circle cx="15" cy="9" r="1.5"/>',
  strategi: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  struktur: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 17.5h7M17.5 14v7"/>',
  design: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 22 9.7C22 5.9 17.5 3 12 3z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16.5" cy="10.5" r="1"/>',
  indhold: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  saerpraeg: '<path d="M12 2l2.9 6.2 6.6.6-5 4.5 1.5 6.7L12 16.6 6 20l1.5-6.7-5-4.5 6.6-.6z"/>',
  udgiv: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M5 20h14"/>',
  tilvalg: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><path d="M17 13v8M13 17h8"/>',
  henvendelser: '<path d="M3 7l9 6 9-6"/><rect x="3" y="5" width="18" height="14" rx="2"/>',
  resultater: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  overvaagning: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M8 12l2 2 4-4"/>',
  sprog: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  annoncer: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
  rapport: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  drejebog: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};

export function IconBtn({ d, title, onClick, disabled, danger }: { d: string; title: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} disabled={disabled} className={`rounded-md p-1 ${danger ? "text-[#ff3b30] hover:bg-[#ff3b30]/10" : "text-[#6e6e73] hover:bg-black/[.05] hover:text-[#1d1d1f]"} disabled:opacity-30`}>
      <Icon d={d} className="h-4 w-4" />
    </button>
  );
}
