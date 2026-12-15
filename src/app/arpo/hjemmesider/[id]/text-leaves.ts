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

/** Edited as plain text on the page: the words that were *emphasised* before are again, when they are still there. */
export function keepStars(before: string, after: string): string {
  let out = after;
  for (const m of before.matchAll(/\*([^*]+)\*/g)) {
    const word = m[1];
    const at = out.indexOf(word);
    if (at >= 0 && out.slice(Math.max(0, at - 1), at) !== "*") out = `${out.slice(0, at)}*${word}*${out.slice(at + word.length)}`;
  }
  return out;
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
