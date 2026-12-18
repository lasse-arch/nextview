/*
 * Screen recordings of real tours (Lasse's, December 2026), cut to the part that shows the product: per place on
 * nextview360.dk the film (site-engine/sites/nextview360/public/anim/film/<id>.mp4, 720x1280, muted; short freezes in the phone recording are blended over), its first picture,
 * its length, and the marks - when a finger presses where (x, y in % of the screen) and when the line under the phone
 * changes. The Fun Art event count is blurred in the film (a live number that goes stale).
 * Laid on by the own patch "forside-optagelser-2026-12" (own-patch.ts) as item.reel.
 */

export type Reel = { src: string; poster: string; dur: number; marks: { t: number; x?: number; y?: number; caption?: string }[] };

export const REELS: Record<string, Reel> = {
  "scene-ga-rundt": { src: "/site/anim/film/scene-ga-rundt.mp4", poster: "/site/anim/film/scene-ga-rundt.webp", dur: 22.4, marks: [
    {"t": 0, "caption": "Velkomsten viser de vigtigste steder"},
    {"t": 2.4, "x": 22, "y": 36},
    {"t": 3.0, "caption": "Gå selv rundt, som var I der"},
    {"t": 17.8, "caption": "Et infokort fortæller om rummet"},
  ] },
  "scene-videre": { src: "/site/anim/film/scene-videre.mp4", poster: "/site/anim/film/scene-videre.webp", dur: 8.8, marks: [
    {"t": 0, "caption": "Book en rundvisning fra touren"},
    {"t": 1.4, "x": 35.4, "y": 3.5},
    {"t": 2.0, "caption": "Skolens egen side åbner i touren"},
    {"t": 4.2, "caption": "Tilmeld jer åbent hus"},
    {"t": 7.25, "x": 77, "y": 50},
    {"t": 7.4, "caption": "Skolen får henvendelsen med det samme"},
  ] },
  "fane-skoler": { src: "/site/anim/film/fane-skoler.mp4", poster: "/site/anim/film/fane-skoler.webp", dur: 23.8, marks: [
    {"t": 0, "caption": "Skolen fra luften"},
    {"t": 4.0, "caption": "Tryk på et sted på kortet"},
    {"t": 4.6, "x": 39, "y": 45},
    {"t": 12.8, "caption": "Gå direkte ind i rummet"},
    {"t": 14.2, "x": 50, "y": 95.5},
    {"t": 15.2, "caption": "Inde på et 4-mandsværelse"},
  ] },
  "fane-special": { src: "/site/anim/film/fane-special.mp4", poster: "/site/anim/film/fane-special.webp", dur: 11.4, marks: [
    {"t": 0, "caption": "Velkomsten på Tolne"},
    {"t": 1.5, "x": 50, "y": 53},
    {"t": 2.2, "caption": "Touren viser vej"},
    {"t": 5.2, "x": 85, "y": 5.5},
    {"t": 6.2, "caption": "Sådan ser en dag ud"},
    {"t": 7.2, "x": 50, "y": 27.4},
    {"t": 8.0, "caption": "Dagen time for time"},
    {"t": 9.65, "x": 83, "y": 33.5},
    {"t": 9.85, "caption": "Morgenmad i spisesalen"},
  ] },
  "fane-oplevelse": { src: "/site/anim/film/fane-oplevelse.mp4", poster: "/site/anim/film/fane-oplevelse.webp", dur: 21.5, marks: [
    {"t": 0, "caption": "Fun Art fra luften"},
    {"t": 0.5, "x": 89, "y": 3.6},
    {"t": 1.2, "caption": "Menuen samler det hele"},
    {"t": 2.9, "x": 30, "y": 54.1},
    {"t": 4.3, "x": 15, "y": 59},
    {"t": 4.9, "caption": "Minigolf"},
    {"t": 19.6, "caption": "Din dag venter"},
  ] },
  "fane-camping": { src: "/site/anim/film/fane-camping.mp4", poster: "/site/anim/film/fane-camping.webp", dur: 31.4, marks: [
    {"t": 0, "caption": "Nibe Camping fra luften"},
    {"t": 1.0, "caption": "Vælg ankomst og afrejse"},
    {"t": 2.0, "x": 19.6, "y": 84.7},
    {"t": 3.4, "x": 47, "y": 61},
    {"t": 4.6, "x": 80, "y": 80},
    {"t": 5.5, "x": 45, "y": 84.7},
    {"t": 6.65, "x": 71, "y": 61},
    {"t": 6.95, "x": 80, "y": 80},
    {"t": 8.0, "x": 73, "y": 87},
    {"t": 8.5, "caption": "Ledige pladser vises på kortet"},
    {"t": 19.0, "x": 88, "y": 3.6},
    {"t": 20.2, "caption": "Touren på flere sprog"},
    {"t": 22.6, "x": 38, "y": 20.1},
    {"t": 24.5, "x": 62, "y": 20.1},
    {"t": 25.6, "x": 85, "y": 20.1},
  ] },
  "fane-erhverv": { src: "/site/anim/film/fane-erhverv.mp4", poster: "/site/anim/film/fane-erhverv.webp", dur: 28.1, marks: [
    {"t": 0, "caption": "Vælg størrelse og se, hvad der er ledigt"},
    {"t": 3.4, "x": 28, "y": 84.5},
    {"t": 12.3, "x": 50, "y": 95.5},
    {"t": 12.8, "caption": "Book direkte på jeres egen side"},
    {"t": 15.2, "caption": "Velkomsten hos Decoflame"},
    {"t": 17.4, "x": 73, "y": 39},
    {"t": 18.6, "caption": "Gå rundt i showroomet"},
    {"t": 26.5, "caption": "Tryk på et produkt for mere"},
  ] },
};
