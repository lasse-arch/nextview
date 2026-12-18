import type { SiteContent } from "./content";

/*
 * Pictures in the pages' blocks that have no description (alt text), with where each one sits, so the team can
 * write them right where the warning is - the same pictures distinctCheck counts. Films (an mp4 in `src`) have
 * no alt text and are left out. Pure code: runs in the editor.
 */

export type AltGap = {
  page: string;
  block: number;
  /** Path inside page.blocks to the picture object. */
  path: (string | number)[];
  src: string;
  /** A starting point taken from the page's own words next to the picture (a card's or the block's title); the team checks it. */
  guess: string;
};

export const isFilm = (src: string) => /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i.test(src);

const plain = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/\*\*?|__?|`/g, "")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 125)
    : "";

const titleOf = (o: Record<string, unknown>) => plain(o.title) || plain(o.name) || plain(o.heading) || plain(o.label) || plain(o.caption);

export function altGaps(c: SiteContent, slug?: string | null): AltGap[] {
  const out: AltGap[] = [];
  for (const p of c.pages ?? []) {
    if (slug != null && p.slug !== slug) continue;
    const walk = (v: unknown, path: (string | number)[], near: string) => {
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i], near));
      else if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        const here = titleOf(o) || near;
        if (typeof o.src === "string" && o.src && !isFilm(o.src) && !(typeof o.alt === "string" && o.alt.trim())) out.push({ page: p.slug, block: Number(path[0]), path, src: o.src, guess: here });
        for (const [k, x] of Object.entries(o)) if (k !== "src") walk(x, [...path, k], here);
      }
    };
    p.blocks.forEach((b, i) => walk(b, [i], ""));
  }
  return out;
}

/** Writes one picture's description - only if the picture is still the same one at that place. */
export function setAlt(c: SiteContent, gap: Pick<AltGap, "page" | "path" | "src">, alt: string): boolean {
  const page = c.pages.find((p) => p.slug === gap.page);
  if (!page) return false;
  let host: unknown = page.blocks;
  for (const k of gap.path) {
    if (!host || typeof host !== "object") return false;
    host = (host as Record<string | number, unknown>)[k];
  }
  if (!host || typeof host !== "object" || (host as { src?: unknown }).src !== gap.src) return false;
  (host as { alt?: string }).alt = alt.trim();
  return true;
}
