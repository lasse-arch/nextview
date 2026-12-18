import type { CardPerson, DroneView, GuideTurn, GuideTurnMode, GuideTurnSpeed, TourConfig } from "./types";

/*
 * A spot in the tour is a link with the scan point (ss) and, if picked in
 * the editor, the exact view (rot). It is either an MPSkins tour link
 * (explore.nextview360.dk/…?ss=) or - for tours connected straight to a
 * Matterport model - Matterport's own (my.matterport.com/show/?m=…&ss=).
 * Anything else is a page out of the tour.
 */

/** A menu item (or any link) that shows a picture in the tour: "#billede:" + its address - a 2:1 picture opens as 360°. */
export const IMAGE_HREF = "#billede:";
/** A picture's address, from "#billede:<address>" - or a plain link straight to a picture file (it's shown, not opened as a page). */
export const imageOfHref = (href: string) =>
  href.startsWith(IMAGE_HREF) ? href.slice(IMAGE_HREF.length) || null : /^https:\/\/[^\s"']+\.(?:jpe?g|png|webp|avif|gif)(?:\?[^\s"']*)?$/i.test(href.trim()) ? href.trim() : null;
export const isPlaceHref = (href: string) => /explore\.nextview360\.dk|my\.matterport\.com\/show/.test(href);

/** The point id of a "#punkt:<id>" link (a point on the drone scene or map), else null. */
export const pointOfHref = (href: string) => (href.startsWith("#punkt:") ? href.slice(7) : null);

/**
 * "#luften": back to the drone scene / map - turned to a spot of its own, if
 * one was picked in the editor, per device: "#luften?d=yaw,pitch,hfov&m=…".
 */
export type DroneViews = { desktop?: DroneView; mobile?: DroneView };
export const isDroneHref = (href: string) => href === "#luften" || href.startsWith("#luften?");
export function droneViewsOfHref(href: string): DroneViews {
  if (!href.startsWith("#luften?")) return {};
  const q = new URLSearchParams(href.slice(8));
  const read = (s: string | null): DroneView | undefined => {
    const [yaw, pitch, hfov] = (s ?? "").split(",").map(Number);
    return [yaw, pitch, hfov].every(Number.isFinite) && hfov > 0 ? { yaw, pitch, hfov } : undefined;
  };
  return { desktop: read(q.get("d")), mobile: read(q.get("m")) };
}
export function droneHref(v: DroneViews): string {
  const put = (x: DroneView) => [x.yaw, x.pitch, x.hfov].map((n) => Math.round(n * 10) / 10).join(",");
  const q = [v.desktop && `d=${put(v.desktop)}`, v.mobile && `m=${put(v.mobile)}`].filter(Boolean).join("&");
  return q ? `#luften?${q}` : "#luften";
}

/** A link that stays in the tour: a spot, the drone scene/map or one of its points. */
export const isInTourHref = (href: string) => isPlaceHref(href) || href.startsWith("#") || imageOfHref(href) != null;

/** The link to a spot in this tour. */
export function placeHref(T: Pick<TourConfig, "tourPage" | "modelId">, ss: number | string, rot?: { x: number; y: number }): string {
  const url = new URL(T.tourPage ? T.tourPage.split("?")[0] : `https://my.matterport.com/show/?m=${T.modelId}`);
  url.searchParams.set("ss", String(ss));
  if (rot) url.searchParams.set("rot", `${rot.x.toFixed(1)},${rot.y.toFixed(1)}`);
  return url.toString();
}

/** The tour's colour filter as CSS (MPSkins' "Color filter"): 1 = unchanged for brightness/contrast/saturate. */
export function cssFilter(f: NonNullable<TourConfig["filter"]>): string {
  return `brightness(${f.brightness ?? 1}) contrast(${f.contrast ?? 1}) saturate(${f.saturate ?? 1}) grayscale(${f.grayscale ?? 0}) hue-rotate(${f.hue ?? 0}deg)`;
}

/** A name as it goes in an address: "Kunst & Kultur" → "kunst-kultur". */
export const placeSlug = (s: string) =>
  s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export type StartPlace = { key: string; name: string; group: string | null; href: string };

/**
 * The places a tour can be started in from a link (`?rum=<key>`) - every place
 * in the menu. The key is the name; when two places share a name (e.g.
 * "Toilet og bad" in two wings) it's "group--name", so each has its own.
 */
export function startPlaces(T: Pick<TourConfig, "menu">): StartPlace[] {
  const all = T.menu
    .flatMap((m): Omit<StartPlace, "key">[] => ("items" in m ? m.items.map(([name, href]) => ({ name, group: m.title, href })) : [{ name: m.title, group: null, href: m.href }]))
    .filter((p) => isPlaceHref(p.href));
  return all.map((p) => {
    const twins = all.filter((x) => placeSlug(x.name) === placeSlug(p.name)).length > 1;
    return { ...p, key: twins && p.group ? `${placeSlug(p.group)}--${placeSlug(p.name)}` : placeSlug(p.name) };
  });
}

/**
 * Everything a tour can be started in from a link (`?rum=<key>`), for the
 * customer page's codes and links: the places in the menu (startPlaces, same
 * keys), the rest of the menu that opens something in the tour (a point on
 * the aerial photo, a picture, the aerial photo itself), the aerial photo /
 * map when the tour has one, and each "Vis mig rundt" (`guide`: its id, null
 * for the main one).
 */
export function startTargets(T: TourConfig): (StartPlace & { guide?: string | null })[] {
  const places = startPlaces(T);
  const out: (StartPlace & { guide?: string | null })[] = [];
  const taken = new Set(places.map((p) => p.key));
  const unique = (base: string) => {
    let k = base || "sted";
    for (let n = 2; taken.has(k); n++) k = `${base}-${n}`;
    taken.add(k);
    return k;
  };
  const inside = (href: string) => /^#(punkt:|billede:|luften$)/.test(href);
  for (const m of T.menu) {
    const items = "items" in m ? m.items.map(([name, href]) => ({ name, group: m.title as string | null, href })) : [{ name: m.title, group: null, href: m.href }];
    // In the menu's order: its places (as startPlaces keys them) and what else it opens in the tour.
    for (const it of items) {
      if (isPlaceHref(it.href)) {
        const p = places.find((x) => x.href === it.href && x.name === it.name && !out.includes(x));
        if (p) out.push(p);
      } else if (inside(it.href)) out.push({ ...it, key: unique(placeSlug(it.name)) });
    }
  }
  if ((T.drone || T.map) && !out.some((p) => p.href === "#luften")) out.push({ key: unique("luftfoto"), name: T.drone ? "Luftfotoet" : "Kortet", group: null, href: "#luften" });
  for (const g of allGuides(T)) out.push({ key: unique(g.id == null ? "vis-mig-rundt" : `vis-mig-rundt--${placeSlug(g.id)}`), name: g.title, group: "Vis mig rundt", href: "#rundvisning", guide: g.id });
  return out;
}

/**
 * A Danish phone number written the usual way: "+45 75 17 38 33" (or
 * "75 17 38 33" without the country code). Anything that isn't a Danish
 * 8-digit number is left as it is.
 */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  const m = /^(?:(\+45|0045))?(\d{8})$/.exec(digits);
  if (!m) return phone.trim();
  const n = m[2].replace(/(\d{2})(?=\d)/g, "$1 ");
  return m[1] ? `+45 ${n}` : n;
}

/** A 360° picture's view width (degrees) per device at zoom 1: a computer a little zoomed out, a phone a little zoomed in. */
export const PANO_HFOV = { desktop: 110, mobile: 80 } as const;
/** The view width for a zoom (1 = the device's normal; over 1 is closer). */
/** Zoomed far out (down to 0.5×), a picture may show up to 150° across - more on a narrow phone, where 120° is still little of it. */
export const panoHfov = (phone: boolean, zoom = 1) => Math.max(30, Math.min(150, (phone ? PANO_HFOV.mobile : PANO_HFOV.desktop) / (zoom || 1)));

/**
 * What the guide's stop button does: its own setting - else back to the
 * aerial photo when the guide only shows points on it (nothing to walk around
 * in), else "Gå selv rundt".
 */
export function guideExit(T: TourConfig, guideId: string | null = null): "self" | "overview" {
  const G = guideSetup(T, guideId);
  if (G?.exit) return G.exit;
  const stops = G?.stops ?? [];
  const onlyPoints = !G?.fromMenu && stops.length > 0 && stops.every((s) => "point" in s || !s.href);
  return onlyPoints && (T.drone || T.map) ? "overview" : "self";
}

/** A link that starts a guided tour: "#rundvisning" (the main one) or "#rundvisning:<id>" (one of `guides`). */
export const GUIDE_HREF = "#rundvisning";
/** The guided tour a link starts: null = the main one, an id = one of `guides`, undefined = not a guide link. */
export function guideOfHref(href: string): string | null | undefined {
  if (href === GUIDE_HREF) return null;
  return href.startsWith(`${GUIDE_HREF}:`) ? href.slice(GUIDE_HREF.length + 1) || null : undefined;
}
/** One guided tour's setup: the main one (null, or an id that isn't there) or one of `guides`. */
export function guideSetup(T: TourConfig, guideId: string | null = null) {
  return (guideId != null ? T.guides?.find((g) => g.id === guideId) : undefined) ?? T.guide;
}
/** Every guided tour with stops: the main one first (id null). Its title: the extra one's own, else "Vis mig rundt". */
export function allGuides(T: TourConfig): { id: string | null; title: string; linkOnly?: true }[] {
  const has = (g: TourConfig["guide"]) => Boolean(g && (g.fromMenu || g.stops.length));
  return [...(has(T.guide) ? [{ id: null, title: "Vis mig rundt" }] : []), ...(T.guides ?? []).filter(has).map((g) => ({ id: g.id, title: g.title, ...(g.linkOnly ? { linkOnly: true as const } : {}) }))];
}
/** The guided tours the visitor can find in the tour - all but those only a link starts (`linkOnly`). */
export const shownGuides = (T: TourConfig) => allGuides(T).filter((g) => !g.linkOnly);

export type GuideStop = { href: string; title: string; text: string; icon?: string; grown?: true; audio?: string; audioText?: string; short?: string; turn?: GuideTurn; turnSpeed?: GuideTurnSpeed; turnMode?: GuideTurnMode; button?: { label: string; href: string }; button2?: { label: string; href: string }; people?: CardPerson[]; images?: string[]; video?: { src: string; poster?: string } };

const sameWords = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
/**
 * The stop's voice: it always plays - a changed text on screen doesn't stop it
 * (the card shows the new words, the voice says what it was made from). Never
 * a Danish voice in another language: localize() drops `audio` there.
 */
export const stopVoice = (s: GuideStop): string | undefined => s.audio || undefined;

/**
 * A stop whose text was changed after its voice was made: the new words become
 * the card's short text, and `text` is again what the voice says - so the
 * setup says plainly what is shown and what is heard. Run when a tour is saved.
 */
export function keepVoiceTexts<C extends TourConfig>(c: C): C {
  const fix = (g: NonNullable<TourConfig["guide"]>) => {
    let changed = false;
    const stops = g.stops.map((s) => {
      if ("point" in s || !s.audio || s.audioText == null || s.short || sameWords(s.audioText, s.text)) return s;
      changed = true;
      return { ...s, short: s.text, text: s.audioText };
    });
    return changed ? { ...g, stops } : g;
  };
  const guide = c.guide ? fix(c.guide) : c.guide;
  const guides = c.guides?.map(fix);
  if (guide === c.guide && (guides ?? []).every((g, i) => g === c.guides![i])) return c;
  return { ...c, guide, ...(guides ? { guides } : {}) };
}

/** The people on the place card at a link's scan point (ss), or the card a picture belongs to - who the visitor meets there - or none. */
export function cardPeopleAt(T: Pick<TourConfig, "placeCards">, href: string): CardPerson[] | undefined {
  // A picture (e.g. a drone photo): the card that belongs to it.
  const picture = imageOfHref(href);
  if (picture) {
    const people = T.placeCards?.find((c) => c.pictures?.includes(picture) && c.people?.length)?.people;
    return people?.length ? people : undefined;
  }
  const ss = Number(new URLSearchParams(href.split("?")[1] ?? "").get("ss"));
  if (!(ss > 0)) return undefined;
  const people = T.placeCards?.find((c) => c.ss.includes(ss) && c.people?.length)?.people;
  return people?.length ? people : undefined;
}

/** A guided tour's stops (the main one, or one of `guides` by id), with a drone point's name and text filled in where a stop borrows them - or one per menu place when it's made from the menu. */
export function guideStops(T: TourConfig, guideId: string | null = null): GuideStop[] {
  const G = guideSetup(T, guideId);
  if (G?.fromMenu) {
    const pick = G.menuPlaces;
    return startPlaces(T)
      .filter((p) => !pick || pick.includes(p.key))
      .map((p) => ({ href: p.href, title: p.name, text: p.group ?? "", turn: G.menuTurns?.[p.key] }));
  }
  return (G?.stops ?? []).flatMap((s) => {
    if (!("point" in s)) return [s.people ? s : { ...s, people: cardPeopleAt(T, s.href) }];
    const p = T.points.find((x) => x.id === s.point);
    // A point without a room is shown on the drone scene / map itself - with its card's photos and film on the guide's card
    // (e.g. the playground's pictures), as its own card would show them.
    const images = (p?.images ?? []).filter((x) => typeof x === "string" && x);
    return p
      ? [{ href: p.tour ?? `#punkt:${p.id}`, title: p.name, text: p.text, turn: s.turn, turnSpeed: s.turnSpeed, turnMode: s.turnMode, ...(p.video?.src ? { video: p.video } : {}), ...(images.length ? { images } : {}) }]
      : [];
  });
}

/**
 * A tour without an aerial photo or map has nowhere for "#luften" to go: such
 * menu items and welcome tiles (e.g. "… fra luften", made by nextviewAI from a
 * template) are left out rather than shown as buttons that do nothing.
 */
/**
 * The address on Google Maps: a search for the place's name AND its address
 * ("Fitness United, Frijsenborgvej 5A, 8240 Risskov") - so Google opens the
 * business itself (opening hours, reviews), not just a pin on the street.
 */
export function mapsSearch(brand: string | undefined, address: string): string {
  const name = brand?.trim();
  const query = name && !address.toLowerCase().includes(name.toLowerCase()) ? `${name}, ${address}` : address;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function withoutDeadAerialLinks<T extends TourConfig>(c: T): T {
  const guides = new Set((c.guides ?? []).map((g) => g.id));
  // A link to something the tour hasn't got (any more) - shown nowhere, so nobody presses a button that does nothing.
  const dead = (href: string) => {
    const h = href.trim();
    if (!c.drone && !c.map && (isDroneHref(h) || h.startsWith("#punkt:"))) return true;
    if (h === "#linjedag" || h.startsWith("#linjedag:")) return !c.lineDays?.lines.length;
    if (h === "#aarshjul") return !c.yearWheel;
    if (h === "#dag") return !c.day;
    if (h === "#spoergsmaal") return !c.faq?.items.some((x) => x.q.trim());
    if (h === "#skema") return !c.schedule;
    if (h === "#vej") return !c.commute;
    if (h === "#mod" || h.startsWith("#mod:")) return !c.team?.people.some((p) => h === "#mod" || h === `#mod:${p.id}`);
    if (h === "#find") return !c.finder;
    if (h === "#live") return !c.live;
    if (h === "#book") return !c.shop?.url;
    if (h === "#hold") return !c.classes?.source;
    if (h.startsWith("#boks:")) return !c.boxes?.some((b) => h === `#boks:${b.id}`);
    if (h === "#rundvisning") return !c.guide?.stops.length && !guides.size;
    if (h.startsWith("#rundvisning:")) return !guides.has(h.slice("#rundvisning:".length));
    return false;
  };
  const deadTile = (t: NonNullable<TourConfig["welcome"]>["tiles"][number]) =>
    ("drone" in t.go && !c.drone && !c.map) || ("href" in t.go && dead(t.go.href)) || ("day" in t.go && !c.day) || ("guide" in t.go && typeof t.go.guide === "string" && !guides.has(t.go.guide));
  const hasDead = c.menu.some((m) => ("items" in m ? m.items.some(([, h]) => dead(h)) : dead(m.href))) || Boolean(c.welcome?.tiles.some(deadTile));
  if (!hasDead) return c;
  const menu = c.menu
    .map((m) => ("items" in m ? { ...m, items: m.items.filter(([, h]) => !dead(h)) } : m))
    .filter((m) => ("items" in m ? m.items.length > 0 : !dead(m.href)));
  return { ...c, menu, ...(c.welcome ? { welcome: { ...c.welcome, tiles: c.welcome.tiles.filter((t) => !deadTile(t)) } } : {}) };
}

export type WelcomeTile = NonNullable<TourConfig["welcome"]>["tiles"][number];

/** The welcome tiles as shown: a tile that is one of the Steder (`place`) gets the place's name, heading, photo and spot - its own only where filled in. */
export function welcomeTiles(T: Pick<TourConfig, "welcome" | "places">): WelcomeTile[] {
  return (T.welcome?.tiles ?? []).map((t) => {
    const p = t.place ? T.places?.find((x) => x.name === t.place) : undefined;
    if (!p) return t;
    const title = t.title || p.name;
    return { ...t, title, kicker: t.kicker || p.kicker || "", image: t.image ?? p.image, go: { room: p.href, name: title } };
  });
}

/**
 * The photos a welcome tile fades between: its own (`image`, then `images`) -
 * or, for a tile to "En linje på" with no photos of its own besides one, the
 * lines' photos (each line's own, else the first of its moments). At most 6.
 */
export function tilePhotos(T: Pick<TourConfig, "lineDays">, t: WelcomeTile): string[] {
  const own = [t.image, ...(t.images ?? [])].filter((x): x is string => Boolean(x));
  const toLines = "href" in t.go && t.go.href.startsWith("#linjedag");
  if (toLines && own.length <= 1 && T.lineDays) {
    const lines = T.lineDays.lines
      .map((l) => l.image || l.day.flatMap((d) => (typeof d === "string" ? [] : (d.images ?? []))).find(Boolean))
      .filter((x): x is string => Boolean(x));
    return [...new Set([...own, ...lines])].slice(0, 6);
  }
  return [...new Set(own)].slice(0, 6);
}

/**
 * Moves a tour's welcome tiles onto its Steder where they are the same spot:
 * a tile going to a place's spot is linked to it, and what it repeats from the
 * place is dropped - so it looks exactly as before, and the place is written
 * once. Run when a tour is saved.
 */
export function linkWelcomeTiles<C extends TourConfig>(c: C): C {
  if (!c.welcome?.tiles.length || !c.places?.length) return c;
  let changed = false;
  const tiles = c.welcome.tiles.map((t) => {
    if (t.place || !("room" in t.go)) return t;
    const href = t.go.room;
    // Only where the tile shows the place's own name - and nothing would appear that the tile left empty (so it looks exactly as before).
    const p = c.places!.find((x) => x.href === href && x.name === t.title && (t.kicker !== "" || !x.kicker) && (t.image !== undefined || !x.image));
    if (!p) return t;
    changed = true;
    const next: WelcomeTile = { ...t, place: p.name, go: { room: p.href, name: t.title || p.name } };
    next.title = "";
    if (next.kicker === (p.kicker ?? "")) next.kicker = "";
    if (next.image === p.image) delete next.image;
    return next;
  });
  return changed ? { ...c, welcome: { ...c.welcome, tiles } } : c;
}
