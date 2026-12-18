"use client";

import { useMemo, useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { altGaps, setAlt } from "@/lib/sites/alt-gaps";
import type { Edit } from "./stages";
import { blueBtn, input, smallBtn } from "./ui";

/*
 * "Billeder har en beskrivelse", fixed where the warning is: every picture without a description with a
 * thumbnail, where it sits and a field. The field starts with the words next to the picture on the page (a card's
 * or the block's title) - nothing is saved before someone presses Gem, and a description is only written where the
 * same picture still sits.
 */

const named = (slug: string) => (slug ? `/${slug}` : "Forsiden");

export function AltFix({ c, edit, page, show, none }: { c: SiteContent; edit: Edit; /** Only this page (null/undefined = all). */ page?: string | null; show?: (page: string, block: number) => void; /** Said when the content has no picture without a description. */ none?: string }) {
  const gaps = useMemo(() => altGaps(c, page), [c, page]);
  const [open, setOpen] = useState(false);
  const [texts, setTexts] = useState<Record<string, string>>({});
  if (!gaps.length) return none ? <p className="mt-1.5 text-[12px] leading-snug text-[#6e6e73]">{none}</p> : null;
  const id = (g: (typeof gaps)[number]) => `${g.page}|${g.path.join(".")}`;
  const valueOf = (g: (typeof gaps)[number]) => texts[id(g)] ?? g.guess;
  const save = (list: typeof gaps) =>
    edit((d) => {
      for (const g of list) {
        const t = valueOf(g).trim();
        if (t) setAlt(d, g, t);
      }
    });
  if (!open)
    return (
      <button type="button" className="mt-1.5 block text-[13px] font-medium text-[#0071e3]" onClick={() => setOpen(true)}>
        Skriv beskrivelserne her ({gaps.length})
      </button>
    );
  const ready = gaps.filter((g) => valueOf(g).trim());
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-[#f5f5f7] p-3">
      <p className="text-[12px] leading-snug text-[#6e6e73]">Skriv kort, hvad billedet viser. Feltet er udfyldt med ordene ved billedet på siden, så ret dem, hvis de ikke beskriver billedet.</p>
      {gaps.map((g) => (
        <div key={id(g)} className="flex items-start gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={g.src} alt="" className="h-12 w-16 flex-none rounded-md bg-white object-cover ring-1 ring-black/[.06]" loading="lazy" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-[12px] text-[#6e6e73]">
              <span className="truncate">{named(g.page)}</span>
              {show && (
                <button type="button" className="font-medium text-[#0071e3]" onClick={() => show(g.page, g.block)}>
                  Vis
                </button>
              )}
            </div>
            <div className="flex gap-1.5">
              <input
                className={`${input} min-w-0 flex-1 bg-white text-[13px]`}
                value={valueOf(g)}
                maxLength={200}
                placeholder="Fx Træningssalen med vægte ved vinduerne"
                onChange={(e) => setTexts((t) => ({ ...t, [id(g)]: e.target.value }))}
              />
              <button type="button" className={smallBtn} disabled={!valueOf(g).trim()} onClick={() => save([g])}>
                Gem
              </button>
            </div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" className={blueBtn} disabled={!ready.length} onClick={() => save(ready)}>
          Gem alle ({ready.length})
        </button>
        <button type="button" className={smallBtn} onClick={() => setOpen(false)}>
          Luk
        </button>
      </div>
    </div>
  );
}
