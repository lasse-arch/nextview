"use client";

import { useMemo, useState } from "react";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { blockLabel, type Finding } from "@/lib/sites/distinct";
import { fieldName, setAt, shownText, textLeaves, markKey } from "./text-leaves";
import { Group, input } from "./ui";

type Edit = (fn: (d: SiteContent) => void) => void;

/**
 * "Alle tekster": every text a visitor reads on a page (or on all pages), block by block, with search - edited right
 * here. A click on a text brings its block into view in the preview. "Kun med fund" keeps the blocks Særpræg points at.
 */
export function AllTexts({ c, edit, page, setPage, findings, focus }: { c: SiteContent; edit: Edit; page: string; setPage: (s: string) => void; findings: Finding[]; focus?: (slug: string, block: number) => void }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [flagged, setFlagged] = useState(false);
  const hit = useMemo(() => new Set(findings.filter((f) => f.page != null && f.block != null).map((f) => `${f.page}#${f.block}`)), [findings]);
  const pages = all ? c.pages.map((p, pi) => ({ p, pi })) : c.pages.flatMap((p, pi) => (p.slug === page || (!page && pi === 0) ? [{ p, pi }] : []));
  const needle = q.trim().toLowerCase();
  const groups = pages.flatMap(({ p, pi }) =>
    p.blocks.flatMap((b, bi) => {
      if (flagged && !hit.has(`${p.slug}#${bi}`)) return [];
      const leaves = textLeaves(b).filter((l) => !needle || l.text.toLowerCase().includes(needle));
      return leaves.length ? [{ p, pi, b, bi, leaves }] : [];
    })
  );
  const count = groups.reduce((n, g) => n + g.leaves.length, 0);
  return (
    <Group title="Alle tekster" hint="Hver tekst, besøgende læser, blok for blok. Ret direkte her - eller dobbeltklik på en tekst i forhåndsvisningen og skriv i den dér.">
      <div className="space-y-2">
        <input className={input} value={q} placeholder="Søg i teksterne" onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          {!all && (
            <select className="max-w-[220px] truncate rounded-lg bg-[#e9e9eb] px-2 py-1 text-[13px]" value={page || c.pages[0]?.slug} onChange={(e) => setPage(e.target.value)} aria-label="Side">
              {c.pages.map((x) => (
                <option key={x.slug} value={x.slug}>
                  {pageLabel(x)}
                </option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Alle sider
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> Kun med fund i Særpræg
          </label>
          <span className="ml-auto text-[12px] text-[#8e8e93]">{count} tekster</span>
        </div>
      </div>
      {groups.length === 0 && <p className="text-[13px] text-[#6e6e73]">Ingen tekster{needle ? ` med "${q.trim()}"` : ""}.</p>}
      <div className="space-y-3">
        {groups.map(({ p, pi, b, bi, leaves }) => (
          <div key={`${pi}-${bi}`} className="rounded-xl ring-1 ring-black/[.06]">
            <button type="button" className="flex w-full items-center gap-2 px-3 pt-2 text-left" onClick={() => focus?.(p.slug, bi)}>
              <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md bg-[#f2f2f7] text-[11px] font-semibold text-[#6e6e73]">{bi + 1}</span>
              <span className="min-w-0 truncate text-[13px] font-medium">
                {all ? `${pageLabel(p)}: ` : ""}
                {blockLabel(b)}
              </span>
              {hit.has(`${p.slug}#${bi}`) && <span className="ml-auto flex-none rounded-full bg-[#ff9500]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#8a5300]">Fund</span>}
            </button>
            <div className="space-y-1.5 p-3 pt-1.5">
              {leaves.map((l) => (
                <label key={l.path.join("/")} className="block" onFocus={() => focus?.(p.slug, bi)}>
                  <span className="text-[11px] font-medium text-[#8e8e93]">{fieldName(l.path)}</span>
                  <textarea
                    className={`${input} min-h-0 resize-y py-1.5 text-[13px] leading-snug`}
                    rows={Math.min(6, Math.max(1, Math.ceil(shownText(l.text).length / 48)))}
                    value={l.text}
                    onChange={(e) => {
                      const v = e.target.value;
                      edit((d) => setAt(d.pages[pi].blocks[bi], l.path, v));
                    }}
                    onKeyDown={(e) => {
                      const v = markKey(e);
                      if (v != null) edit((d) => setAt(d.pages[pi].blocks[bi], l.path, v));
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Group>
  );
}
