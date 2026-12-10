"use client";

import { useEffect } from "react";

/**
 * The 0-100 counter on everything in Arpo that takes time. Any button that is working - disabled (or aria-busy) with a
 * label ending in "…" or "..." ("Bygger siden...", "Måler …", "Oversætter …") - fills up and counts to 100 %, with the
 * time left under it. New buttons get it without doing anything.
 *
 * How long a job takes is learned from the earlier runs of the same button on the same kind of page (kept in this
 * browser only - nothing is sent anywhere). It counts evenly to 95 % over the usual time and waits there for the answer,
 * then shows 100 %. The first time it doesn't know the time, so it only counts. Slower than usual: it says so, and that
 * it is still working.
 *
 * Drawn as a layer inside the button (absolute, no pointer events, marked data-busy-layer and left out of the label), so
 * it scrolls with the button - a fixed layer moved after each scroll lagged behind and jumped. If React rewrites the
 * button's text, the layer is put back.
 */

const KEY = "arpo-tider-v1";
const WAIT_MS = 600; // a quick save never shows the counter
const BUSY = /(…|\.\.\.)\s*$/;

type Run = { start: number; key: string; label: string; box?: HTMLDivElement; fill?: HTMLDivElement; pct?: HTMLSpanElement; note?: HTMLDivElement; position?: string };

function readTimes(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, number>;
  } catch {
    return {};
  }
}
function saveTime(key: string, ms: number) {
  try {
    const all = readTimes();
    all[key] = all[key] ? Math.round(all[key] * 0.6 + ms * 0.4) : Math.round(ms);
    const keys = Object.keys(all);
    if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete all[k];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* not kept: next time it only counts */
  }
}

/** The kind of page: ids and numbers in the path left out, so every site's "Byg landingssiden" shares one time. */
const pageKind = () =>
  location.pathname
    .split("/")
    .map((s) => (/\d/.test(s) && s.length > 6 ? ":id" : s))
    .join("/");

/** The button's own words, without the counter's layer. */
const labelOf = (b: Element) =>
  [...b.childNodes]
    .filter((n) => !(n instanceof HTMLElement && n.dataset.busyLayer !== undefined))
    .map((n) => n.textContent ?? "")
    .join("")
    .replace(/\s+/g, " ")
    .trim();
const isBusy = (b: HTMLButtonElement) => (b.disabled || b.getAttribute("aria-busy") === "true") && BUSY.test(labelOf(b));

const fmt = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s >= 60 ? `ca. ${Math.floor(s / 60)} min.${s % 60 ? ` ${s % 60} sek.` : ""} tilbage` : `ca. ${s} sek. tilbage`;
};

function dark(color: string) {
  const m = color.match(/\d+(\.\d+)?/g);
  if (!m || m.length < 3) return false;
  const a = m.length > 3 ? Number(m[3]) : 1;
  if (a < 0.5) return false;
  const [r, g, b] = m.map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 150;
}

export function BusyProgress() {
  useEffect(() => {
    const runs = new Map<HTMLButtonElement, Run>();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (b: HTMLButtonElement, r: Run, now: number) => {
      const t = now - r.start;
      if (t < WAIT_MS) return;
      const rect = b.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (!r.box) {
        const cs = getComputedStyle(b);
        const box = document.createElement("div");
        const onDark = dark(cs.backgroundColor);
        Object.assign(box.style, {
          position: "absolute",
          inset: "0",
          zIndex: "1",
          pointerEvents: "none",
          overflow: "hidden",
          borderRadius: cs.borderRadius,
          background: onDark ? cs.backgroundColor : cs.backgroundColor === "rgba(0, 0, 0, 0)" ? "#fff" : cs.backgroundColor,
          color: cs.color,
          font: cs.font,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          padding: `0 ${cs.paddingRight}`,
          boxSizing: "border-box",
          whiteSpace: "nowrap",
        } satisfies Partial<CSSStyleDeclaration>);
        const fill = document.createElement("div");
        // On a dark button the part still to go is lighter; on a light one the part done is tinted blue.
        Object.assign(fill.style, {
          position: "absolute",
          inset: "0",
          background: onDark ? "rgba(255,255,255,.42)" : "rgba(0,113,227,.16)",
          transformOrigin: onDark ? "right" : "left",
          transition: reduce ? "none" : "transform .25s linear",
        } satisfies Partial<CSSStyleDeclaration>);
        const label = document.createElement("span");
        label.textContent = r.label;
        Object.assign(label.style, { position: "relative", overflow: "hidden", textOverflow: "ellipsis", minWidth: "0" });
        const pct = document.createElement("span");
        Object.assign(pct.style, { position: "relative", fontVariantNumeric: "tabular-nums", fontWeight: "700", flexShrink: "0" });
        box.append(fill, label, pct);
        const note = document.createElement("div");
        Object.assign(note.style, {
          position: "absolute",
          right: "0",
          zIndex: "2",
          textAlign: "left",
          pointerEvents: "none",
          font: "500 12px/1.3 -apple-system, BlinkMacSystemFont, Inter, system-ui, sans-serif",
          color: "#6e6e73",
          background: "rgba(255,255,255,.96)",
          boxShadow: "0 2px 10px rgba(0,0,0,.08)",
          borderRadius: "8px",
          padding: "4px 8px",
          whiteSpace: "nowrap",
          fontVariantNumeric: "tabular-nums",
        } satisfies Partial<CSSStyleDeclaration>);
        box.dataset.busyLayer = "";
        note.dataset.busyLayer = "";
        // The layers sit in the button: it must be their frame.
        if (getComputedStyle(b).position === "static") {
          r.position = b.style.position;
          b.style.position = "relative";
        }
        Object.assign(r, { box, fill, pct, note });
        // A narrow button: the percent alone rather than a cut-off word.
        requestAnimationFrame(() => {
          if (label.scrollWidth > label.clientWidth + 1) label.style.display = "none";
        });
        box.setAttribute("role", "progressbar");
        box.setAttribute("aria-label", r.label);
      }
      const usual = readTimes()[r.key];
      // Known time: evenly to 95 % over it. Unknown (the first run): closer and closer to 95 %.
      const p = usual ? Math.min(95, (t / usual) * 95) : 95 * (1 - Math.exp(-t / 12000));
      const shown = Math.floor(p);
      const box = r.box!;
      // React may have rewritten the button's text (and with it removed the layers): put them back.
      if (box.parentNode !== b) b.append(box);
      if (r.note!.parentNode !== b) b.append(r.note!);
      const onDark = r.fill!.style.transformOrigin === "right";
      r.fill!.style.transform = `scaleX(${onDark ? 1 - shown / 100 : shown / 100})`;
      r.pct!.textContent = `${shown} %`;
      box.setAttribute("aria-valuenow", String(shown));
      const slow = usual && t > usual * 1.4;
      const text = slow ? "Tager længere tid end normalt, men arbejder stadig" : usual ? fmt(usual - t) : "";
      const note = r.note!;
      note.textContent = text;
      if (!text) {
        note.style.display = "none";
        return;
      }
      note.style.display = "block";
      // Under the button, or over it near the bottom of the screen.
      const below = rect.bottom + 34 < innerHeight;
      note.style.top = below ? "calc(100% + 6px)" : "auto";
      note.style.bottom = below ? "auto" : "calc(100% + 6px)";
    };

    const finish = (b: HTMLButtonElement, r: Run) => {
      runs.delete(b);
      const took = performance.now() - r.start;
      // A run that ended on the page (the button is still here) is a real time; one left by navigating away is not.
      if (b.isConnected && took > 1500 && took < 15 * 60_000) saveTime(r.key, took);
      if (!r.box) return;
      r.pct!.textContent = "100 %";
      r.fill!.style.transform = `scaleX(${r.fill!.style.transformOrigin === "right" ? 0 : 1})`;
      r.note!.remove();
      setTimeout(() => {
        r.box!.remove();
        if (r.position !== undefined) b.style.position = r.position;
      }, 450);
    };

    let frame = 0;
    const tick = () => {
      frame = 0;
      const now = performance.now();
      for (const b of document.querySelectorAll<HTMLButtonElement>("button")) {
        if (!isBusy(b) || runs.has(b)) continue;
        const label = labelOf(b);
        runs.set(b, { start: now, key: `${pageKind()}|${label.replace(BUSY, "").trim()}`, label });
      }
      for (const [b, r] of runs) {
        if (!b.isConnected || !isBusy(b)) finish(b, r);
        else draw(b, r, now);
      }
      if (runs.size) frame = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    // Buttons change their label or disabled state when work starts: watch for that, and redraw while any run lasts.
    const watch = new MutationObserver(kick);
    watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["disabled", "aria-busy"] });
    kick();
    return () => {
      watch.disconnect();
      if (frame) cancelAnimationFrame(frame);
      for (const [b, r] of runs) {
        r.box?.remove();
        r.note?.remove();
        if (r.position !== undefined) b.style.position = r.position;
      }
    };
  }, []);
  return null;
}
