import type { SiteContent } from "./content";

/*
 * Kundens gennemsyn før lancering - the pure part, shared by the customer's
 * page (/gennemsyn/<key>), the API and the Website-builder: the texts of a
 * page as a list, putting a customer's text correction into the content, and
 * the words for a feedback's status. The database side is review-db.ts.
 */

export type FeedbackStatus = "ny" | "rettet" | "spoergsmaal" | "ikke";
export const FEEDBACK_STATUS: Record<FeedbackStatus, string> = { ny: "Modtaget", rettet: "Rettet", spoergsmaal: "Spørgsmål til jer", ikke: "Ikke ændret" };
export const DEVICES = ["mobil", "computer"] as const;
export type ReviewDevice = (typeof DEVICES)[number];

export type ReviewFeedback = {
  id: string;
  page: string;
  device: ReviewDevice;
  kind: "note" | "tekst";
  block: number | null;
  field: string | null;
  spot: string | null;
  text: string;
  oldText: string | null;
  hasImage: boolean;
  author: string | null;
  status: FeedbackStatus;
  answer: string | null;
  version: number;
  at: string;
};

export type ReviewApproval = { by: string | null; at: string };
export type ReviewView = {
  version: number;
  message: string | null;
  sentByName: string | null;
  at: string;
  /** slug -> who approved the page and when. */
  pages: Record<string, ReviewApproval>;
  approvedAt: string | null;
  approvedByName: string | null;
};

/** The fields a visitor reads, in a block and its items. Addresses, pictures, design choices and hidden words are left out. */
const TEXT_KEYS = new Set(["eyebrow", "kicker", "title", "heading", "lead", "intro", "body", "text", "label", "linkLabel", "name", "role", "quote", "source", "q", "a", "note", "footnote", "caption", "value", "unit", "price", "badge", "tagline", "thanks", "submitLabel", "privacy", "answerTime", "excerpt", "time", "list", "features"]);
const LABELS: Record<string, string> = {
  eyebrow: "Lille linje", kicker: "Lille linje", title: "Overskrift", heading: "Overskrift", lead: "Underrubrik", intro: "Indledning", body: "Tekst", text: "Tekst",
  label: "Knap eller mærke", linkLabel: "Link", name: "Navn", role: "Rolle", quote: "Citat", source: "Kilde", q: "Spørgsmål", a: "Svar", note: "Note", footnote: "Fodnote",
  caption: "Billedtekst", value: "Tal", unit: "Enhed", price: "Pris", badge: "Mærke", tagline: "Slogan", thanks: "Tak-besked", submitLabel: "Send-knap", privacy: "Om data",
  answerTime: "Svartid", excerpt: "Uddrag", time: "Tid", list: "Linje", features: "Punkt",
};

export type PageText = { block: number; field: string; label: string; value: string };

/** A page's texts in reading order: block by block, with where each one is (field), for the list of all texts. */
export function pageTexts(content: SiteContent, slug: string): PageText[] {
  const page = content.pages.find((p) => p.slug === slug);
  if (!page) return [];
  const out: PageText[] = [];
  const walk = (v: unknown, block: number, path: string[], key: string | null) => {
    if (typeof v === "string") {
      if (key && TEXT_KEYS.has(key) && v.trim() && !/^(\/|https?:|mailto:|tel:)/.test(v.trim())) out.push({ block, field: path.join("."), label: LABELS[key] ?? key, value: v });
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, block, [...path, String(i)], typeof x === "string" ? key : null));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (k !== "type") walk(x, block, [...path, k], k);
  };
  page.blocks.forEach((b, i) => walk(b, i, [], null));
  return out;
}

/** The words a visitor sees: *marks* and runs of spaces don't count. */
export const plain = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim();

function getAt(obj: unknown, path: string[]): unknown {
  return path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}
function setAt(obj: unknown, path: string[], value: string) {
  const parent = getAt(obj, path.slice(0, -1));
  if (parent && typeof parent === "object") (parent as Record<string, unknown>)[path[path.length - 1]] = value;
}

/**
 * Puts a customer's text correction into the content (changes `content` in place). Exactly where it was written
 * (the list of texts gives the field) if that text still stands there; otherwise the text is looked for in the
 * block (written on the page itself). False when it can't be found - the team does it by hand.
 */
export function applyTextFix(content: SiteContent, fb: { page: string; block: number | null; field: string | null; oldText: string | null; text: string }): boolean {
  const page = content.pages.find((p) => p.slug === fb.page);
  if (!page || fb.oldText == null) return false;
  const old = plain(fb.oldText);
  if (!old) return false;
  if (fb.block != null && fb.field) {
    const path = fb.field.split(".");
    const now = getAt(page.blocks[fb.block], path);
    if (typeof now === "string" && plain(now) === old) {
      setAt(page.blocks[fb.block], path, fb.text);
      return true;
    }
  }
  const blocks = fb.block != null && page.blocks[fb.block] ? [fb.block] : page.blocks.map((_, i) => i);
  // The whole field first, then a part of one (a line on the page can be part of a longer text).
  for (const whole of [true, false]) {
    for (const i of blocks) {
      for (const t of pageTexts(content, fb.page).filter((x) => x.block === i)) {
        const v = plain(t.value);
        if (whole ? v === old : v.includes(old) && v.split(old).length === 2) {
          const next = whole ? fb.text : t.value.includes(fb.oldText) ? t.value.replace(fb.oldText, fb.text) : v.replace(old, fb.text);
          setAt(page.blocks[i], t.field.split("."), next);
          return true;
        }
      }
    }
  }
  return false;
}

/** How far the customer is: pages approved of all, and whether the whole site may be approved now. */
export function reviewProgress(r: Pick<ReviewView, "pages" | "approvedAt">, slugs: string[]) {
  const approved = slugs.filter((s) => r.pages[s]).length;
  return { approved, total: slugs.length, allPages: approved === slugs.length && slugs.length > 0, done: Boolean(r.approvedAt) };
}
