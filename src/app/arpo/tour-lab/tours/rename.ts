/*
 * A place is called the same everywhere in a tour: its place card, its name in
 * the menu (which is also the name in the middle of the tour - the room chip),
 * the places with photos and the stops of "Vis mig rundt". When a place card is
 * renamed (in the editor or by nextviewAI), the same place gets the new name in
 * those other spots too.
 */
import type { TourConfig } from "./types";

const same = (a: string | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

/** The scan point number (ss) of a link to a place in the tour. */
function ssOf(href: string): number | null {
  const ss = Number(new URLSearchParams(href.split("?")[1] ?? "").get("ss"));
  return Number.isFinite(ss) && ss > 0 ? ss : null;
}

/**
 * Renames the place `from` to `to` in the menu, the places and the guide's stops
 * (changes `d` in place). Also an entry under another name that goes to one of
 * the card's own scan points (`ss`): that's the same place, just named
 * differently before. Returns how many names changed.
 */
export function renamePlace(d: TourConfig, from: string, to: string, ss: number[] = []): number {
  const name = to.trim();
  if (!name || same(from, name)) return 0;
  const hit = (label: string | undefined, href: string | undefined) => !same(label, name) && (same(label, from) || (href != null && ss.includes(ssOf(href) ?? -1)));
  let n = 0;
  for (const m of d.menu) {
    if ("items" in m) {
      m.items.forEach((item, i) => {
        if (hit(item[0], item[1])) {
          m.items[i] = [name, item[1]];
          n++;
        }
      });
    } else if (hit(m.title, m.href)) {
      m.title = name;
      n++;
    }
  }
  for (const p of d.places ?? []) {
    if (hit(p.name, p.href)) {
      p.name = name;
      n++;
    }
  }
  for (const g of [d.guide, ...(d.guides ?? [])]) {
    for (const s of g?.stops ?? []) {
      // Only by name: a stop's title can say more than the place's name ("Kantinen, hvor alle spiser").
      if ("title" in s && same(s.title, from)) {
        s.title = name;
        n++;
      }
    }
  }
  return n;
}

/** The place cards renamed between `before` and `after` - each one renamed everywhere else in `after` too. */
export function syncRenamedCards(before: TourConfig, after: TourConfig): number {
  let n = 0;
  (after.placeCards ?? []).forEach((card, i) => {
    const old = before.placeCards?.[i];
    if (!old || !old.title?.trim() || !card.title?.trim() || same(old.title, card.title)) return;
    // Still the same card (the same spot) - not a card list that was reordered.
    if (!old.ss.some((s) => card.ss.includes(s))) return;
    n += renamePlace(after, old.title, card.title, card.ss);
  });
  return n;
}
