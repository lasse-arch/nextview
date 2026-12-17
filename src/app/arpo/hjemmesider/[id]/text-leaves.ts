/*
 * The texts a visitor reads in a block (the same fields nextviewAI writes - site-ai.ts' NOT_TEXT), where each sits in
 * the content, and how a text looks on the page. Used by "Klik og ret" (pick a text in the preview and edit it there)
 * and "Alle tekster". Client-safe: no server code here.
 */

/** Fields that are not text a visitor reads. */
const NOT_TEXT = new Set(["employment", "posted", "deadline", "call", "type", "variant", "tone", "icon", "href", "src", "anchor", "date", "phone", "email", "topic", "id", "fields", "featured", "background", "url", "rating", "source", "contact", "address", "template", "video", "videoHd", "poster", "align", "layout", "theme", "skin"]);
const BAD = new Set(["__proto__", "constructor", "prototype"]);

export type Leaf = { path: (string | number)[]; text: string };

export function textLeaves(v: unknown, path: (string | number)[] = [], out: Leaf[] = []): Leaf[] {
  if (typeof v === "string") {
    if (v.trim() && !/^(https?:|\/|#|mailto:|tel:)/.test(v.trim())) out.push({ path, text: v });
  } else if (Array.isArray(v)) v.forEach((x, i) => textLeaves(x, [...path, i], out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!NOT_TEXT.has(k) && !BAD.has(k)) textLeaves(x, [...path, k], out);
  return out;
}

/** How a text reads on the page: no *emphasis* stars, single spaces. */
export const shownText = (t: string) => t.replace(/\*/g, "").replace(/\s+/g, " ").trim();

export function setAt(root: unknown, path: (string | number)[], value: string) {
  let node = root as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) {
    if (BAD.has(String(k))) return;
    node = node?.[k] as Record<string | number, unknown>;
    if (!node || typeof node !== "object") return;
  }
  const last = path[path.length - 1];
  if (last == null || BAD.has(String(last))) return;
  node[last] = value;
}

/** The names of the fields, as the team calls them. */
const FIELD: Record<string, string> = { title: "Overskrift", subtitle: "Underoverskrift", text: "Tekst", body: "Tekst", lead: "Indledning", label: "Knap", cta: "Knap", kicker: "Lille overskrift", eyebrow: "Lille overskrift", alt: "Billedtekst", caption: "Billedtekst", q: "Spørgsmål", question: "Spørgsmål", a: "Svar", answer: "Svar", name: "Navn", items: "Punkt", button: "Knap", heading: "Overskrift", description: "Beskrivelse" };
export function fieldName(path: (string | number)[]): string {
  const keys = path.filter((k): k is string => typeof k === "string");
  const last = keys[keys.length - 1] ?? "";
  const n = path.filter((k): k is number => typeof k === "number");
  const name = FIELD[last] ?? last;
  return n.length ? `${name} ${n.map((i) => i + 1).join(".")}` : name;
}

/**
 * Ctrl/Cmd+B and Ctrl/Cmd+I in a text field: the marked words get **fed** / *kursiv* (the content's own format,
 * site-engine/src/richtext.ts), or lose it if they already have it. Returns the new value, or null when the key isn't one of them.
 */
export function markKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; currentTarget: HTMLInputElement | HTMLTextAreaElement; preventDefault(): void }): string | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  const mark = k === "b" ? "**" : k === "i" ? "*" : null;
  if (!mark) return null;
  e.preventDefault();
  const el = e.currentTarget;
  const v = el.value;
  let a = el.selectionStart ?? 0;
  let b = el.selectionEnd ?? a;
  // Leave spaces outside the marks ("**ord** ", not "**ord **").
  while (a < b && /\s/.test(v[a])) a++;
  while (b > a && /\s/.test(v[b - 1])) b--;
  const n = mark.length;
  // Toggle off: the marks sit just outside the selection, or the selection includes them. "*" never takes one star of a "**".
  const isMark = (s: number) => v.slice(s, s + n) === mark && (n === 2 || (v[s - 1] !== "*" && v[s + 1] !== "*") || v.slice(s - 1, s + 2) === "***");
  let next: string;
  let s0: number;
  let s1: number;
  if (a >= n && isMark(a - n) && isMark(b)) {
    next = v.slice(0, a - n) + v.slice(a, b) + v.slice(b + n);
    s0 = a - n;
    s1 = b - n;
  } else if (b - a >= 2 * n && isMark(a) && isMark(b - n)) {
    next = v.slice(0, a) + v.slice(a + n, b - n) + v.slice(b);
    s0 = a;
    s1 = b - 2 * n;
  } else {
    next = v.slice(0, a) + mark + v.slice(a, b) + mark + v.slice(b);
    s0 = a + n;
    s1 = b + n;
  }
  requestAnimationFrame(() => {
    try {
      el.setSelectionRange(s0, s1);
    } catch {}
  });
  return next;
}

/** A text on the page back to the content's format: <strong>/<b> = **fed**, <em>/<i> = *kursiv*, links kept as [tekst](link). */
export function markdownOf(root: Node): string {
  const walk = (n: Node, top = false): string => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replace(/\*/g, "");
    if (n.nodeType !== Node.ELEMENT_NODE) return "";
    const el = n as HTMLElement;
    const tag = el.tagName;
    if (tag === "BR") return "\n";
    if (/^(SCRIPT|STYLE|SVG|IMG|VIDEO|IFRAME)$/.test(tag)) return "";
    const inner = [...el.childNodes].map((c) => walk(c)).join("");
    const wrap = (m: string) => {
      const t = inner.trim();
      if (!t) return inner;
      const lead = inner.match(/^\s*/)?.[0] ?? "";
      const tail = inner.match(/\s*$/)?.[0] ?? "";
      return `${lead}${m}${t}${m}${tail}`;
    };
    const weight = Number(el.style?.fontWeight) || (el.style?.fontWeight === "bold" ? 700 : 0);
    if (tag === "STRONG" || tag === "B" || weight >= 600) return wrap("**");
    if (tag === "EM" || tag === "I" || el.style?.fontStyle === "italic") return wrap("*");
    // Paragraphs and lists keep their shape (blank line between paragraphs, "- " lines).
    // The edited element itself is the text: no paragraph or list mark around it.
    if (top && /^(P|LI|UL|OL)$/.test(tag)) return inner;
    if (tag === "P") return `\n\n${inner.trim()}\n\n`;
    if (tag === "LI") return `\n- ${inner.trim()}`;
    if (tag === "UL" || tag === "OL") return `\n\n${inner.trim()}\n\n`;
    if (tag === "A") {
      const href = el.getAttribute("href");
      return href && inner.trim() ? `[${inner.trim()}](${href})` : inner;
    }
    return inner;
  };
  return walk(root, true)
    .replace(/\*\*\s*\*\*/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
