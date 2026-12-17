/*
 * Live preview: after an autosave, the editor's preview frame is brought up to
 * date in place instead of being reloaded - only the blocks whose HTML changed
 * are patched, so the page stays where it was scrolled to and the site's own
 * scripts keep running on everything else. Anything we can't patch safely
 * (the page's styles or scripts in <head>, or the header/footer around the
 * blocks) falls back to a reload that keeps the scroll position.
 *
 * The frame shows our own preview route (same origin, the team's session); the
 * new HTML is fetched from the same address and parsed with DOMParser, which
 * never runs scripts - nodes taken from it are inert.
 */

import { markdownOf } from "./text-leaves";

/** What the frame's page looked like when we last fetched it, per frame. */
const last = new WeakMap<HTMLIFrameElement, { url: string; html: string }>();

/** The page's address in the frame now (the user may have clicked to another page in it). */
function urlOf(frame: HTMLIFrameElement): string | null {
  try {
    const href = frame.contentWindow?.location.href;
    if (!href || href === "about:blank") return null;
    const u = new URL(href);
    return u.origin === location.origin ? u.pathname + u.search : null;
  } catch {
    return null;
  }
}

async function fetchHtml(url: string): Promise<string | null> {
  const res = await fetch(url, { cache: "no-store", credentials: "same-origin" }).catch(() => null);
  if (!res?.ok || !(res.headers.get("content-type") ?? "").startsWith("text/html")) return null;
  return res.text();
}

/** Remember what the page in the frame looks like now - called when the frame has loaded. */
export async function rememberFrame(frame: HTMLIFrameElement) {
  const url = urlOf(frame);
  if (!url) return;
  const html = await fetchHtml(url);
  if (html && urlOf(frame) === url) last.set(frame, { url, html });
}

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const blocks = (d: Document) => [...d.querySelectorAll<HTMLElement>("[data-b]")];
/** The parts of <head> that change how the page looks or runs. */
const headKey = (d: Document) =>
  [...d.head.querySelectorAll("style, link[rel=stylesheet], script")].map((e) => e.outerHTML).join("\n");
/** The page around the blocks (header, footer and so on), blocks left out. */
function frameKey(d: Document) {
  const body = d.body.cloneNode(true) as HTMLElement;
  body.querySelectorAll("[data-b]").forEach((b) => b.replaceChildren());
  return body.innerHTML;
}

/** Makes `live` look like `next`, keeping the nodes (and the listeners on them) that are the same kind.
 * The page's nodes belong to the frame's window, so kinds are told by nodeType and tagName, never instanceof. */
function morph(live: Node, next: Node, doc: Document) {
  const el = live.nodeType === Node.ELEMENT_NODE;
  if (live.nodeType !== next.nodeType || (el && (live as Element).tagName !== (next as Element).tagName)) {
    live.parentNode?.replaceChild(doc.importNode(next, true), live);
    return;
  }
  if (!el) {
    if (live.nodeValue !== next.nodeValue) live.nodeValue = next.nodeValue;
    return;
  }
  const a = live as Element;
  const b = next as Element;
  for (const x of [...a.attributes]) if (!b.hasAttribute(x.name)) a.removeAttribute(x.name);
  for (const x of [...b.attributes]) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  // A text field's shown value isn't its content once it has been shown.
  if (a.tagName === "TEXTAREA" && (a as HTMLTextAreaElement).value !== b.textContent) (a as HTMLTextAreaElement).value = b.textContent ?? "";
  const lc = [...a.childNodes];
  const nc = [...b.childNodes];
  for (let i = 0; i < nc.length; i++) {
    if (i < lc.length) morph(lc[i], nc[i], doc);
    else a.appendChild(doc.importNode(nc[i], true));
  }
  for (let i = nc.length; i < lc.length; i++) lc[i].parentNode?.removeChild(lc[i]);
}

/** Reloads the frame and puts it back where it was scrolled to. */
function reloadKeepingScroll(frame: HTMLIFrameElement) {
  const win = frame.contentWindow;
  if (!win) return;
  const y = win.scrollY;
  frame.addEventListener(
    "load",
    () => {
      try {
        frame.contentWindow?.scrollTo(0, y);
        // Pictures and films load after the page - put it back again once they have.
        setTimeout(() => frame.contentWindow?.scrollTo(0, y), 300);
      } catch {}
    },
    { once: true }
  );
  try {
    win.location.reload();
  } catch {}
}

/** A short mark on what just changed, and the block brought into view if it is off screen. */
function show(el: HTMLElement) {
  const target = (el.firstElementChild as HTMLElement | null) ?? el;
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  const r = target.getBoundingClientRect();
  if (r.bottom < 0 || r.top > win.innerHeight) target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.style.transition = "box-shadow .25s";
  target.style.boxShadow = "inset 0 0 0 3px rgba(0,113,227,.55)";
  setTimeout(() => (target.style.boxShadow = ""), 900);
}

/** Brings the frame up to date after a save. */
export async function updateFrame(frame: HTMLIFrameElement) {
  const url = urlOf(frame);
  const doc = frame.contentDocument;
  if (!url || !doc) return reloadKeepingScroll(frame);
  const html = await fetchHtml(url);
  if (!html || urlOf(frame) !== url) return;
  patch(frame, url, html, doc);
}

/**
 * Shows other HTML for the page in the frame without saving it - nextviewAI's suggestion, rendered by
 * api/sites/[id]/forslag. The next updateFrame (after a save, or when the suggestion is dropped) brings back the draft.
 */
export async function showInFrame(frame: HTMLIFrameElement, content: string, forslagBase: string) {
  const url = urlOf(frame);
  const doc = frame.contentDocument;
  if (!url || !doc) return;
  const rest = url.split("?")[0].replace(/^\/api\/sites\/[^/]+\/(kladde|v\/\d+)/, "");
  const res = await fetch(`${forslagBase}${rest}`, { method: "POST", cache: "no-store", credentials: "same-origin", headers: { "content-type": "application/json" }, body: content }).catch(() => null);
  if (!res?.ok || !(res.headers.get("content-type") ?? "").startsWith("text/html")) return;
  const html = await res.text();
  if (urlOf(frame) !== url) return;
  patch(frame, url, html, doc, true);
}

/** Brings a block into view with a short mark. */
export function focusBlock(frame: HTMLIFrameElement, index: number) {
  const el = frame.contentDocument?.querySelector<HTMLElement>(`[data-b="${index}"]`);
  if (el) show(el);
}

function patch(frame: HTMLIFrameElement, url: string, html: string, doc: Document, suggestion = false) {
  const before = last.get(frame);
  last.set(frame, { url, html });
  // A suggestion can't be reloaded (it isn't saved): when the page changed more than its blocks, the whole document is
  // made to look like it instead - nodes from DOMParser are inert, so no script in it runs.
  const whole = () => (suggestion ? morph(doc.body, parse(html).body, doc) : reloadKeepingScroll(frame));
  if (!before || before.url !== url) return whole();
  if (before.html === html) return;
  const was = parse(before.html);
  const now = parse(html);
  // Styles, scripts, the header or footer changed - those need the whole page.
  if (headKey(was) !== headKey(now) || frameKey(was) !== frameKey(now)) return whole();
  const old = blocks(was);
  const fresh = blocks(now);
  const live = blocks(doc);
  if (old.length !== fresh.length || live.length !== old.length) return whole();
  if (doc.title !== now.title) doc.title = now.title;
  let first: HTMLElement | null = null;
  for (let i = 0; i < fresh.length; i++) {
    if (old[i].outerHTML === fresh[i].outerHTML) continue;
    morph(live[i], fresh[i], doc);
    first ??= live[i];
  }
  if (first) show(first);
}

/*
 * "Klik og ret": pointing at a block in the preview marks it with a thin blue line and its name, a click picks it (the
 * editor opens it), and a double click on a text makes that text editable right where it is - Enter keeps it, Esc
 * undoes it. Everything is drawn with the elements' own style properties (the page's content policy allows those,
 * unlike a new style sheet). Only clicks inside blocks are taken; the menu and the footer still work as links.
 */
export type Picker = {
  on: () => boolean;
  label: (block: number) => string;
  pick: (block: number, url: string) => void;
  /** A double click on a text: true when it can be edited on the page (then `save` is called with the new text). */
  edit: (block: number, url: string, text: string) => { save: (text: string) => void } | null;
};

const BLUE = "#0071e3";
const parts = (b: HTMLElement) => [...b.children].filter((c): c is HTMLElement => c.nodeType === Node.ELEMENT_NODE) as HTMLElement[];
const blockOf = (t: EventTarget | null) => ((t as Element | null)?.closest?.("[data-b]") as HTMLElement | null) ?? null;

export function installPicker(frame: HTMLIFrameElement, p: Picker): () => void {
  const doc = frame.contentDocument;
  const url = urlOf(frame);
  if (!doc || !url) return () => {};
  let hover: HTMLElement | null = null;
  let picked: HTMLElement | null = null;
  let editing: HTMLElement | null = null;
  const tag = doc.createElement("div");
  Object.assign(tag.style, { position: "absolute", zIndex: "2147483646", pointerEvents: "none", background: BLUE, color: "#fff", font: "600 12px/1 system-ui,-apple-system,sans-serif", padding: "5px 8px", borderRadius: "0 0 8px 0", display: "none" });
  doc.body.appendChild(tag);

  const mark = (b: HTMLElement | null, how: "hover" | "picked" | "") => {
    if (!b) return;
    for (const c of parts(b)) {
      c.style.outline = how ? `${how === "picked" ? 3 : 2}px solid ${how === "picked" ? BLUE : "rgba(0,113,227,.55)"}` : "";
      c.style.outlineOffset = how ? "-3px" : "";
    }
  };
  const place = (b: HTMLElement) => {
    const first = parts(b)[0];
    if (!first) return;
    const r = first.getBoundingClientRect();
    tag.textContent = p.label(Number(b.dataset.b));
    tag.style.left = `${r.left + (doc.defaultView?.scrollX ?? 0)}px`;
    tag.style.top = `${r.top + (doc.defaultView?.scrollY ?? 0)}px`;
    tag.style.display = "block";
  };
  const move = (e: MouseEvent) => {
    if (!p.on() || editing) return;
    const b = blockOf(e.target);
    if (b === hover) return;
    if (hover && hover !== picked) mark(hover, "");
    hover = b;
    if (b) {
      if (b !== picked) mark(b, "hover");
      place(b);
    } else tag.style.display = "none";
  };
  const leave = () => {
    if (hover && hover !== picked) mark(hover, "");
    hover = null;
    tag.style.display = "none";
  };
  const click = (e: MouseEvent) => {
    if (!p.on()) return;
    const b = blockOf(e.target);
    if (!b) return;
    if (editing && editing.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
    if (picked && picked !== b) mark(picked, "");
    picked = b;
    mark(b, "picked");
    p.pick(Number(b.dataset.b), url);
  };
  const dbl = (e: MouseEvent) => {
    if (!p.on() || editing) return;
    const b = blockOf(e.target);
    if (!b) return;
    // The smallest element around the click whose text is one whole text in the block.
    for (let el = e.target as HTMLElement | null; el && el !== b; el = el.parentElement) {
      if (el.nodeType !== Node.ELEMENT_NODE || /^(IMG|VIDEO|SVG|IFRAME|INPUT|SELECT|TEXTAREA)$/i.test(el.tagName)) continue;
      const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      const hit = p.edit(Number(b.dataset.b), url, text);
      if (!hit) continue;
      e.preventDefault();
      e.stopPropagation();
      startEdit(el, hit.save);
      return;
    }
  };
  const startEdit = (el: HTMLElement, save: (t: string) => void) => {
    editing = el;
    tag.style.display = "none";
    const before = el.innerHTML;
    // Edited with its formatting: Ctrl/Cmd+B and +I work, and the text goes back as **fed** / *kursiv* (markdownOf).
    const was = markdownOf(el);
    el.contentEditable = "true";
    el.style.outline = `2px dashed ${BLUE}`;
    el.style.outlineOffset = "3px";
    el.style.cursor = "text";
    el.focus();
    const sel = doc.getSelection();
    const range = doc.createRange();
    range.selectNodeContents(el);
    sel?.removeAllRanges();
    sel?.addRange(range);
    const done = (keep: boolean) => {
      el.removeEventListener("keydown", key);
      el.removeEventListener("blur", blur);
      el.removeEventListener("paste", paste);
      el.removeAttribute("contenteditable");
      el.style.outline = "";
      el.style.outlineOffset = "";
      el.style.cursor = "";
      editing = null;
      const now = markdownOf(el);
      if (!keep || !now || now === was) {
        el.innerHTML = before;
        return;
      }
      save(now);
    };
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === "b" || k === "i")) {
        e.preventDefault();
        doc.execCommand(k === "b" ? "bold" : "italic");
        return;
      }
      // Only these two formats: underline and the like aren't in the content's format.
      if ((e.ctrlKey || e.metaKey) && k === "u") {
        e.preventDefault();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        done(false);
      } else if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        done(true);
      }
    };
    const blur = () => done(true);
    // Pasted text comes in as plain text (never another page's HTML).
    const paste = (e: ClipboardEvent) => {
      e.preventDefault();
      const t = (e.clipboardData?.getData("text/plain") ?? "").replace(/\s+/g, " ");
      if (t) doc.execCommand("insertText", false, t);
    };
    el.addEventListener("keydown", key);
    el.addEventListener("blur", blur);
    el.addEventListener("paste", paste);
  };

  doc.addEventListener("mousemove", move, true);
  doc.addEventListener("mouseleave", leave, true);
  doc.addEventListener("click", click, true);
  doc.addEventListener("dblclick", dbl, true);
  return () => {
    doc.removeEventListener("mousemove", move, true);
    doc.removeEventListener("mouseleave", leave, true);
    doc.removeEventListener("click", click, true);
    doc.removeEventListener("dblclick", dbl, true);
    mark(hover, "");
    mark(picked, "");
    tag.remove();
  };
}

/** The page the frame shows, as a slug of the content ("" = the front page) - null for a version or another address. */
export function slugOfFrame(frame: HTMLIFrameElement, siteId: string): string | null {
  const url = urlOf(frame);
  if (!url) return null;
  const m = new RegExp(`^/api/sites/${siteId}/kladde(?:/(.*))?$`).exec(url.split("?")[0].split("#")[0]);
  return m ? decodeURIComponent((m[1] ?? "").replace(/\/+$/, "")) : null;
}
