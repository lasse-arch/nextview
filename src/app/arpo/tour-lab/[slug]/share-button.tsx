"use client";

import { useEffect, useRef, useState } from "react";
import type React from "react";
import { useT } from "../tours/i18n-react";
import { CLOUDFLARE_TOUR_ORIGIN } from "@/lib/public-urls";

/*
 * "Del": a small button in the bottom right corner of every tour. On a phone it opens the phone's own sharing (SMS,
 * Messenger, mail …); elsewhere it copies the link and says so. The link: the page set for it in the editor (shareUrl
 * - e.g. the customer's page with the tour), else the page the tour sits on when the browser tells it, else the tour's
 * own address on tour.nextview360.dk. It moves out of the way of a menu or a bar on the right/bottom (SHARE_CSS).
 */

/** The address to share. */
/** Copies with a hidden, selected text field and the copy command - for where the clipboard is refused (an iframe). */
function copyOld(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

export function shareLink(slug: string, configured?: string): string {
  if (configured && /^https?:\/\//i.test(configured)) return configured;
  if (typeof window !== "undefined") {
    const framed = window.top !== window.self;
    // In a customer's page: the page itself - only when the browser gives the whole address, not just the site.
    if (framed && document.referrer) {
      try {
        const r = new URL(document.referrer);
        if (r.pathname.length > 1 && !/nextview360\.dk$/.test(r.hostname)) return r.toString();
      } catch {
        /* the tour's own address */
      }
    }
    // The published tour opened on its own: that address, without the tour's own settings in it.
    if (!framed && /^\/t\//.test(location.pathname)) return `${location.origin}${location.pathname}`;
  }
  return `${CLOUDFLARE_TOUR_ORIGIN}/${slug}`;
}

type Way = { key: string; label: string; href?: (link: string, title: string) => string; color: string; icon: React.ReactNode; phone?: boolean; desktop?: boolean };

const I = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

/** The ways to share - the phone gets SMS and Messenger, the computer Facebook and LinkedIn; everyone gets the rest. */
const WAYS: Way[] = [
  { key: "sms", label: "SMS", phone: true, color: "#34c759", icon: I("M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"), href: (l, t) => `sms:?&body=${encodeURIComponent(`${t}: ${l}`)}` },
  { key: "whatsapp", label: "WhatsApp", color: "#25d366", icon: I("M20 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.2A8.5 8.5 0 1 1 20 11.5ZM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8a4.5 4.5 0 0 1-2.3-2.3l.8-1-1-2Z"), href: (l, t) => `https://wa.me/?text=${encodeURIComponent(`${t}: ${l}`)}` },
  { key: "messenger", label: "Messenger", phone: true, color: "#0a7cff", icon: I("M12 3C7 3 3 6.7 3 11.3c0 2.6 1.3 4.9 3.3 6.4V21l3-1.7c.9.3 1.8.4 2.7.4 5 0 9-3.7 9-8.4S17 3 12 3Zm-4 11 3-3.5 2 2 3-3.5"), href: (l) => `fb-messenger://share/?link=${encodeURIComponent(l)}` },
  { key: "facebook", label: "Facebook", desktop: true, color: "#1877f2", icon: I("M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H7v3h2v8h3v-8h2.5l.5-3h-3V7a1 1 0 0 1 1-1h2Z"), href: (l) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(l)}` },
  { key: "linkedin", label: "LinkedIn", desktop: true, color: "#0a66c2", icon: I("M6 9v11M6 5v.01M10 20v-6.5a3.5 3.5 0 0 1 7 0V20M10 9v11"), href: (l) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(l)}` },
  { key: "mail", label: "E-mail", color: "#6e6e73", icon: I("M3 6h18v12H3zM3 7l9 6 9-6"), href: (l, t) => `mailto:?subject=${encodeURIComponent(t)}&body=${encodeURIComponent(l)}` },
];

export function ShareButton({ slug, title, url, onShare }: { slug: string; title: string; url?: string; onShare?: (how: string) => void }) {
  const tr = useT();
  const [open, setOpen] = useState<{ link: string; phone: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const [lift, setLift] = useState(0);
  // Never on top of or under something else: whatever the tour shows at the button's own spot (a room picker, a
  // bar, a card, another button - in any layout, open menu or not), the button steps up above it.
  useEffect(() => {
    const el = btn.current;
    const root = el?.closest(".hv") as HTMLElement | null;
    if (!el || !root) return;
    let current = 0;
    const check = () => {
      if (document.hidden) return;
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const box = root.getBoundingClientRect();
      const big = box.width * box.height * 0.3;
      // Where the button would stand without being lifted.
      const at = { left: r.left, right: r.right, top: r.top + current, bottom: r.bottom + current };
      const blocker = (top: number, bottom: number): number | null => {
        let highest: number | null = null;
        for (const fx of [0.12, 0.5, 0.88])
          for (const fy of [0.15, 0.5, 0.85]) {
            const x = at.left + (at.right - at.left) * fx;
            const y = top + (bottom - top) * fy;
            for (const o of document.elementsFromPoint(x, y)) {
              if (o === el || el.contains(o) || !root.contains(o) || o === root) continue;
              if (o instanceof HTMLIFrameElement || o instanceof HTMLCanvasElement || o instanceof HTMLVideoElement) continue;
              const b = o.getBoundingClientRect();
              if (b.width * b.height > big) continue; // a layer over the whole tour, not a thing in the corner
              const cs = getComputedStyle(o);
              if (cs.visibility === "hidden" || Number(cs.opacity) < 0.1) continue;
              // Not the share sheet, and not the points on the drone photo or map - they move with the view.
              if (o.closest(".hv-del-bag, .hv-hs")) continue;
              highest = highest == null ? b.top : Math.min(highest, b.top);
            }
          }
        return highest;
      };
      let top = at.top;
      let bottom = at.bottom;
      let next = 0;
      // Up past what's there (a few steps: something may sit just above it too), never out of the tour.
      for (let i = 0; i < 4; i++) {
        const hit = blocker(top, bottom);
        if (hit == null) break;
        next = at.bottom - hit + 10;
        bottom = at.bottom - next;
        top = bottom - (at.bottom - at.top);
        if (top < box.top + 60) {
          next = 0;
          break;
        }
      }
      if (Math.abs(next - current) > 2) {
        current = next;
        setLift(next);
      }
    };
    const t = window.setInterval(check, 700);
    const first = window.setTimeout(check, 300);
    window.addEventListener("resize", check);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(first);
      window.removeEventListener("resize", check);
    };
  }, []);
  async function show() {
    if (open) return setOpen(null);
    setCopied(false);
    setManual(false);
    const link = shareLink(slug, url);
    const phone = window.matchMedia("(pointer: coarse)").matches;
    // iPhone and Android: the phone's own sharing at once (AirDrop, Beskeder, WhatsApp, Kopiér …). Our own sheet only
    // where the phone can't (an old browser, or sharing blocked in the customer's page).
    if (phone && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url: link });
        onShare?.("share");
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return; // closed without sharing
      }
    }
    setOpen({ link, phone });
    onShare?.("open");
  }
  async function copy(link: string) {
    // In the customer's page the tour is an iframe, and the browser may refuse it the clipboard: then the old way
    // (a selected text field and the copy command), which works on a click. Never a browser prompt box.
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      ok = copyOld(link);
    }
    if (!ok) {
      // Still not allowed: the link is selected in the box, ready to copy by hand.
      const el = linkRef.current;
      if (el) {
        el.focus();
        el.select();
      }
      setManual(true);
      return;
    }
    onShare?.("copy");
    setCopied(true);
    setTimeout(() => setOpen(null), 1400);
  }
  async function more(link: string) {
    try {
      await navigator.share({ title, url: link });
      onShare?.("share");
      setOpen(null);
    } catch {
      /* closed without sharing */
    }
  }
  const ways = open ? WAYS.filter((w) => (open.phone ? !w.desktop : !w.phone)) : [];
  return (
    <>
      <button ref={btn} type="button" className="hv-del" style={lift ? ({ "--del-auto": `${Math.round(lift)}px` } as React.CSSProperties) : undefined} onClick={() => void show()} aria-label={tr("Del touren")} aria-expanded={Boolean(open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v12M7 8l5-5 5 5" />
          <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
        <span>{tr("Del")}</span>
      </button>
      {open && (
        <div className="hv-del-bag" onClick={() => setOpen(null)}>
          <div className="hv-del-ark" role="dialog" aria-label={tr("Del touren")} onClick={(e) => e.stopPropagation()}>
            <div className="hv-del-top">
              <b>{tr("Del touren")}</b>
              <button type="button" className="hv-del-luk" onClick={() => setOpen(null)} aria-label={tr("Luk")}>
                ✕
              </button>
            </div>
            <div className="hv-del-veje">
              {ways.map((w) => (
                <a
                  key={w.key}
                  className="hv-del-vej"
                  href={w.href!(open.link, title)}
                  target={w.href!(open.link, title).startsWith("http") ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  onClick={() => {
                    onShare?.(w.key);
                    setTimeout(() => setOpen(null), 300);
                  }}
                >
                  <span style={{ background: w.color }}>{w.icon}</span>
                  {w.key === "mail" ? tr("E-mail") : w.label}
                </a>
              ))}
              {open.phone && typeof navigator !== "undefined" && "share" in navigator && (
                <button type="button" className="hv-del-vej" onClick={() => more(open.link)}>
                  <span style={{ background: "#8e8e93" }}>{I("M6 12h.01M12 12h.01M18 12h.01")}</span>
                  {tr("Mere")}
                </button>
              )}
            </div>
            <div className="hv-del-link">
              <input ref={linkRef} readOnly value={manual ? open.link : open.link.replace(/^https?:\/\//, "")} onFocus={(e) => e.currentTarget.select()} aria-label={tr("Link til touren")} />
              <button type="button" className={copied ? "kopieret" : ""} onClick={() => copy(open.link)}>
                {copied ? `✓ ${tr("Link kopieret")}` : manual ? tr("Markeret, kopiér selv") : tr("Kopiér link")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export const SHARE_CSS = `
.hv-del{--del-b:16px;--del-op:0px;position:absolute;right:16px;bottom:calc(var(--del-b) + var(--del-op) + var(--del-auto,0px) + env(safe-area-inset-bottom,0px));z-index:7;display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:8px 13px 8px 11px;background:rgba(255,255,255,.92);color:#1d1d1f;font:inherit;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.22);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:right .3s ease,bottom .3s ease,opacity .2s}
.hv-del svg{width:16px;height:16px}
.hv-del-bag{position:absolute;inset:0;z-index:60;background:rgba(0,0,0,.25);animation:hvFade .2s ease}
.hv-del-ark{position:absolute;right:16px;bottom:calc(var(--del-ark-b,64px) + env(safe-area-inset-bottom,0px));width:340px;max-width:calc(100% - 32px);padding:16px;border-radius:20px;background:#fff;color:#1d1d1f;box-shadow:0 20px 60px rgba(0,0,0,.35);animation:hvDelInd .25s cubic-bezier(.2,.8,.2,1)}
@keyframes hvDelInd{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
.hv-del-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.hv-del-top b{font-size:16px;font-weight:800}
.hv-del-luk{width:30px;height:30px;border:0;border-radius:50%;background:#f0f0f2;color:#1d1d1f;font-size:13px;cursor:pointer}
.hv-del-veje{display:grid;grid-template-columns:repeat(5,1fr);gap:8px 4px;margin-bottom:14px}
.hv-del-vej{display:flex;flex-direction:column;align-items:center;gap:6px;border:0;background:none;padding:0;color:#3a3a3c;font:inherit;font-size:11.5px;font-weight:700;text-decoration:none;cursor:pointer;text-align:center}
.hv-del-vej span{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;color:#fff;transition:transform .15s}
.hv-del-vej:hover span{transform:scale(1.06)}
.hv-del-vej svg{width:22px;height:22px}
.hv-del-link{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 12px;border-radius:12px;background:#f2f2f4}
.hv-del-link input{flex:1;min-width:0;border:0;background:none;padding:0;outline:none;text-overflow:ellipsis;font:inherit;font-size:12.5px;color:#6e6e73}
.hv-del-link button{flex:none;border:0;border-radius:9px;padding:8px 12px;background:var(--c-main,#1d1d1f);color:#fff;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.hv-del-link button.kopieret{background:#34c759}
/* Out of the way: never under a menu, a card or another button in the bottom right - it steps up or aside. */
.hv-dock .hv-del{--del-b:calc(var(--dock-h,70px) + 26px)}
.hv-menu-flyd .hv-del{--del-b:84px}
.hv:has(.vt-tur-knap-bottom-right) .hv-del,.hv:has(.hv-dev) .hv-del{--del-op:52px}
.hv-welcome .hv-del,.hv-guiding .hv-del,.hv-routing .hv-del{opacity:0;pointer-events:none}
@media (min-width:761px){
  .hv-menu-aaben:not(.hv-logo-h):not(.hv-dock):not(.hv-menu-flyd) .hv-del{right:336px}
  .hv-glas.hv-menu-aaben:not(.hv-logo-h) .hv-del{right:332px}
  .hv-pc-h-d.hv-med-stedkort .hv-del{opacity:0;pointer-events:none}
  .rt-d-bottom-right .hv-del{--del-op:56px}
}
@media (max-width:760px){
  .hv-del{padding:9px}
  .hv-del>span{display:none}
  .hv-del-ark{left:0;right:0;bottom:0;width:auto;max-width:none;border-radius:22px 22px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));animation-name:hvDelOp}
  @keyframes hvDelOp{from{transform:translateY(100%)}to{transform:none}}
  .hv-menu-aaben .hv-del,.hv-med-kort .hv-del{opacity:0;pointer-events:none}
  .hv:has(.pk) .hv-del,.hv:has(.pk-mini) .hv-del{--del-b:150px}
  .hv-st-on-m .hv-del{--del-b:calc(var(--st-h,150px) + 8px)}
  .rt-m-bottom-right .hv-del{--del-op:56px}
  /* The overview box at the bottom: the button sits in its corner, and the filters keep clear of it. */
  .hv:has(.hv-del) .hv-filtre{padding-right:46px}
}
`;
