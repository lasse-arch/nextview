import type { TourConfig } from "./types";
import { isPlaceHref, placeHref, pointOfHref } from "./places";

/*
 * "Tekst-feedback" on the review link: every text a visitor can read in a
 * setup, each with where it stands (in Danish words a customer knows: "Velkomsten",
 * "Stedkort: Hallen", "Vis mig rundt, stop 3") and, when it belongs to a spot,
 * a link to fly there. The engine's own words (UI_STRINGS) are left out - the
 * customer only corrects their own texts. Shared by the review page (the list)
 * and /api/tour-feedback (which only takes texts that are in the tour).
 */

export type TextSpot = {
  /** The text exactly as in the setup (trimmed). */
  text: string;
  /** The part of the tour: "Velkomsten", "Menuen", "Stedkort" … - the list is grouped by it. */
  group: string;
  /** Where in that part, e.g. "Hallen - Tekst" (empty when the group says it all). */
  where: string;
  /** A spot in the tour it belongs to (a scan point, or a point on the map) - "Vis hvor". */
  href?: string;
  /** How many other places the same text stands (it is corrected everywhere at once). */
  more: number;
};

/** Keys whose values are never words for people (links, ids, files, layout, voices, the translations themselves). */
const SKIP = new Set([
  "href", "url", "link", "tour", "pano", "image", "images", "logo", "favicon", "video", "poster", "audio", "src", "pictures",
  "id", "slug", "key", "cat", "icon", "kind", "start", "startMobile", "tourPage", "modelId", "font", "fontHeading",
  "colors", "color", "customCss", "filter", "matterportParams", "hiddenSweeps", "linkOpen", "utm", "panos", "spots",
  "pattern", "flags", "embeds", "design", "navigation", "jump", "jumpFor", "position", "go", "ss", "sr", "mapUrl",
  "phone", "email", "instagram", "social", "translations", "linkTranslations", "languages", "zoom", "source", "wayfinding",
  "audioText", "voice", "live", "availability", "imageView", "panoCopies", "droneLook", "droneTurn", "sitePlan", "to",
  "room", "rooms", "place", "point", "points", "menuPlaces", "menuTurns", "turn", "turnSpeed", "turnMode", "speech",
]);

/** The parts of a setup, as the customer knows them. Anything else: "Andet". */
const GROUPS: Record<string, string> = {
  brand: "Navn og titel",
  title: "Navn og titel",
  subtitle: "Navn og titel",
  welcome: "Velkomsten",
  cover: "Forsiden",
  intro: "Introen",
  onboarding: "Introen",
  menu: "Menuen",
  places: "Steder",
  placeCards: "Stedkort",
  points: "Kortet",
  categories: "Kortet",
  map: "Kortet",
  drone: "Luftfotoet",
  droneArrows: "Luftfotoet",
  droneButton: "Luftfotoet",
  guide: "Vis mig rundt",
  guides: "Vis mig rundt",
  cta: "Knapper",
  sideCta: "Knapper",
  dock: "Knapper",
  nudge: "Kortet der kommer af sig selv",
  invite: "Invitationen",
  contact: "Kontakt",
  contactForm: "Kontakt",
  info: "Info-punkter",
  boxes: "Info-punkter",
  day: "Sådan ser en dag ud",
  lineDays: "Linjer",
  schedule: "Skema",
  yearWheel: "Årshjulet",
  team: "Holdet",
  shop: "Butik",
  events: "Begivenheder",
  classes: "Holdplan",
  commute: "Find vej",
  finder: "Find vej",
  stories: "Historier",
  staging: "Indretning",
  inUse: "I brug",
  menuHint: "Menuen",
};

/** A field, as the customer reads it. */
const FIELDS: Record<string, string> = {
  title: "Overskrift",
  name: "Navn",
  text: "Tekst",
  short: "Tekst",
  lead: "Indledning",
  kicker: "Lille overskrift",
  subtitle: "Undertitel",
  label: "Knap",
  button: "Knap",
  button2: "Knap",
  buttons: "Knap",
  more: "Læs mere",
  price: "Pris",
  description: "Beskrivelse",
  question: "Spørgsmål",
  answer: "Svar",
  thanks: "Tak-tekst",
  days: "Dage",
  time: "Tid",
  hoursNote: "Åbningstider",
  brand: "Navn",
  skip: "Knap",
  cta: "Knap",
};

const isText = (s: string) => /\p{L}/u.test(s) && !/^(https?:|mailto:|tel:|\/|#|data:)/i.test(s.trim()) && !/^[a-z0-9_.:-]+$/.test(s.trim());

/** A link a "Vis hvor" may fly to: a scan point, or a point on the map. */
const spotHref = (h: unknown): string | undefined => (typeof h === "string" && (isPlaceHref(h) || pointOfHref(h) != null) ? h : undefined);

type Frame = { obj: Record<string, unknown>; index: number | null };

/** The name of a thing in a list (a place card's title, a menu group's name …). */
const nameOf = (o: Record<string, unknown>) => {
  for (const k of ["title", "name", "label", "room"]) if (typeof o[k] === "string" && (o[k] as string).trim()) return (o[k] as string).trim();
  return null;
};

/** The name of the nearest list item above a text (not counting one named by the text itself), e.g. the place card a button is on. */
function listOwner(frames: Frame[], text: string): string | null {
  for (const f of [...frames].reverse()) {
    if (f.index == null) return null;
    const n = nameOf(f.obj);
    if (n && n !== text) return n;
  }
  return null;
}

export function textSpots(config: TourConfig): TextSpot[] {
  const found: Omit<TextSpot, "more">[] = [];
  const T = config;
  const ssHref = (ss: unknown) => {
    const n = Array.isArray(ss) ? ss[0] : ss;
    return typeof n === "number" && Number.isFinite(n) && (T.modelId || T.tourPage) ? placeHref(T, n) : undefined;
  };
  // Menu names point at their spots: a place card or a guide stop that names a room flies there too.
  const roomHref = new Map<string, string>();
  for (const m of T.menu ?? []) {
    if ("href" in m) {
      if (spotHref(m.href)) roomHref.set(m.title, m.href);
    } else for (const [name, href] of m.items ?? []) if (spotHref(href)) roomHref.set(name, href);
  }
  const pointHref = (id: unknown) => (typeof id === "string" ? `#punkt:${id}` : undefined);

  const add = (text: string, group: string, where: string, href?: string) => {
    const t = text.trim();
    if (t && isText(t)) found.push({ text: t, group, where, href });
  };

  const walk = (v: unknown, path: string[], frames: Frame[]) => {
    const key = path[path.length - 1];
    if (key && SKIP.has(key)) return;
    const group = GROUPS[path[0]] ?? "Andet";
    if (typeof v === "string") {
      // Where it stands: the nearest thing in a list above it (a place card, a stop, a tile) that has another name than the text itself.
      const ownerName = listOwner(frames, v.trim());
      const step = frames.find((f) => f.index != null && (path[0] === "guide" || path[0] === "guides") && path.includes("stops"));
      const menuEntry = path[0] === "menu" && key === "title" ? frames[frames.length - 1]?.obj : null;
      const field = menuEntry ? ("items" in menuEntry ? "Menugruppe" : "Menupunkt") : (FIELDS[key] ?? null);
      const parts = [step && step.index != null ? `Stop ${step.index + 1}` : null, ownerName, field].filter(Boolean);
      let href: string | undefined;
      for (const f of [...frames].reverse()) {
        href = spotHref(f.obj.href) ?? ssHref(f.obj.ss) ?? (typeof f.obj.room === "string" ? roomHref.get(f.obj.room) : undefined) ?? (typeof f.obj.point === "string" ? pointHref(f.obj.point) : undefined);
        if (href) break;
        if (path[0] === "points" && typeof f.obj.id === "string") {
          href = pointHref(f.obj.id);
          break;
        }
      }
      add(v, group, [...new Set(parts)].join(" - "), href);
      return;
    }
    if (Array.isArray(v)) {
      // The menu's [name, link] pairs: the name, flying to the link.
      if (v.length === 2 && typeof v[0] === "string" && typeof v[1] === "string" && !isText(v[1])) {
        add(v[0], group, [listOwner(frames, v[0].trim()), "Menupunkt"].filter(Boolean).join(" - "), spotHref(v[1]));
        return;
      }
      v.forEach((x, i) => {
        if (x && typeof x === "object" && !Array.isArray(x)) walk(x, path, [...frames, { obj: x as Record<string, unknown>, index: i }]);
        else walk(x, path, frames);
      });
      return;
    }
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const here = frames[frames.length - 1]?.obj === o ? frames : [...frames, { obj: o, index: null }];
      for (const [k, x] of Object.entries(o)) walk(x, [...path, k], here);
      // The room picker's size groups are keyed by their names.
      if (key === "ranges") Object.keys(o).forEach((k) => add(k, group, "Gruppe"));
    }
  };
  // The parts a visitor sees first come first - the same words elsewhere then count as "also in N places".
  const rank = (k: string) => {
    const i = GROUP_ORDER.indexOf(GROUPS[k] ?? "Andet");
    return i < 0 ? GROUP_ORDER.length : i;
  };
  for (const [k, v] of Object.entries(config).sort((a, b) => rank(a[0]) - rank(b[0]))) walk(v, [k], []);

  // One row per text: the same words in many places are corrected everywhere at once.
  const by = new Map<string, TextSpot>();
  for (const f of found) {
    const had = by.get(f.text);
    if (had) {
      had.more++;
      if (!had.href && f.href) had.href = f.href;
    } else by.set(f.text, { ...f, more: 0 });
  }
  return [...by.values()];
}

/** The order the groups are shown in (the rest after, by name). */
export const GROUP_ORDER = ["Navn og titel", "Forsiden", "Velkomsten", "Introen", "Menuen", "Knapper", "Steder", "Stedkort", "Vis mig rundt", "Kortet", "Luftfotoet"];

/** Keys whose values are links, files or code - never changed when a text is corrected. */
const KEEP = new Set(["href", "url", "link", "src", "image", "images", "logo", "favicon", "video", "poster", "audio", "pano", "id", "slug", "key", "customCss", "modelId", "start", "startMobile", "tourPage", "matterportParams", "pictures", "audioText"]);

/**
 * A text corrected everywhere in a setup: every value that is exactly `old`
 * (also where a place card, a tile or a stop names a menu place by it, so they
 * stay connected) and keys named by it. A translation of the old words is
 * dropped - it no longer fits, and "Oversæt" makes a new one.
 */
export function replaceTourText<C extends TourConfig>(config: C, old: string, next: string): C {
  const from = old.trim();
  const to = next.trim();
  if (!from || !to || from === to) return config;
  const walk = (v: unknown, key?: string): unknown => {
    if (key && KEEP.has(key)) return v;
    if (typeof v === "string") return v.trim() === from ? to : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        if (key === "translations") {
          // Per language: Danish words -> translation.
          const dict = { ...(x as Record<string, string>) };
          delete dict[from];
          o[k] = dict;
        } else o[k.trim() === from ? to : k] = walk(x, k);
      }
      return o;
    }
    return v;
  };
  return walk(config) as C;
}

/** Is the text still in the setup (or was it corrected since)? */
export const hasTourText = (config: TourConfig, text: string) => textSpots(config).some((s) => s.text === text.trim());
