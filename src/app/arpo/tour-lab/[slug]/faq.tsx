"use client";

import { useEffect, useState } from "react";
import { RichText } from "./rich-text";
import { useT } from "../tours/i18n-react";
import type { TourConfig } from "../tours/types";
import { TourLink } from "./links";

/*
 * "Spørgsmål og svar" (TourConfig.faq): the questions every new visitor has,
 * in one place over the tour - e.g. for a school: madpakke og frugt, DUS-tider,
 * hvad skal barnet have med, hvordan hører vi fra skolen. One question opens at
 * a time (a tap again closes it), grouped when the items say so. Opened from
 * its button in the menu and any link "#spoergsmaal"; × , a tap outside or Esc
 * closes it and the tour is where it was.
 */

type Faq = NonNullable<TourConfig["faq"]>;

/** The items in their groups, groups in the order they first appear (items without a group first, under no heading). */
export function faqGroups(faq: Faq): { group: string; items: { item: Faq["items"][number]; i: number }[] }[] {
  const out: { group: string; items: { item: Faq["items"][number]; i: number }[] }[] = [];
  faq.items.forEach((item, i) => {
    if (!item.q.trim()) return;
    const group = item.group?.trim() ?? "";
    let g = out.find((x) => x.group === group);
    if (!g) {
      g = { group, items: [] };
      if (group) out.push(g);
      else out.unshift(g);
    }
    g.items.push({ item, i });
  });
  return out;
}

export function FaqSheet({ faq, onClose, onOpen, onLink }: { faq: Faq; onClose: () => void; onOpen: (q: string) => void; onLink: (label: string, href: string) => void }) {
  const tr = useT();
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const title = faq.title?.trim() || tr("Spørgsmål og svar");
  return (
    <div className="fq" onClick={onClose}>
      <div className="fq-ark" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="fq-head">
          <div>
            <b>{title}</b>
            {faq.lead && <p>{faq.lead}</p>}
          </div>
          <button type="button" aria-label={tr("Luk")} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="fq-liste">
          {faqGroups(faq).map((g) => (
            <section key={g.group || "-"}>
              {g.group && <h3>{g.group}</h3>}
              {g.items.map(({ item, i }) => (
                <div key={i} className={`fq-q ${open === i ? "aaben" : ""}`}>
                  <button
                    type="button"
                    aria-expanded={open === i}
                    onClick={() => {
                      if (open !== i) onOpen(item.q);
                      setOpen(open === i ? null : i);
                    }}
                  >
                    <span>{item.q}</span>
                    <i aria-hidden>+</i>
                  </button>
                  {open === i && (
                    <div className="fq-a">
                      <p>
                        <RichText text={item.a} />
                      </p>
                      {item.link?.label && item.link.href && (
                        <TourLink className="fq-link" href={item.link.href} label={item.link.label} onClick={() => onLink(item.link!.label, item.link!.href)}>
                          {item.link.label} ›
                        </TourLink>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export const FAQ_CSS = `
.fq{position:absolute;inset:0;z-index:45;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.4);animation:hvFade .2s ease}
.fq-ark{width:min(560px,calc(100% - 32px));max-height:min(86%,760px);display:flex;flex-direction:column;border-radius:22px;background:#fff;color:#1d2a30;box-shadow:0 20px 60px rgba(0,0,0,.4);animation:hvUp .3s cubic-bezier(.2,.7,.2,1) both}
.fq-head{display:flex;align-items:flex-start;gap:12px;padding:18px 20px 10px}
.fq-head b{display:block;font-family:var(--font-heading);font-size:22px;line-height:1.15;color:var(--c-main)}
.fq-head p{margin:5px 0 0;font-size:14px;line-height:1.45;color:#56636a}
.fq-head button{margin-left:auto;flex:none;width:34px;height:34px;border:0;border-radius:50%;background:#f1f2f3;font-size:20px;cursor:pointer}
.fq-liste{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 14px 16px}
.fq-liste section+section{margin-top:10px}
.fq-liste h3{margin:10px 8px 4px;font-size:12px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--c-accent)}
.fq-q{border-bottom:1px solid #eef0f1}
.fq-q:last-child{border-bottom:0}
.fq-q>button{display:flex;align-items:center;gap:12px;width:100%;padding:13px 8px;border:0;background:none;font:inherit;font-weight:700;font-size:15.5px;line-height:1.35;color:#1d2a30;text-align:left;cursor:pointer;border-radius:12px}
.fq-q>button:hover{background:#f6f7f7}
.fq-q>button span{flex:1;min-width:0}
.fq-q>button i{flex:none;width:26px;height:26px;border-radius:50%;background:var(--c-soft);color:var(--c-main);font-style:normal;font-size:18px;line-height:26px;text-align:center;transition:transform .2s}
.fq-q.aaben>button i{transform:rotate(45deg)}
.fq-a{padding:0 8px 14px;animation:hvFade .2s ease}
.fq-a p{margin:0;font-size:15px;line-height:1.55;color:#3d4a50}
.fq-link{display:inline-block;margin-top:10px;font-weight:800;font-size:14.5px;color:var(--c-accent);text-decoration:none}
.fq-link:hover{text-decoration:underline}
@media (max-width:760px){
  .fq{align-items:flex-end}
  .fq-ark{width:100%;max-height:88%;border-radius:22px 22px 0 0;padding-bottom:env(safe-area-inset-bottom,0px)}
  .fq-head b{font-size:20px}
}
`;
