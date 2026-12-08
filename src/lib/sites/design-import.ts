import { TEMPLATES } from "@/lib/sites/block-templates";
import type { SiteBlock } from "@/lib/sites/content";

/*
 * "Importer design fra Claude": a page designed in Claude (an HTML file, or
 * the React/JSX code of an artifact) read as what the engine can use - its
 * colours, fonts and corners, and its sections as an outline of text. The
 * design is untrusted text from outside: it is never rendered or run, only
 * read here and handed to nextviewAI as data. What comes back is cleaned
 * (cleanBlock): only the engine's own blocks and fields, no pictures from
 * outside (stock photos and placeholders) and only links that stay on the
 * site, a phone number or an e-mail.
 */

export const MAX_DESIGN = 900_000;

export type DesignDigest = {
  kind: "html" | "code";
  /** Colours by how often they are used, most first (#rrggbb). */
  colors: string[];
  /** CSS custom properties that look like design tokens (--color-x: #...). */
  vars: [string, string][];
  fonts: string[];
  radii: string[];
  /** The page as text: sections, headings, paragraphs, buttons - or the code itself, trimmed. */
  outline: string;
};

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** #rgb, #rrggbb, rgb()/rgba() as #rrggbb (null for anything else). */
export function colorOf(v: string): string | null {
  const s = v.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return `#${m[1].split("").map((c) => c + c).join("")}`;
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return `#${m[1]}`;
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (m) return `#${hex2(+m[1])}${hex2(+m[2])}${hex2(+m[3])}`;
  return null;
}

const strip = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

/** The page's text as an outline: one line per heading, paragraph, list item, button and image description, sections marked. */
function outlineOf(html: string): string {
  const body = html
    .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const out: string[] = [];
  const re = /<(section|header|footer|nav|main|article|h[1-4]|p|li|button|a|img|blockquote|figcaption|label|td|th)\b([^>]*)>([\s\S]*?)(?=<\/?(?:section|header|footer|nav|main|article|h[1-4]|p|li|button|a|img|blockquote|figcaption|label|td|th)\b|$)/gi;
  for (const m of body.matchAll(re)) {
    const tag = m[1].toLowerCase();
    if (["section", "header", "footer", "nav", "main", "article"].includes(tag)) {
      const cls = /class\s*=\s*["']([^"']{0,80})/i.exec(m[2])?.[1] ?? "";
      out.push(`\n[${tag}${cls ? ` ${cls}` : ""}]`);
    }
    if (tag === "img") {
      const alt = /alt\s*=\s*["']([^"']{0,160})/i.exec(m[2])?.[1];
      if (alt) out.push(`(billede: ${alt})`);
      continue;
    }
    const text = strip(m[3]).slice(0, 600);
    if (!text) continue;
    if (/^h[1-4]$/.test(tag)) out.push(`${"#".repeat(Number(tag[1]))} ${text}`);
    else if (tag === "li") out.push(`- ${text}`);
    else if (tag === "a" || tag === "button") out.push(`[knap/link: ${text}]`);
    else out.push(text);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").slice(0, 30_000);
}

/** What a design is made of, from its HTML or code. */
export function digestDesign(source: string): DesignDigest {
  const src = source.slice(0, MAX_DESIGN);
  const kind = /<html\b|<body\b|<!doctype/i.test(src) || (/<(div|section|h1)\b/i.test(src) && !/\b(import|export)\s|className=|useState\(/.test(src)) ? "html" : "code";
  const count = new Map<string, number>();
  for (const m of src.matchAll(/#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]{5,40}\)/g)) {
    const c = colorOf(m[0]);
    if (c) count.set(c, (count.get(c) ?? 0) + 1);
  }
  const vars: [string, string][] = [];
  for (const m of src.matchAll(/(--[a-z0-9-]{2,40})\s*:\s*([^;}\n]{1,60})/gi)) if (vars.length < 40 && (colorOf(m[2]) || /font|radius|space|size/i.test(m[1]))) vars.push([m[1], m[2].trim()]);
  const fonts = new Set<string>();
  for (const m of src.matchAll(/font-family\s*:\s*([^;}\n]{1,120})|fontFamily\s*:\s*["'`]([^"'`]{1,120})/gi)) for (const f of (m[1] ?? m[2]).split(",")) fonts.add(f.trim().replace(/^["'`]+|["'`]+$/g, ""));
  for (const m of src.matchAll(/[?&]family=([^"'&\s]+)/gi)) for (const f of decodeURIComponent(m[1]).split("|")) fonts.add(f.split(":")[0].replace(/\+/g, " "));
  const radii = [...new Set([...src.matchAll(/border-radius\s*:\s*([^;}\n]{1,30})|borderRadius\s*:\s*["'`]?([^,}"'`\n]{1,20})|rounded(?:-([a-z0-9]+))?\b/gi)].map((m) => (m[1] ?? m[2] ?? `rounded-${m[3] ?? "base"}`).trim()))].slice(0, 12);
  const outline =
    kind === "html"
      ? outlineOf(src)
      : src
          .replace(/^\s*import\s[^\n]*\n/gm, "")
          .replace(/\n{3,}/g, "\n\n")
          .slice(0, 40_000);
  return {
    kind,
    colors: [...count].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([c]) => c),
    vars,
    fonts: [...fonts].filter((f) => f && !/^(inherit|initial|sans-serif|serif|monospace|system-ui|-apple-system|var\()/i.test(f)).slice(0, 10),
    radii,
    outline,
  };
}

/** Blocks the import may make: the ordinary content blocks, not forms that need setting up or texts we never write. */
export const IMPORT_BLOCKS = ["hero", "textImage", "services", "facts", "steps", "pricing", "faq", "cta", "text", "gallery", "team", "hours", "map", "contact", "logos", "booking"] as const;
export type ImportBlock = (typeof IMPORT_BLOCKS)[number];

/** A link that may stay: on the site, an anchor, a phone number or an e-mail. Anything else is emptied for the team to fill. */
const safeHref = (h: unknown) => (typeof h === "string" && /^(\/(?!\/)[^\s"'<>]*|#[a-z0-9-]*|tel:\+?[0-9 ]{6,20}|mailto:[^\s"'<>@]+@[^\s"'<>]+)$/i.test(h.trim()) ? h.trim() : "");

/**
 * A block from nextviewAI made safe: its template's fields filled from what came back (same shape, text and
 * numbers only), pictures emptied (the customer's own go in later), links kept only when they stay on the site.
 */
export function cleanBlock(type: string, raw: unknown, also: readonly string[] = []): SiteBlock | null {
  const t = TEMPLATES[type];
  if (!t || !([...IMPORT_BLOCKS, ...also] as readonly string[]).includes(type)) return null;
  const fill = (shape: unknown, v: unknown, key = ""): unknown => {
    if (key === "src") return "";
    if (key === "href") return safeHref(v);
    if (typeof shape === "string") return typeof v === "string" ? v.slice(0, key === "body" || key === "text" || key === "a" ? 4000 : 600) : shape;
    if (typeof shape === "boolean") return typeof v === "boolean" ? v : shape;
    if (typeof shape === "number") return typeof v === "number" && Number.isFinite(v) ? v : shape;
    if (Array.isArray(shape)) {
      if (!Array.isArray(v)) return shape;
      const item = shape[0];
      // Lists of plain text (features, fields) keep strings; lists of objects follow the first item's shape.
      if (item === undefined) return v.filter((x) => typeof x === "string").slice(0, 20).map((x) => (x as string).slice(0, 300));
      return v.slice(0, 12).map((x) => fill(item, x));
    }
    if (shape && typeof shape === "object") {
      const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(shape).map(([k, s]) => [k, fill(s, o[k], k)]));
    }
    return shape;
  };
  const base = t.make();
  const out = fill(base, raw) as SiteBlock;
  out.type = type;
  // Choices stay within the engine's own (the template's default when unknown).
  const r = (raw ?? {}) as Record<string, unknown>;
  out.variant = typeof r.variant === "string" && /^[a-zA-Z]{2,20}$/.test(r.variant) ? r.variant : base.variant;
  if (r.tone === "plain" || r.tone === "soft" || r.tone === "dark") out.tone = r.tone;
  return out;
}

/** The templates as nextviewAI reads them: each block's fields, empty, and what it is for. */
export const templatesText = (also: readonly string[] = []) => [...IMPORT_BLOCKS, ...also].map((k) => `${k} (${TEMPLATES[k].name}): ${TEMPLATES[k].about}\n${JSON.stringify(TEMPLATES[k].make())}`).join("\n\n");
