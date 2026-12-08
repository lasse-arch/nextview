import type { SiteContent } from "./content";
import { applyTextFix, pageTexts, plain, type PageText } from "./review";

/*
 * The customer's own editor in /kunde - the pure part, shared by the customer's page, the server action and the
 * Website-builder. The customer sees the published site's texts (the same list as the review before launch:
 * headings, text, buttons, questions, opening hours), its pictures and the contact details, and sends what they
 * changed. Only fields that are on the published site can be sent (the server builds the list again and checks every
 * change against it); the team puts them in the draft (applyEditChange) and publishes as always, with every check.
 */

export type EditKind = "tekst" | "billede" | "kontakt";

export type EditChange = {
  kind: EditKind;
  /** The page's slug ("" = the front page); "" for kontakt. */
  page: string;
  /** The block on the page, null for kontakt. */
  block: number | null;
  /** Where in the block (fx "items.2.title"), the picture object's path, or the contact field. */
  field: string;
  label: string;
  /** As it stood on the published site (a picture: its address). */
  oldText: string;
  /** The new text, or the new picture's address (/site/u/<id>.webp). */
  text: string;
};

export const CONTACT_FIELDS = [
  ["phone", "Telefon"],
  ["email", "E-mail"],
  ["street", "Adresse"],
  ["zip", "Postnummer"],
  ["city", "By"],
] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number][0];

export type EditImage = { block: number; field: string; src: string; alt: string };
export type EditBlock = { block: number; type: string; title: string; texts: PageText[]; images: EditImage[] };
export type EditablePage = { slug: string; title: string; blocks: EditBlock[] };
export type Editable = { pages: EditablePage[]; contact: Record<ContactField, string> };

export const MAX_EDIT_TEXT = 2000;
export const MAX_EDIT_CHANGES = 60;
export const MAX_EDIT_NOTE = 1000;

function getAt(obj: unknown, path: string[]): unknown {
  return path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** A block's pictures: objects with a src on our own site (logos and pictures copied in are /site/...). */
function imagesIn(v: unknown, block: number, path: string[], out: EditImage[]) {
  if (Array.isArray(v)) v.forEach((x, i) => imagesIn(x, block, [...path, String(i)], out));
  else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.src === "string" && o.src.startsWith("/site/")) out.push({ block, field: path.join("."), src: o.src, alt: typeof o.alt === "string" ? o.alt : "" });
    for (const [k, x] of Object.entries(o)) if (k !== "src") imagesIn(x, block, [...path, k], out);
  }
}

export function contactOf(c: SiteContent): Record<ContactField, string> {
  const b = c.business;
  return { phone: b.phone ?? "", email: b.email ?? "", street: b.address?.street ?? "", zip: b.address?.zip ?? "", city: b.address?.city ?? "" };
}

/** What the customer may change on the published site, page by page. */
export function editableOf(c: SiteContent): Editable {
  const pages = c.pages
    .filter((p) => p.slug !== "404")
    .map((p) => {
      const texts = pageTexts(c, p.slug);
      const blocks = p.blocks.map((b, i): EditBlock => {
        const images: EditImage[] = [];
        imagesIn(b, i, [], images);
        return { block: i, type: b.type, title: typeof b.title === "string" ? plain(b.title) : "", texts: texts.filter((t) => t.block === i), images };
      });
      return { slug: p.slug, title: p.nav?.label || p.title, blocks: blocks.filter((b) => b.texts.length || b.images.length) };
    });
  return { pages, contact: contactOf(c) };
}

const clean = (s: string, max: number) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

/**
 * The changes as sent, checked against the published site: only fields that are there, with the old value as it
 * stands, and a picture only from this site's own files (`ownFile` says). Unknown or unchanged ones are left out.
 */
export function checkChanges(c: SiteContent, raw: unknown, ownFile: (src: string) => boolean): EditChange[] {
  if (!Array.isArray(raw)) return [];
  const ed = editableOf(c);
  const out: EditChange[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, MAX_EDIT_CHANGES * 2)) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const kind = x.kind;
    const page = typeof x.page === "string" ? x.page : "";
    const field = typeof x.field === "string" ? x.field : "";
    const block = typeof x.block === "number" && Number.isInteger(x.block) ? x.block : null;
    const text = typeof x.text === "string" ? clean(x.text, MAX_EDIT_TEXT) : "";
    const key = `${kind}|${page}|${block}|${field}`;
    if (seen.has(key)) continue;
    if (kind === "kontakt") {
      const f = CONTACT_FIELDS.find(([k]) => k === field);
      if (!f) continue;
      const old = ed.contact[f[0]];
      const value = clean(text, 200);
      if (value === old) continue;
      if (f[0] === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) continue;
      out.push({ kind, page: "", block: null, field: f[0], label: f[1], oldText: old, text: value });
    } else if (kind === "tekst") {
      const t = ed.pages.find((p) => p.slug === page)?.blocks.find((b) => b.block === block)?.texts.find((t) => t.field === field);
      if (!t || !text || plain(text) === plain(t.value)) continue;
      out.push({ kind, page, block, field, label: t.label, oldText: t.value, text });
    } else if (kind === "billede") {
      const im = ed.pages.find((p) => p.slug === page)?.blocks.find((b) => b.block === block)?.images.find((i) => i.field === field);
      if (!im || text === im.src || !/^\/site\/u\/[a-z0-9]{20,32}\.webp$/.test(text) || !ownFile(text)) continue;
      out.push({ kind, page, block, field, label: "Billede", oldText: im.src, text });
    } else continue;
    seen.add(key);
    if (out.length >= MAX_EDIT_CHANGES) break;
  }
  return out;
}

/** Puts one change into the content (in place) if the old value still stands there. False = the team does it by hand. */
export function applyEditChange(c: SiteContent, ch: EditChange): boolean {
  if (ch.kind === "tekst") return applyTextFix(c, { page: ch.page, block: ch.block, field: ch.field, oldText: ch.oldText, text: ch.text });
  if (ch.kind === "billede") {
    const page = c.pages.find((p) => p.slug === ch.page);
    const target = page && ch.block != null ? getAt(page.blocks[ch.block], ch.field ? ch.field.split(".") : []) : null;
    if (!target || typeof target !== "object" || (target as { src?: unknown }).src !== ch.oldText) return false;
    (target as { src: string }).src = ch.text;
    return true;
  }
  const b = c.business;
  const now = contactOf(c)[ch.field as ContactField];
  if (now === undefined || now !== ch.oldText) return false;
  if (ch.field === "phone") b.phone = ch.text || undefined;
  else if (ch.field === "email") b.email = ch.text || undefined;
  else {
    const a = (b.address ??= { street: "", zip: "", city: "" });
    a[ch.field as "street" | "zip" | "city"] = ch.text;
  }
  return true;
}

export const EDIT_STATUS: Record<string, string> = { ny: "Sendt", "lagt-ind": "Lagt ind", afvist: "Ikke ændret" };
