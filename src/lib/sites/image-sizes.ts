import "server-only";
import sharp from "sharp";
import type { PagesFile } from "@/lib/cloudflare-pages";

/*
 * Pictures in several sizes, so a phone fetches a small one: when a version is put out, each of the site's own
 * pictures (/site/u/<id>.webp, at most 2400 px wide) also goes out as /site/u/<id>-w480.webp, -w960.webp and
 * -w1600.webp (only the sizes smaller than the picture itself), and every <img> on the pages that shows one gets a
 * srcset and sizes. The browser then picks the smallest that is sharp on its screen. Only for the published files:
 * the preview in Arpo keeps the one big picture.
 */

export const IMAGE_WIDTHS = [480, 960, 1600] as const;
const OWN = /^\/site\/u\/([a-z0-9]{20,32})\.webp$/;

/** The smaller copies of the site's own pictures, and which widths each picture has (its own width last). */
export async function imageVariants(files: PagesFile[]): Promise<{ extra: PagesFile[]; widths: Map<string, number[]> }> {
  const extra: PagesFile[] = [];
  const widths = new Map<string, number[]>();
  for (const f of files) {
    const id = OWN.exec(f.path)?.[1];
    if (!id) continue;
    try {
      const own = (await sharp(f.body).metadata()).width ?? 0;
      if (!own) continue;
      const list: number[] = [];
      for (const w of IMAGE_WIDTHS) {
        // Only when it saves something worth having.
        if (w > own * 0.85) continue;
        const body = await sharp(f.body).resize({ width: w, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
        extra.push({ path: `/site/u/${id}-w${w}.webp`, body, type: "image/webp" });
        list.push(w);
      }
      if (list.length) widths.set(id, [...list, own]);
    } catch {
      // A picture sharp can't read is put out as it is, without smaller copies.
    }
  }
  return { extra, widths };
}

/**
 * Gives each <img> showing one of the site's own pictures a srcset and sizes (an <img> that already has a srcset is
 * left alone). sizes: the full width on a phone, else the width the page asks for (its width attribute).
 */
export function addSrcsets(html: string, widths: Map<string, number[]>): string {
  if (!widths.size) return html;
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\ssrcset=/i.test(tag)) return tag;
    const id = /\ssrc="\/site\/u\/([a-z0-9]{20,32})\.webp"/.exec(tag)?.[1];
    const list = id ? widths.get(id) : undefined;
    if (!id || !list) return tag;
    const own = list[list.length - 1];
    const set = list.map((w) => `${w === own ? `/site/u/${id}.webp` : `/site/u/${id}-w${w}.webp`} ${w}w`).join(", ");
    const shown = Number(/\swidth="(\d{2,4})"/.exec(tag)?.[1] ?? 0);
    const sizes = shown > 0 ? `(max-width: 760px) 100vw, ${Math.min(shown, own)}px` : "100vw";
    return tag.replace(/<img\b/i, `<img srcset="${set}" sizes="${sizes}"`);
  });
}
