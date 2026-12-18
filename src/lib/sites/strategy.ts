/*
 * A site's strategy: what it must do before anyone talks about how it looks.
 * Filled in as the first stage of the Website-builder's flow and saved on the
 * Site (not in the engine's content). The særpræg checks (distinct.ts) hold
 * the content up against it: the main action must be there, what sets the
 * customer apart must be on the front page, the words they don't want must
 * not be. Shared by the editor (client) and the server, which normalizes
 * whatever it gets before saving.
 */

import { EMPTY_ONBOARDING, onboardingOf, type Onboarding } from "./profiles";
import { EMPTY_MIX, type MixSources } from "./inspiration";

export const MAIN_ACTIONS = [
  ["ring", "Ringe"],
  ["formular", "Skrive (formular)"],
  ["book", "Booke"],
  ["koeb", "Købe"],
  ["tilmeld", "Tilmelde sig"],
  ["besoeg", "Komme forbi"],
] as const;
export type MainAction = (typeof MAIN_ACTIONS)[number][0];

/**
 * What the visitor should do, in words: the strategy's own words ("komme forbi og spise", "se touren og ringe"), else
 * the quick choice's label - "" when neither is there. What nextviewAI, the brief and the ads are told.
 */
export function actionText(s: Pick<Strategy, "visitorAction" | "mainAction">): string {
  return s.visitorAction.trim() || (MAIN_ACTIONS.find(([k]) => k === s.mainAction)?.[1] ?? "");
}

/** What the engine can do today - the site's strategy picks among these. */
export const MODULES = [
  ["kontakt", "Kontaktformular", "Henvendelser lander i Arpo under Henvendelser"],
  ["ring", "Ring-knap på mobil", "Fast knap i bunden af skærmen på telefoner"],
  ["team", "Medarbejdere", "Rigtige personer med foto, rolle og direkte telefon"],
  ["priser", "Priser", "Pakker med pris, indhold og knap"],
  ["faq", "Spørgsmål og svar", "Også som svar, Google og AI kan citere"],
  ["nyheder", "Nyheder", "Liste eller kort med dato"],
  ["tilmeld", "Tilmelding", "Fx venteliste eller nyhedsbrev"],
  ["booking", "Booking", "Det, der kan bookes, og en knap til kundens bookingsystem"],
  ["job", "Jobopslag", "Ledige stillinger, også på Google Jobs"],
  ["trin", "Sådan foregår det", "Trin for trin"],
  ["fakta", "Tal og fakta", "Kun tal, der er sande og kan dokumenteres"],
  ["maaling", "Cookiefri besøgstal", "Side og dag, intet om den besøgende"],
  ["sporing", "Google/Meta-sporing", "Kun efter samtykke"],
  ["seo", "Google og AI-svar", "Sitemap, llms.txt og struktureret data er altid med"],
] as const;
export type ModuleId = (typeof MODULES)[number][0];

/** Checks only a person can do - the strongest ones against a generic site. */
export const MANUAL_CHECKS = [
  ["bytte", "Byttetesten: kan en konkurrent sætte sit navn på forsiden, uden at andet skal ændres? (Svaret skal være nej)"],
  ["billede", "Der er mindst ét billede, kun denne kunde kunne have (deres sted, folk, ting)"],
  ["stemme", "Teksterne lyder som kunden, når de selv forklarer det - ikke som en brochure"],
  ["modigt", "Designet har én bevidst ting, der skiller sig ud (en farve, en skrift, et layout)"],
  ["kunden", "Kunden har set siden og genkender sig selv i den"],
  ["handling", "Man kan nemt gøre det, vi skrev, den besøgende helst skal (det behøver ikke være en knap - fx touren eller et galleri)"],
] as const;
export type ManualCheck = (typeof MANUAL_CHECKS)[number][0];

/** An ad campaign (Annoncer, [id]/ads-panel.tsx): where it runs, the page it sends to and its campaign tag in the links. */
export type Campaign = {
  id: string;
  name: string;
  channel: "google" | "meta" | "linkedin" | "andet";
  page: string;
  tag: string;
  start: string;
  budget: string;
  note: string;
  /** Where in the funnel: kold (new people), varm (have shown interest), retarget (visited the site and said yes to cookies). */
  stage: AdStage | "";
  /** Who sees the ads: place, age, interests, search words or the retargeting audience. */
  audience: string;
  /** Headlines (Google: up to 15, 30 characters; Meta: 40; LinkedIn: 70). */
  headlines: string[];
  /** Body texts (Google descriptions: 90 characters; Meta primary text; LinkedIn intro). */
  texts: string[];
  /** What the picture or film shows (the brief for whoever makes it). */
  visual: string;
  /** Google: search words to buy, and words the ads must never show for. */
  keywords: string[];
  negatives: string[];
  /** What to set in the ad account (bidding, location, placements, budget), one per line - from the ad playbook. */
  settings: string[];
  /** The ads to make: format and idea, one per line (e.g. "Reel 9:16, 10 sek: ..."). */
  materials: string[];
  /** A landing page nextviewAI recommends building for the campaign ("kampagne-slug"), "" = the page above is right. */
  landing: string;
  /** The customer's tour as the landing page (its slug): the ad's link goes straight into the tour, "" = the page above. */
  tour: string;
  /** The ad's link opens the site's helper (#hjaelper) on the page - for people who'd rather ask than fill a form. */
  helper: boolean;
  /** Meta: the daily budget in whole kroner for the ad set Arpo creates (0 = not set). */
  metaDaily: number;
  /** Meta: what Arpo has created in the ad account (ids, "" = not yet). Always created paused. */
  meta: MetaIds;
  /**
   * Meta: the ads themselves - per audience (group) 3-5 angles, each with its picture or film. Arpo uploads the media
   * and creates one ad set per group (Advantage+ audience and placements) and one ad per angle, all paused.
   */
  ads: AdItem[];
};
/** One ad (an angle) for one audience: the text, what the picture or film shows, and the media once uploaded. */
export type AdItem = {
  id: string; group: string; headline: string; text: string; visual: string; media: string; kind: "billede" | "film" | "";
  /** Left out when the campaign goes to Meta (the team unticked it). Ads without a picture or film are always left out. */
  skip?: boolean;
};
/** The ads of a campaign that go to Meta: ticked, written and with their picture or film. */
export const adsForMeta = (c: { ads: AdItem[] }) => c.ads.filter((a) => !a.skip && a.media && a.group && a.headline.trim() && a.text.trim());
/**
 * What Arpo has created in Meta. adsets: group -> ad set id; ads: AdItem id -> ad id; media: the media's address ->
 * Meta's image hash or "v:<video id>". status: what Arpo last set it to; log: who turned it on or off, and when.
 */
export type MetaIds = { campaign: string; adset: string; ad: string; at: string; kind: "trafik" | "leads" | ""; adsets: Record<string, string>; ads: Record<string, string>; media: Record<string, string>; status: "PAUSED" | "ACTIVE" | ""; log: { at: string; who: string; what: string }[]; schedule: MetaSchedule | null };
/** Planlæg: when Meta starts (Danish time) and stops (the end of that day, "" = runs until paused), and the most it may spend in all (0 = no cap). Written by metaSchedule only. */
export type MetaSchedule = { start: string; end: string; max: number };
export const EMPTY_META_IDS: MetaIds = { campaign: "", adset: "", ad: "", at: "", kind: "", adsets: {}, ads: {}, media: {}, status: "", log: [], schedule: null };
const metaIdOf = (v: unknown) => (typeof v === "string" && /^\d{5,25}$/.test(v) ? v : "");
const idMap = (v: unknown, key: RegExp, val: RegExp, n: number): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, n)) if (key.test(k) && typeof x === "string" && val.test(x)) out[k] = x;
  return out;
};
const scheduleOf = (v: unknown): MetaSchedule | null => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o || typeof o.start !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(o.start)) return null;
  return { start: o.start, end: typeof o.end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.end) ? o.end : "", max: typeof o.max === "number" && Number.isFinite(o.max) ? Math.min(Math.max(Math.round(o.max), 0), 10_000_000) : 0 };
};
const metaIdsOf = (v: unknown): MetaIds => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    campaign: metaIdOf(o.campaign),
    adset: metaIdOf(o.adset),
    ad: metaIdOf(o.ad),
    at: typeof o.at === "string" ? o.at.slice(0, 30) : "",
    kind: o.kind === "leads" || o.kind === "trafik" ? o.kind : "",
    adsets: idMap(o.adsets, /^[\s\S]{1,60}$/, /^\d{5,25}$/, 10),
    ads: idMap(o.ads, /^[a-z0-9]{4,20}$/, /^\d{5,25}$/, 40),
    media: idMap(o.media, /^[\s\S]{1,400}$/, /^(v:\d{5,25}|[a-f0-9]{16,64})$/, 40),
    status: o.status === "ACTIVE" || o.status === "PAUSED" ? o.status : "",
    schedule: scheduleOf(o.schedule),
    log: (Array.isArray(o.log) ? o.log : []).slice(-30).flatMap((x) => (x && typeof x === "object" ? [{ at: str((x as Record<string, unknown>).at, 30), who: str((x as Record<string, unknown>).who, 80), what: str((x as Record<string, unknown>).what, 120) }] : [])),
  };
};
const MEDIA = /^(\/site\/[A-Za-z0-9._\/-]{1,200}|https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[A-Za-z0-9._\/-]{1,300}\.mp4)$/;
const adItemsOf = (v: unknown): AdItem[] =>
  (Array.isArray(v) ? v : []).slice(0, 15).flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const a = x as Record<string, unknown>;
    const media = typeof a.media === "string" && MEDIA.test(a.media) ? a.media : "";
    return [{
      id: typeof a.id === "string" && /^[a-z0-9]{4,20}$/.test(a.id) ? a.id : Math.random().toString(36).slice(2, 10),
      group: str(a.group, 60).trim(),
      headline: str(a.headline, 90),
      text: str(a.text, 600),
      visual: str(a.visual, 400),
      media,
      kind: media ? (media.endsWith(".mp4") ? ("film" as const) : ("billede" as const)) : ("" as const),
      ...(a.skip === true ? { skip: true } : {}),
    }];
  });
export const AD_STAGES = [["kold", "Nye folk"], ["varm", "Har vist interesse"], ["retarget", "Har været på siden"]] as const;
export type AdStage = (typeof AD_STAGES)[number][0];
/** Character limits per channel: [headline, text]. */
export const AD_LIMITS: Record<Campaign["channel"], [number, number]> = { google: [30, 90], meta: [40, 500], linkedin: [70, 600], andet: [90, 600] };

/** nextviewAI's ad plan (Annoncer): the red thread every ad follows, and how the campaigns work together. */
export type AdPlan = { thread: string; funnel: string; retarget: string; measure: string; asks: string[]; at: string };
const EMPTY_AD_PLAN: AdPlan = { thread: "", funnel: "", retarget: "", measure: "", asks: [], at: "" };
export const CHANNELS_AD = [["google", "Google Ads"], ["meta", "Meta (Facebook og Instagram)"], ["linkedin", "LinkedIn"], ["andet", "Andet"]] as const;

const campaignsOf = (v: unknown): Campaign[] =>
  (Array.isArray(v) ? v : [])
    .slice(0, 40)
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((c) => ({
      id: typeof c.id === "string" && /^[a-z0-9]{4,20}$/.test(c.id) ? c.id : Math.random().toString(36).slice(2, 10),
      name: str(c.name, 80),
      channel: (["google", "meta", "linkedin", "andet"] as const).find((k) => k === c.channel) ?? "andet",
      page: typeof c.page === "string" && /^\/[^\s]{0,200}$/.test(c.page) && !c.page.startsWith("//") ? c.page : "/",
      tag: typeof c.tag === "string" ? c.tag.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60) : "",
      start: typeof c.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.start) ? c.start : "",
      budget: str(c.budget, 80),
      note: str(c.note, 400),
      stage: (["kold", "varm", "retarget"] as const).find((k) => k === c.stage) ?? "",
      audience: str(c.audience, 600),
      headlines: list(c.headlines, 15, 90),
      texts: list(c.texts, 5, 600),
      visual: str(c.visual, 600),
      keywords: list(c.keywords, 40, 80),
      negatives: list(c.negatives, 40, 80),
      settings: list(c.settings, 15, 300),
      materials: list(c.materials, 10, 400),
      landing: typeof c.landing === "string" ? c.landing.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60) : "",
      tour: typeof c.tour === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(c.tour) ? c.tour : "",
      helper: c.helper === true,
      metaDaily: typeof c.metaDaily === "number" && Number.isFinite(c.metaDaily) ? Math.min(Math.max(Math.round(c.metaDaily), 0), 20000) : 0,
      meta: metaIdsOf(c.meta),
      ads: adItemsOf(c.ads),
    }));

const adPlanOf = (v: unknown): AdPlan => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { thread: str(o.thread, 600), funnel: str(o.funnel, 1500), retarget: str(o.retarget, 1000), measure: str(o.measure, 1000), asks: list(o.asks, 10, 300), at: typeof o.at === "string" ? o.at.slice(0, 30) : "" };
};

export type Strategy = {
  /** What the site must achieve for the customer - measurable if possible. */
  goal: string;
  /** Who it is for, and what they come looking for. */
  audience: string;
  /** What the visitor should do above all, in the team's own words - it doesn't have to be a button ("komme forbi og spise"). */
  visitorAction: string;
  /** A quick choice (optional): when set, the check looks for it on the site (a phone, a form, a sign-up). */
  mainAction: MainAction | "";
  /** The number, the address or what the button says. */
  mainActionNote: string;
  /** What sets them apart - true, concrete things (one per line). */
  special: string[];
  /** Proof: customers, numbers, awards, reviews. */
  proof: string;
  /** How they talk: words they use themselves. */
  voice: string;
  /** Words and things the customer does not want on the site. */
  avoid: string[];
  /** The customer's own colours (#rrggbb). */
  brandColors: string[];
  /** Sites they like, and why. */
  references: string;
  /** Who they must stand apart from. */
  competitors: string;
  /** What their customers search for. */
  keywords: string[];
  /** Have we got our own pictures? Nextview can film and photograph. */
  ownImages: "ja" | "delvis" | "nej" | "";
  modules: ModuleId[];
  /** What the site should do that the engine can't yet - goes on the list. */
  wishes: string;
  review: Partial<Record<ManualCheck, boolean>>;
  /** Særpræg warnings (yellow only) the team looked at and keeps as they are ("Det er fint") - findingKey() in distinct.ts. */
  fine: string[];
  /** Own patches from development (nextview360.dk) the team chose not to lay on ("Spring over") - their tags. */
  skippedPatches: string[];
  /** The branch profile the site started from (SiteProfile.key), "" = none. */
  profile: string;
  /** Kundeopstart: the meeting, the checklist and the customer's approvals (lib/sites/profiles.ts). */
  onboarding: Onboarding;
  /** The design brief's own part (the rest of the one-page brief comes from the strategy above) - lib/sites/design.ts. */
  brief: DesignBrief;
  /** Inspiration: which site the structure, the design and the tone were taken from (hosts) - lib/sites/inspiration.ts. */
  mix: MixSources;
  /** SEO-overvågning: the questions AI answers are asked each week, and the competitors (hosts) we measure against - lib/sites/seo-watch.ts. */
  watch: WatchSettings;
  /** Annoncer: the site's ad campaigns, with the tag their links carry (utm_campaign) so the leads they bring are counted. */
  campaigns: Campaign[];
  adPlan: AdPlan;
  /** Meta: the ad account the site's Meta campaigns are created in (the digits of act_…), "" = none. */
  metaAccount: string;
  /** Meta: the Facebook page the ads are shown from (its id) - without it Arpo creates the campaign and ad set only. */
  metaPage: string;
  /** Meta: the Instagram account the ads are shown from (its id), "" = Meta uses the Facebook page's own Instagram look. */
  metaInstagram: string;
  /** Landingssider: who "Bliv ringet op" names and rings (a name from the site's team blocks), "" = nextviewAI picks. */
  landingCaller: string;
  /**
   * Annoncer's work in progress, saved with the strategy so nothing is lost when the page closes: nextviewAI's plan
   * not yet taken, the clips found and their settings, a suggestion for an ad, where the team was. Plain JSON per key,
   * read defensively by the panel (lib: app/arpo/hjemmesider/[id]/ad-work.ts).
   */
  adWork: Record<string, unknown>;
  /** Annoncer's clip tool: the film the ads are cut from (e.g. the hero film), and what is said in it, word by word. */
  adFilm: AdFilm | null;
};
/** words: [word, start, end] in seconds. */
export type AdFilm = { src: string; name: string; duration: number; words: [string, number, number][]; at: string };
const adFilmOf = (v: unknown): AdFilm | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.src !== "string" || !MEDIA.test(o.src)) return null;
  const words = (Array.isArray(o.words) ? o.words : []).slice(0, 8000).flatMap((w) => (Array.isArray(w) && typeof w[0] === "string" && Number.isFinite(w[1]) && Number.isFinite(w[2]) ? [[String(w[0]).slice(0, 60), Number(w[1]), Number(w[2])] as [string, number, number]] : []));
  return { src: o.src, name: str(o.name, 120), duration: Number.isFinite(o.duration) ? Math.max(0, Math.min(36000, Number(o.duration))) : 0, words, at: str(o.at, 30) };
};

export type WatchSettings = {
  /** Asked as real people would ask an AI assistant; empty = the SEO agent writes them from the search words. */
  questions: string[];
  /** Competitors' addresses (host names, e.g. "firma.dk"). */
  rivals: string[];
};

export type DesignBrief = {
  /** Three words the site must feel like ("rolig, ærlig, lokal"). */
  feel: string;
  /** What must be used: logo, colours, typeface, pictures. */
  must: string;
  /** What it must not look like. */
  never: string;
  /** When the design must be approved (yyyy-mm-dd). */
  deadline: string;
};

export const EMPTY_STRATEGY: Strategy = {
  goal: "",
  audience: "",
  visitorAction: "",
  mainAction: "",
  mainActionNote: "",
  special: [],
  proof: "",
  voice: "",
  avoid: [],
  brandColors: [],
  references: "",
  competitors: "",
  keywords: [],
  ownImages: "",
  modules: [],
  wishes: "",
  review: {},
  fine: [],
  skippedPatches: [],
  profile: "",
  onboarding: EMPTY_ONBOARDING,
  brief: { feel: "", must: "", never: "", deadline: "" },
  mix: EMPTY_MIX,
  watch: { questions: [], rivals: [] },
  campaigns: [],
  adPlan: EMPTY_AD_PLAN,
  metaAccount: "",
  metaPage: "",
  metaInstagram: "",
  landingCaller: "",
  adWork: {},
  adFilm: null,
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown, max: number, each: number, ok: (s: string) => boolean = () => true) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, each)).filter(ok).slice(0, max) : [];
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | "" => (allowed.includes(v as T) ? (v as T) : "");

/** Anything into a Strategy: unknown keys dropped, lengths capped - it is saved as it comes back. */
export function strategyOf(raw: unknown): Strategy {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const review = o.review && typeof o.review === "object" ? (o.review as Record<string, unknown>) : {};
  return {
    goal: str(o.goal, 600),
    audience: str(o.audience, 600),
    visitorAction: str(o.visitorAction, 300),
    mainAction: oneOf(o.mainAction, MAIN_ACTIONS.map(([k]) => k)),
    mainActionNote: str(o.mainActionNote, 200),
    special: list(o.special, 12, 200),
    proof: str(o.proof, 1000),
    voice: str(o.voice, 600),
    avoid: list(o.avoid, 30, 60),
    brandColors: list(o.brandColors, 4, 7, (s) => /^#[0-9a-f]{6}$/i.test(s)),
    references: str(o.references, 1000),
    competitors: str(o.competitors, 1000),
    keywords: list(o.keywords, 20, 60),
    ownImages: oneOf(o.ownImages, ["ja", "delvis", "nej"] as const),
    modules: list(o.modules, MODULES.length, 20, (s) => MODULES.some(([k]) => k === s)) as ModuleId[],
    wishes: str(o.wishes, 1000),
    review: Object.fromEntries(MANUAL_CHECKS.filter(([k]) => review[k] === true).map(([k]) => [k, true])),
    fine: list(o.fine, 300, 400),
    skippedPatches: list(o.skippedPatches, 200, 60),
    profile: typeof o.profile === "string" && /^[a-z0-9-]{1,40}$/.test(o.profile) ? o.profile : "",
    onboarding: onboardingOf(o.onboarding),
    brief: briefOf(o.brief),
    mix: mixOf(o.mix),
    watch: watchOf(o.watch),
    campaigns: campaignsOf(o.campaigns),
    adFilm: adFilmOf(o.adFilm),
    adPlan: adPlanOf(o.adPlan),
    metaAccount: typeof o.metaAccount === "string" ? o.metaAccount.replace(/^act_/, "").replace(/\D/g, "").slice(0, 25) : "",
    metaPage: typeof o.metaPage === "string" ? o.metaPage.replace(/\D/g, "").slice(0, 25) : "",
    metaInstagram: typeof o.metaInstagram === "string" ? o.metaInstagram.replace(/\D/g, "").slice(0, 25) : "",
    landingCaller: str(o.landingCaller, 80),
    adWork: adWorkOf(o.adWork),
  };
}

/** Work in progress: at most 60 keys like "plan" or "clips:abc123", each at most 80 kB of JSON, 400 kB in all. */
function adWorkOf(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, unknown> = {};
  let size = 0;
  for (const [k, x] of Object.entries(v).slice(0, 60)) {
    if (!/^[a-z]{1,20}(:[a-z0-9]{1,24})?$/.test(k) || x === undefined || x === null) continue;
    let json: string;
    try {
      json = JSON.stringify(x);
    } catch {
      continue;
    }
    if (json.length > 80_000 || size + json.length > 400_000) continue;
    size += json.length;
    out[k] = JSON.parse(json);
  }
  return out;
}

function watchOf(raw: unknown): WatchSettings {
  const w = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const host = (v: string) => v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  return {
    questions: list(w.questions, 8, 200).map((q) => q.trim()).filter(Boolean),
    rivals: list(w.rivals, 8, 120)
      .map(host)
      .filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h)),
  };
}

function mixOf(raw: unknown): MixSources {
  const m = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const host = (v: unknown) => (typeof v === "string" && /^[a-z0-9.-]{1,120}$/i.test(v) ? v : "");
  return { structure: host(m.structure), design: host(m.design), tone: host(m.tone) };
}

function briefOf(raw: unknown): DesignBrief {
  const b = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { feel: str(b.feel, 120), must: str(b.must, 800), never: str(b.never, 800), deadline: typeof b.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.deadline) ? b.deadline : "" };
}

/** The strategy's must-haves, missing ones named. */
export function strategyGaps(s: Strategy): string[] {
  return [
    !s.goal.trim() && "målet",
    !s.audience.trim() && "målgruppen",
    !s.mainAction && !s.visitorAction.trim() && "hvad den besøgende skal gøre",
    !s.special.some((x) => x.trim()) && "hvad der gør dem særlige",
  ].filter((x): x is string => Boolean(x));
}
