/*
 * Reads one page's HTML for signs of a virtual tour - pure, no network (scan.ts fetches; this looks). What it finds is
 * evidence, never instructions: the page is someone else's.
 *
 * - tours: an embedded or linked 360° tour, by its maker (Matterport, Kuula, 3DVista, ... and our own Nextview360)
 * - videos: an embedded or linked video (YouTube, Vimeo, an .mp4) - a tour only when the page talks about one
 * - phrases: "virtuel rundvisning", "360° tour", "online rundvisning" ... with a little of the text around them
 * - links: the page's links that may lead to a tour (their text or address says so), for the scanner to read next
 */

export type Found = { provider: string; url: string };
export type PageSigns = { tours: Found[]; videos: Found[]; phrases: string[]; tourLinks: { text: string; href: string }[]; next: string[] };

/** 360° tour makers, by what their addresses look like. "Nextview360" first: our own customers. */
const TOUR_MAKERS: [string, RegExp][] = [
  ["Nextview360", /(?:tour|explore)\.nextview360\.dk|nextview360\.dk\/(?:t|tour)\//i],
  ["Matterport", /matterport\.com\/(?:show|discover|models)|my\.matterport\.com/i],
  ["Kuula", /kuula\.co\//i],
  ["3DVista", /3dvista|tdvplayer/i],
  ["CloudPano", /cloudpano\.com/i],
  ["Panoee", /panoee\.(?:com|net)/i],
  ["Lapentor", /lapentor\.com/i],
  ["Roundme", /roundme\.com/i],
  ["Momento360", /momento360\.com/i],
  ["Theasys", /theasys\.io/i],
  ["Giraffe360", /giraffe360\.com/i],
  ["EyeSpy360", /eyespy360\.com/i],
  ["Pano2VR", /pano2vr|ggpkg/i],
  ["krpano", /krpano/i],
  ["Google Street View", /google\.[a-z.]+\/maps\/embed\?pb=[^"']*!2e0|maps\.google\.[a-z.]+\/\?[^"']*layer=c/i],
  ["Ricoh Tours", /ricoh360\.com|theta360\.com/i],
  ["Seekbeak", /seekbeak\.com/i],
  ["Marzipano", /marzipano/i],
];
const VIDEO_MAKERS: [string, RegExp][] = [
  ["YouTube", /youtube(?:-nocookie)?\.com\/(?:embed|watch|shorts)|youtu\.be\//i],
  ["Vimeo", /vimeo\.com\/(?:video\/)?\d|player\.vimeo\.com/i],
  ["Video på siden", /\.mp4(?:[?#"']|$)/i],
];

/** Words for a tour in Danish (and the odd English one) - a match is a phrase worth reporting. */
export const TOUR_WORDS =
  /virtuel(?:le|t)?\s+(?:rundvisning(?:er)?|tour|ture|rundtur(?:e)?|besøg|åbent hus|besøgsaften(?:er)?)|360\s?(?:°|grader|graders)?[\s-]?(?:tour|rundvisning|rundtur|panorama|billeder|video)|digital(?:e)?\s+rundvisning(?:er)?|online[\s-]rundvisning(?:er)?|live[\s-]rundvisning(?:er)?|video[\s-]?rundvisning(?:er)?|virtual tour|street ?view|kig (?:indenfor|ind)|se (?:os|skolen|stedet|huset|hotellet) indefra|gå (?:en tur )?rundt (?:på|i) (?:skolen|stedet|huset)/i;

/** Links worth reading next: strong ones (they name a tour) before weaker ones (pages where a tour often sits). */
const STRONG = /rundvisning|virtuel|360|tour|rundtur|kig-ind|kig ind|indefra|streetview/i;
const WEAK = /besøg|faciliteter|om-skolen|om skolen|om-os|om os|vores-skole|skolen|lokaler|værelser|bolig|kollegie|omgivelser|oplev|galleri|billeder|film|video/i;

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&aring;/g, "å")
    .replace(/&oslash;/g, "ø")
    .replace(/&aelig;/g, "æ")
    .replace(/&Aring;/g, "Å")
    .replace(/&Oslash;/g, "Ø")
    .replace(/&AElig;/g, "Æ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** The page's visible text, roughly: scripts, styles and tags out. */
export function textOf(html: string): string {
  return decode(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function absolute(href: string, base: string): string | null {
  try {
    const u = new URL(decode(href.trim()), base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

export function analyzePage(html: string, pageUrl: string): PageSigns {
  const host = hostOf(pageUrl);
  // Every address on the page: src/href/data-src and addresses written in scripts (players set up from JS).
  const addresses = new Set<string>();
  for (const m of html.matchAll(/(?:src|href|data-src|data-url|data-video|content)\s*=\s*["']([^"']{4,600})["']/gi)) {
    const a = absolute(m[1], pageUrl);
    if (a) addresses.add(a);
  }
  for (const m of html.matchAll(/https?:\\?\/\\?\/[^\s"'<>\\)]{6,400}/gi)) addresses.add(m[0].replace(/\\\//g, "/"));

  const tours: Found[] = [];
  const videos: Found[] = [];
  for (const a of addresses) {
    const tour = TOUR_MAKERS.find(([, re]) => re.test(a));
    if (tour && !tours.some((t) => t.url === a)) tours.push({ provider: tour[0], url: a });
    const video = !tour && VIDEO_MAKERS.find(([, re]) => re.test(a));
    if (video && !videos.some((v) => v.url === a)) videos.push({ provider: video[0], url: a });
  }

  const text = textOf(html);
  const phrases: string[] = [];
  const words = new RegExp(TOUR_WORDS.source, "gi");
  for (const m of text.matchAll(words)) {
    const at = m.index ?? 0;
    const snippet = text.slice(Math.max(0, at - 70), at + m[0].length + 70).trim();
    if (!phrases.some((p) => p.includes(m[0]))) phrases.push(snippet);
    if (phrases.length >= 6) break;
  }

  const tourLinks: { text: string; href: string }[] = [];
  const strong: string[] = [];
  const weak: string[] = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || /^(?:mailto|tel|javascript):/i.test(href)) continue;
    const url = absolute(href, pageUrl);
    if (!url) continue;
    const label = textOf(m[2]).slice(0, 120) || (m[1].match(/(?:title|aria-label)\s*=\s*["']([^"']+)["']/i)?.[1] ?? "");
    if (TOUR_WORDS.test(label) && tourLinks.length < 8) tourLinks.push({ text: label, href: url });
    if (hostOf(url) !== host || /\.(?:pdf|jpe?g|png|gif|webp|zip|docx?|xlsx?)(?:$|\?)/i.test(url)) continue;
    const clean = url.split("#")[0];
    if (clean === pageUrl.split("#")[0]) continue;
    const say = `${label} ${new URL(clean).pathname}`;
    if (STRONG.test(say)) strong.push(clean);
    else if (WEAK.test(say)) weak.push(clean);
  }
  const next = [...new Set([...strong, ...weak])];
  return { tours, videos, phrases, tourLinks, next };
}

export type TourStatus = "nextview360" | "tour" | "video" | "live" | "mentioned" | "none" | "unchecked";

export const STATUS_LABELS: Record<TourStatus, string> = {
  nextview360: "360°-tour fra Nextview360",
  tour: "360°-tour fra en anden",
  video: "Video-rundvisning",
  live: "Live/online rundvisning",
  mentioned: "Nævnt, men ingen tour fundet",
  none: "Ingen virtuel rundvisning fundet",
  unchecked: "Ikke tjekket",
};

/** A first verdict from the signs alone (nextviewAI may refine it and writes the note). */
export function classify(all: { url: string; signs: PageSigns }[]): { status: TourStatus; platform: string | null; tourUrl: string | null } {
  const tours = all.flatMap((p) => p.signs.tours);
  const ours = tours.find((t) => t.provider === "Nextview360");
  if (ours) return { status: "nextview360", platform: "Nextview360", tourUrl: ours.url };
  if (tours.length) return { status: "tour", platform: tours[0].provider, tourUrl: tours[0].url };
  // A link named as a tour that leads to a video ("Virtuel rundvisning" → YouTube).
  for (const p of all) {
    const link = p.signs.tourLinks.find((l) => VIDEO_MAKERS.some(([, re]) => re.test(l.href)));
    if (link) return { status: "video", platform: VIDEO_MAKERS.find(([, re]) => re.test(link.href))![0], tourUrl: link.href };
  }
  const talked = all.filter((p) => p.signs.phrases.length);
  const withVideo = talked.find((p) => p.signs.videos.length);
  if (withVideo) return { status: "video", platform: withVideo.signs.videos[0].provider, tourUrl: withVideo.url };
  if (talked.some((p) => p.signs.phrases.some((s) => /online|live|book|tilmeld|event|aften/i.test(s)))) return { status: "live", platform: null, tourUrl: talked[0].url };
  if (talked.length) return { status: "mentioned", platform: null, tourUrl: talked[0].url };
  return { status: "none", platform: null, tourUrl: null };
}

/** "https://www.Hojskole.dk/om" → "hojskole.dk" - null for something that isn't a web address. */
export function domainOf(website: string | null | undefined): string | null {
  const w = website?.trim();
  if (!w) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(w) ? w : `https://${w}`);
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    return h.includes(".") ? h : null;
  } catch {
    return null;
  }
}
