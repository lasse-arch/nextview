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
  const before = last.get(frame);
  last.set(frame, { url, html });
  if (!before || before.url !== url) return reloadKeepingScroll(frame);
  if (before.html === html) return;
  const was = parse(before.html);
  const now = parse(html);
  // Styles, scripts, the header or footer changed - those need the whole page.
  if (headKey(was) !== headKey(now) || frameKey(was) !== frameKey(now)) return reloadKeepingScroll(frame);
  const old = blocks(was);
  const fresh = blocks(now);
  const live = blocks(doc);
  if (old.length !== fresh.length || live.length !== old.length) return reloadKeepingScroll(frame);
  if (doc.title !== now.title) doc.title = now.title;
  let first: HTMLElement | null = null;
  for (let i = 0; i < fresh.length; i++) {
    if (old[i].outerHTML === fresh[i].outerHTML) continue;
    morph(live[i], fresh[i], doc);
    first ??= live[i];
  }
  if (first) show(first);
}
