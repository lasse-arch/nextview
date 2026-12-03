"use client";

import { useState } from "react";
import { useT } from "../tours/i18n-react";
import { CLOUDFLARE_TOUR_ORIGIN } from "@/lib/public-urls";

/*
 * "Del": a small button in the bottom right corner of every tour. On a phone it opens the phone's own sharing (SMS,
 * Messenger, mail …); elsewhere it copies the link and says so. The link: the page set for it in the editor (shareUrl
 * - e.g. the customer's page with the tour), else the page the tour sits on when the browser tells it, else the tour's
 * own address on tour.nextview360.dk. It moves out of the way of a menu or a bar on the right/bottom (SHARE_CSS).
 */

/** The address to share. */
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

export function ShareButton({ slug, title, url, onShare }: { slug: string; title: string; url?: string; onShare?: (how: string) => void }) {
  const tr = useT();
  const [copied, setCopied] = useState(false);
  async function share() {
    const link = shareLink(slug, url);
    const phone = window.matchMedia("(pointer: coarse)").matches;
    if (phone && navigator.share) {
      try {
        await navigator.share({ title, url: link });
        onShare?.("share");
      } catch {
        /* closed without sharing */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      onShare?.("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt(tr("Kopiér linket"), link);
    }
  }
  return (
    <button type="button" className={`hv-del ${copied ? "kopieret" : ""}`} onClick={share} aria-label={tr("Del touren")}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3v12M7 8l5-5 5 5" />
        <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
      </svg>
      <span>{copied ? tr("Link kopieret") : tr("Del")}</span>
    </button>
  );
}

export const SHARE_CSS = `
.hv-del{--del-b:16px;--del-op:0px;position:absolute;right:16px;bottom:calc(var(--del-b) + var(--del-op) + env(safe-area-inset-bottom,0px));z-index:7;display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:8px 13px 8px 11px;background:rgba(255,255,255,.92);color:#1d1d1f;font:inherit;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.22);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:right .3s ease,bottom .3s ease,opacity .2s}
.hv-del svg{width:16px;height:16px}
.hv-del.kopieret{background:var(--c-accent,#34c759);color:var(--c-on-accent,#fff)}
/* Out of the way: never under a menu, a card or another button in the bottom right - it steps up or aside. */
.hv-dock .hv-del{--del-b:calc(var(--dock-h,70px) + 26px)}
.hv-menu-flyd .hv-del{--del-b:84px}
.hv:has(.vt-tur-knap-bottom-right) .hv-del,.hv:has(.hv-dev) .hv-del{--del-op:52px}
.hv-welcome .hv-del,.hv-guiding .hv-del,.hv-routing .hv-del{opacity:0;pointer-events:none}
@media (min-width:761px){
  .hv-menu-aaben:not(.hv-logo-h):not(.hv-dock):not(.hv-menu-flyd) .hv-del{right:336px}
  .hv-glas.hv-menu-aaben:not(.hv-logo-h) .hv-del{right:332px}
  .hv-pc-h-d.hv-med-stedkort .hv-del{opacity:0;pointer-events:none}
  .hv-st-on-d .hv-del{--del-b:calc(var(--st-h,148px) + 12px)}
  .rt-d-bottom-right .hv-del{--del-op:56px}
}
@media (max-width:760px){
  .hv-del{padding:9px}
  .hv-del span{display:none}
  .hv-del.kopieret span{display:inline}
  .hv-menu-aaben .hv-del,.hv-med-kort .hv-del{opacity:0;pointer-events:none}
  .hv:has(.pk) .hv-del,.hv:has(.pk-mini) .hv-del{--del-b:150px}
  .hv-st-on-m .hv-del{--del-b:calc(var(--st-h,150px) + 8px)}
  .rt-m-bottom-right .hv-del{--del-op:56px}
  /* The overview box at the bottom: the button sits in its corner, and the filters keep clear of it. */
  .hv:has(.hv-del) .hv-filtre{padding-right:46px}
}
`;
