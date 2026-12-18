"use client";

import { DatesEditor } from "./dates-editor";
import { PeopleEditor } from "./people-editor";
import { ClassesEditor, EventsEditor, ShopTourEditor } from "./events-editor";
import { InsightsPanel, LooksPanel } from "./insights";
import { HeatmapPanel } from "./heatmap";
import { LanguagesPanel } from "./languages";
import { tourUrl } from "@/lib/public-urls";
import { droneHref, droneViewsOfHref, formatPhone, IMAGE_HREF, imageOfHref, isDroneHref, isPlaceHref, pointOfHref } from "../../tours/places";
import { tourConfigProblem } from "@/lib/tour-validate";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Component, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { detachToursFromMpskins, logTourWork, renameTourSlug, restoreTourVersion, saveTour, saveTourDraft, searchDeals, setTourDeal } from "@/lib/actions/tours";
import { SOCIALS } from "../../tours/social";
import { guideStops } from "../guide";
import { addTourAiMemory, askClaudeForTour, measureTourLogo, suggestTourFilter, type ChatTurn, type MemoryNote } from "@/lib/actions/tour-ai";
import type { FindStepAside, MenuEntry, SideCta, TourConfig } from "../../tours/types";
import { sideCtas } from "../../tours/types";
import type { TourStats } from "@/lib/tour-stats";
import type { ReportShare } from "@/lib/tour-share";
import { CardsEditor, DroneViewPicker, GuideEditor, PhotoPicker, StartEditor, TagsEditor, ViewFromPreview } from "./content";
import { ResultsPanel } from "./results";
import { LayoutEditor } from "./layout-editor";
import { ScanPointsEditor, ScanRoomsEditor } from "./scanpoints";
import { DeleteTour } from "./delete-tour";
import { RestartTour } from "./restart-tour";
import { LiveDataEditor } from "./live";
import type { ScanMap } from "@/lib/matterport-graph";
import { EconomyPanel, type TourEconomy } from "./economy";
import { AssignmentGroup, type Assignment } from "./assignment";
import { DEFAULT_EMBED, SharePanel, SitePreview, type EmbedSize } from "./share";
import { AskAiContext, Choice, Field, FilesContext, Group, Icon, input, logoTone, outsideFiles, PanoZoom, shrinkPhoto, Toggle, UploadButton, uploadToTour, withProtocol, type PreviewApi } from "./ui";
import { cleanFaviconAction, fetchSiteFavicon, hostTourFiles } from "@/lib/actions/tour-files";
import { placeLogo, type LogoFix } from "../../tours/logo-place";
import { AiMemoryPanel } from "./memory";
import { WeatherEditor } from "./weather-editor";
import { StagingEditor } from "./staging-editor";
import { publishNow } from "@/lib/actions/tour-publish";
import { CLOUDFLARE_TOUR_ORIGIN } from "@/lib/public-urls";
import { LineDayEditor } from "./line-day-editor";
import { ScheduleEditor } from "./schedule-editor";
import { FinderEditor } from "./finder-editor";
import { MapEditor } from "./map-editor";
import { FeedbackPanel } from "./feedback-panel";
import { LinkInput, LinkOpenContext, LinksOpenEditor } from "./links-open";
import { CommuteEditor } from "./commute-editor";
import { BoxesEditor } from "./boxes-editor";
import { InviteEditor } from "./invite-editor";
import { AiImageButton } from "./ai-image";
import { matchTargets, mentionAt, MentionList, tourTargets, type Target } from "./mentions";
import { deleteStoryImages } from "@/lib/actions/tour-lab";
import { suggestSiteLook } from "@/lib/actions/tour-ai";

/** The situations Find vej can step aside for (wayfinding.stepAside). None = it always stays - but never over a story playing (always hidden then). */
const FIND_ASIDE: [FindStepAside, string][] = [
  ["cards", "stedkort"],
  ["nudge", "\"Din plads venter\""],
  ["arrived", "\"Du er fremme\""],
];

/** A zoom level in words, for the Zoom sliders (1 = Matterport's normal view). */
const zoomLabel = (z: number) => (Math.abs(z - 1) < 0.01 ? "normal" : z < 1 ? `zoomet ud (${Math.round(z * 100)} %)` : `zoomet ind (${Math.round(z * 100)} %)`);

type Version = { id: string; note: string | null; by: string | null; at: string };
type Tab = "personer" | "layout" | "sprog" | "claude" | "live" | "scan" | "okonomi" | "resultater" | "del" | "tags" | "staging" | "linjedag" | "skema" | "start" | "rundvisning" | "kort" | "kortet" | "feedback" | "generelt" | "design" | "menu" | "funktioner" | "links" | "datoer" | "avanceret" | "versioner";

/** Claude's mark: a small sunburst. */
const NO_TABS: Tab[] = [];
/** Left out for those who may not see the company's numbers. */
const NUMBERS_TABS: Tab[] = ["okonomi"];
const SPARK = '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3.5 3.5M14.9 14.9l3.5 3.5M5.6 18.4l3.5-3.5M14.9 9.1l3.5-3.5"/>';

/**
 * The sections (each with a small SF Symbols-like icon), in the order a tour is made: the basics (who, how it looks,
 * the scan points), the tour itself (start, menu, overview, guide), what's in
 * it, the settings - and at the end, the customer's review, publishing and
 * the results.
 */
const TABS: [Tab, string, string, string?][] = [
  ["claude", "nextviewAI", SPARK],
  ["generelt", "Generelt", '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>', "1 · Grundlag"],
  ["design", "Design", '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 21 9.7C21 5.9 17 3 12 3z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15.5" cy="8" r="1"/>'],
  ["scan", "Scanpunkter", '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="17" cy="18" r="2"/><path d="M8 6.5l8 1M7 8l1.5 7M11 17h4"/>'],
  ["layout", "Layout", '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>', "2 · Touren"],
  ["start", "Start", '<path d="M5 4v16M5 5h11l-2 4 2 4H5"/>'],
  ["menu", "Menu", '<path d="M4 6h16M4 12h16M4 18h10"/>'],
  ["kortet", "Luftfoto og kort", '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'],
  ["rundvisning", "Vis mig rundt", '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/>'],
  ["kort", "Stedkort", '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 10h8M8 14h5"/>', "3 · Indhold"],
  ["personer", "Personer", '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.5-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c2.7 0 4.8 1.6 5.5 4.5"/>'],
  ["tags", "Tags", '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>'],
  ["linjedag", "En linje på", '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>'],
  ["skema", "Byg dit skema", '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M9 9v12M15 9v12M8 2v4M16 2v4"/>'],
  ["staging", "Virtual staging", '<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M8 21h8M12 17v4M10 9l4 2-4 2z"/>'],
  ["live", "Live data", '<path d="M3 12h4l3-8 4 16 3-8h4"/>'],
  ["links", "Knapper og kontakt", '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'],
  ["datoer", "Datoer", '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
  ["funktioner", "Funktioner", '<path d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.4 7.2 18l.9-5.4L4.2 8.7l5.4-.8z"/>', "4 · Indstillinger"],
  ["sprog", "Sprog", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  ["feedback", "Gennemgang", '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>', "5 · Aflevering"],
  ["del", "Del og udgiv", '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'],
  ["resultater", "Resultater", '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
  ["okonomi", "Tid og pris", '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5a2.5 2 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2a2.5 2 0 0 1-2.5-1.5M12 6.5v1.5M12 16v1.5"/>', "Mere"],
  ["versioner", "Versioner", '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  ["avanceret", "Avanceret", '<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>'],
];

/**
 * What the search over the sections finds: the settings in each section, by
 * the words on them. "Label|other|words" = one hit, found by any of the words
 * (so one setting is never listed twice under different names).
 */
const FINDS: Partial<Record<Tab, string[]>> = {
  claude: ["AI", "Spørg", "Lav om", "Hukommelse"],
  resultater: ["Statistik", "Besøg", "Klik", "Rapport", "Leads"],
  feedback: ["Rettelser", "Kundegennemsyn", "Kommentarer"],
  del: ["Udgiv", "Link", "QR-kode", "Indlejr", "iframe", "Kode til hjemmesiden", "Cloudflare"],
  layout: ["Sådan starter touren|når touren åbner|velkomst|forside|direkte|skabelon|design|tema|preset", "Menuens udseende|menu-design|sidemenu|dock|bar i bunden|rumvælger|fliser", "Menu åben på computer", "Menu åben på mobil", "Dæmp touren bag menuen", "Placering|computer|mobil", "Logoet sidder til|logo venstre|logo højre", "Vis hvor menuen er|pil til menuen|menu-pil", "Skift sprog|sprogknap", "Knapper på touren|find vej-knappen|vej til stedet-knappen|svævende knapper"],
  start: ["Hvor touren starter|startpunkt|startposition|start-link|start her", "Forsiden", "Velkomsten", "Fliser", "Kort film før touren", "Intro-video", "Steder med foto", "Træd indenfor"],
  menu: ["Menupunkter", "Grupper", "Tilføj det sted, du ser", "Billede i menuen", "360°-billede", "Webside", "Luftfotoet", "Scanpunkter i menuen"],
  rundvisning: ["Invitation til rundvisning|skal jeg vise dig rundt|invitation", "Historier|stories", "Start skjult|historier skjult|fold sammen", "Scroll i historierne", "Tag billeder til historierne|fjern billederne", "Sådan ser en dag ud|dagen|program", "Vis mig rundt", "Guide", "Guidet tur", "Stop", "Drejning", "Sekunder ved hvert stop", "Stemme|lyd|elevenlabs|speak|oplæsning", "Lav den ud fra menuen", "Knappen i menuen|øverst|nederst|ikke i menuen", "Egen knap på stop"],
  kortet: ["Hvor touren starter|start på luftfotoet|start inde i touren|luftfoto kun fra menuen|kun fra menupunkt|se skolen fra luften|tilbage til luften|knap til luftfotoet", "Interaktivt kort", "Luftfoto", "Dronebillede", "360°-kort", "Punkter på kortet", "Kategorier", "Skyer", "Boksen øverst", "Filteret", "Luftfotoets første udsnit|startudsnit", "Ikoner", "Vejret|vejr|temperatur|dmi|sol", "Find din plads|finder|spørgsmål|guide til plads", "Gåafstande|gåafstand|minutter|afstand", "Bevægelse på luftfotoet|kig ned|kig op|zoom ved punkt", "Hent fra en kortside|lovable|importer kort"],
  scan: ["Scanpunkter", "Skjul scanpunkter", "Personer i scans"],
  tags: ["Tags", "Infotags", "Hotspots", "Pris", "Video"],
  staging: ["Årshjul|aarshjul|kalender|begivenheder|året", "Video på en flade|tv|skærm|storskærm|film på væggen", "Billede på en flade|plakat|maleri|foto på væggen", "Hjemmeside på en flade|instagram|facebook|some|webside", "Skilt|velkomstskilt|tekst på væggen", "Se det i brug|film i rummet|video i rummet|levende|i brug", "Tryk for lyd|lyd på video"],
  linjedag: ["En linje på skolen|en dag på linjen|linjefag|linjer|øjeblikke|linjens foto"],
  skema: ["Byg dit skema|skema|ugeskema|fag|valgfag|hovedfag|sidefag|fagblok|perioder|timer"],
  live: ["Live data", "Ledige pladser", "Ledige rum", "Book-knap", "Hent nye data", "Holdplan|hold|flexybox|holdbooking"],
  kort: ["Stedkort", "Kort ved punkt", "Din plads venter", "Kort efter et stykke tid", "Knap til scanpunkt|opdækket|skjult scan"],
  datoer: ["Datoer|indskrivning|åbent hus|første skoledag|dato|ugedag|udløb|knap forsvinder"],
  links: ["Fast knap i højre side|knap i højre kant|tilmeld dig som elev|sideknap|cta i siden", "Knapper", "Book", "Kontakt", "Telefon", "E-mail", "Adresse", "Sociale medier", "Kontaktformular", "Skriv til os", "Åbning", "Popup", "Ny fane", "Kort-link"],
  design: ["Farver", "Skrift", "Font", "Logo", "Logostørrelse", "Logoets størrelse på fliserne|logo på velkomsten|logo i boksen|velkomstlogo", "Logoets afstand", "Favicon", "Mørkt logo", "Farvefilter", "Brug hjemmesidens farver|hjemmeside|rød tråd|brand"],
  sprog: ["Sprog", "Engelsk", "Tysk", "Oversæt"],
  funktioner: ["Spær vejen|find vej gennem væg|gennem vægge|gennem døre|ruten går forkert", "Baggrund bag afspil-knappen|afspil-knap|afspilknap|play-knap|baggrund|sløret|sløret tour|start af sig selv|autoplay", "På en telefon på en hjemmeside|fuld skærm ved brug|i rammen", "Infobokse|infoboks|læs mere|læs om|boks", "Navigation", "Bevægelse", "Fri bevægelse", "Kun punkter", "Skift mellem steder", "Fade", "Flyv", "Zoom", "Lås zoom på mobil", "Find vej", "Vis mål", "Matterports egne knapper", "Sådan går du rundt|hjælp ved start|onboarding", "Vej til stedet|vej til skolen|hvor langt|afstand|adresse|postnummer|bus|tog|rejseplan|google maps|mødetid", "Flyvetid"],
  generelt: ["Navn", "Firmanavn", "Undertitel", "Matterport-model", "Matterports indstillinger|dukkehus|plantegning|etagevælger"],
  okonomi: ["Tid", "Pris", "Timer", "Økonomi"],
  versioner: ["Versioner", "Fortryd", "Gendan", "Historik"],
  avanceret: ["Eget design", "CSS", "JSON", "Opsætningen"],
};

/** The sections and settings matching a search (and the tour's own menu items, which are under Menu). */
function searchTabs(q: string, menu: MenuEntry[]): { tab: Tab; label: string; section: string }[] {
  const norm = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hit = (x: string) => words.every((w) => norm(x).includes(w));
  const out: { tab: Tab; label: string; section: string }[] = [];
  for (const [t, title] of TABS) {
    if (hit(title)) out.push({ tab: t, label: title, section: "" });
    for (const f of FINDS[t] ?? []) {
      const [label, ...also] = f.split("|");
      if (label !== title && [label, ...also].some(hit)) out.push({ tab: t, label, section: title });
      // Other words for the section itself ("linjefag" for En linje på): the section, once.
      else if (label === title && !hit(title) && also.some(hit)) out.push({ tab: t, label: title, section: "" });
    }
  }
  for (const m of menu) {
    if (hit(m.title)) out.push({ tab: "menu", label: m.title, section: "Menu - menupunkt" });
    if ("items" in m) for (const [name] of m.items) if (hit(name)) out.push({ tab: "menu", label: name, section: `Menu - i ${m.title}` });
  }
  return out.slice(0, 30);
}

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function TourEditor({
  startTab,
  slug,
  initial,
  serverDraft,
  deal,
  versions,
  aiReady,
  stats,
  share,
  shareStats,
  shareToken,
  blob,
  published,
  onCloudflare,
  economy,
  scanMap,
  mpskinsHidden,
  scanCount,
  reviewToken,
  canDemo,
  feedbackOpen,
  assignment,
}: {
  slug: string;
  initial: TourConfig;
  /** Changes autosaved on the server but never saved - offered back when the editor opens. */
  serverDraft: { config: TourConfig; at: string; by: string | null } | null;
  deal: { id: string; name: string } | null;
  versions: Version[];
  aiReady: boolean;
  stats: TourStats;
  share: ReportShare;
  shareStats: TourStats;
  shareToken: string | null;
  /** Vercel Blob is set up (uploads of big files, videos). */
  blob: boolean;
  published: boolean;
  /** The tour has a live version on Cloudflare - its embed code points there. */
  onCloudflare: boolean;
  /** Time and price - null for those who may not see the company's numbers (developers): the tab is then left out. */
  economy: TourEconomy | null;
  scanMap: ScanMap | null;
  mpskinsHidden: string[];
  scanCount: number | null;
  /** Kundegennemsyn's link token (null = off), and how much feedback is open. */
  reviewToken: string | null;
  /** May make "Fremvisning til nye kunder" links (sellers and admins). */
  canDemo: boolean;
  feedbackOpen: number;
  /** The tab to open on (?fane=…). */
  startTab?: string;
  /** Who builds the tour and by when (admins can change it). */
  assignment: Assignment;
}) {
  const router = useRouter();
  const [config, setConfig] = useState<TourConfig>(initial);
  /** Arpo's menu folded away (the default in the editor) - remembered on this computer. */
  const wide = useSyncExternalStore(
    (cb) => (window.addEventListener("tour-editor-wide", cb), () => window.removeEventListener("tour-editor-wide", cb)),
    () => {
      try {
        return localStorage.getItem("tour-editor-wide") !== "0";
      } catch {
        return true;
      }
    },
    () => true
  );
  const setWide = (on: boolean) => {
    try {
      localStorage.setItem("tour-editor-wide", on ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event("tour-editor-wide"));
  };
  /** A point to open on the map (Luftfoto og kort) - asked from another tab, e.g. a guide stop. */
  const [pointFocus, setPointFocus] = useState<{ id: string; n: number } | null>(null);
  /*
   * Autosave: every change is kept in the browser at once (survives a lost
   * connection or a closed browser) and as a draft on the server every 15
   * seconds - never in the tour itself until "Gem". Opening the editor again
   * offers the newest one back.
   */
  const localKey = `tour-draft:${slug}`;
  const [autosavedAt, setAutosavedAt] = useState<string | null>(null);
  const [offer, setOffer] = useState<{ config: TourConfig; at: string; by: string | null } | null>(null);
  useEffect(() => {
    let local: { config: TourConfig; at: string } | null = null;
    try {
      local = JSON.parse(localStorage.getItem(localKey) ?? "null");
    } catch {}
    const same = (c: TourConfig) => JSON.stringify(c) === JSON.stringify(initial);
    const options = [local && { ...local, by: null }, serverDraft].filter((x): x is { config: TourConfig; at: string; by: string | null } => Boolean(x && !same(x.config)));
    const newest = options.sort((a, b) => b.at.localeCompare(a.at))[0];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser's storage after loading
    if (newest) setOffer(newest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function forgetDraft() {
    try {
      localStorage.removeItem(localKey);
    } catch {}
    saveTourDraft(slug, null).catch(() => {});
    setAutosavedAt(null);
  }
  const [dirty, setDirty] = useState(false);
  // A link straight to a tab (?fane=feedback - e.g. from the bell, when a customer has written).
  const [stagingFocus, setStagingFocus] = useState<{ id: string; n: number } | null>(null);
  const [tab, setTab] = useState<Tab>(() => (startTab && TABS.some(([t]) => t === startTab) && (economy || startTab !== "okonomi") ? (startTab as Tab) : "claude"));
  /** On a phone one thing at a time: the sections, a section's settings, or the preview (on a computer all three side by side). */
  const [pane, setPane] = useState<"nav" | "settings" | "preview">(startTab ? "settings" : "nav");
  const pickTab = useCallback((t: Tab) => {
    setTab(t);
    setPane("settings");
  }, []);

  /** A request for nextviewAI from elsewhere in the editor (a suggestion from Resultater). */
  const [aiAsk, setAiAsk] = useState<{ request: string; at: number; images?: string[] } | null>(null);
  // A tour Claude just built (see new-tour.tsx): its account of what it did starts the chat.
  const [chat, setChat] = useState<ChatMsg[]>(() => {
    try {
      const reply = typeof window === "undefined" ? null : sessionStorage.getItem(`tour-claude:${slug}`);
      return reply ? [{ role: "assistant", text: reply }] : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.removeItem(`tour-claude:${slug}`);
    } catch {}
  }, [slug]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [device, setDeviceNow] = useState<"computer" | "mobil" | "site">("computer");
  /** Where the preview stood before it was reloaded in another frame - flown back to once it's ready. */
  const carry = useRef<string | null>(null);
  const [siteWidth, setSiteWidth] = useState<"computer" | "mobil">("computer");
  /** Which device the preview shows - read by the preview's helpers (bound once). */
  const deviceRef = useRef<"computer" | "mobil">("computer");
  useEffect(() => {
    deviceRef.current = device === "site" ? siteWidth : device;
  });
  const embed: EmbedSize = config.embeds?.size ?? DEFAULT_EMBED;
  const setEmbed = (size: EmbedSize) => edit((d) => void (d.embeds = { ...d.embeds, size }));
  const [previewKey, setPreviewKey] = useState(0);
  /** The preview popped out over the whole window. */
  const [big, setBig] = useState(false);
  const bigBox = useRef<HTMLDivElement>(null);
  /** Big = the whole screen (the browser's own full screen where it can), as a visitor sees the tour full screen. */
  /** The "Luk" hint over the top of the tour, gone after a few seconds so it doesn't cover what's there. */
  const [bigHint, setBigHint] = useState(false);
  function openBig() {
    setBig(true);
    setBigHint(true);
    setTimeout(() => setBigHint(false), 3500);
    bigBox.current?.requestFullscreen?.().catch(() => {});
  }
  function closeBig() {
    setBig(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBig(false);
    // Leaving the browser's full screen (Esc, or its own button) closes the big view too.
    const onFull = () => !document.fullscreenElement && setBig(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [big]);
  const [pending, start] = useTransition();
  const [json, setJson] = useState<string | null>(null);

  /* Time spent on the tour: a minute at a time while the page is open and someone is active (typing, clicking, or in the preview). */
  useEffect(() => {
    let last = Date.now();
    const active = () => (last = Date.now());
    const events = ["keydown", "pointerdown", "wheel", "input"] as const;
    events.forEach((e) => window.addEventListener(e, active, { passive: true }));
    const timer = setInterval(() => {
      const inPreview = document.activeElement instanceof HTMLIFrameElement;
      if (document.visibilityState === "visible" && (inPreview || Date.now() - last < 120_000)) logTourWork(slug, 60).catch(() => {});
    }, 60_000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, active));
    };
  }, [slug]);

  /* Live preview: the tour in the iframe shows the draft as it's edited (see the bridge in experience.tsx). */
  const frame = useRef<HTMLIFrameElement>(null);
  /** The scan point the preview stands on now. */
  const [here, setHere] = useState<number | null>(null);
  const latest = useRef(config);
  /** A design hovered in the gallery (shown in the preview until the mouse leaves it). */
  const hovered = useRef<TourConfig | null>(null);
  /*
   * On a phone the preview is out of sight while the settings are in front: it sleeps then (draws nothing, Matterport
   * included) and gets no drafts - each one made it build the whole tour again on the same thread as the typing, which
   * is what made typing slow. Shown again, it wakes and gets the latest at once.
   */
  const narrow = useSyncExternalStore(
    (on) => {
      const m = window.matchMedia("(max-width: 767px)");
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false
  );
  const previewShown = !narrow || pane === "preview";
  const shownRef = useRef(previewShown);
  /** A preview that has just loaded while out of sight goes to sleep - asked again a little later, as the tour may not listen yet. */
  function sleepIfHidden() {
    for (const ms of [0, 1500, 4000])
      setTimeout(() => !shownRef.current && frame.current?.contentWindow?.postMessage({ type: "tour-sleep" }, location.origin), ms);
  }
  useEffect(() => {
    shownRef.current = previewShown;
    const w = frame.current?.contentWindow;
    w?.postMessage({ type: previewShown ? "tour-wake" : "tour-sleep" }, location.origin);
    if (previewShown && !tourConfigProblem(latest.current)) w?.postMessage({ type: "tour-draft", config: latest.current }, location.origin);
  }, [previewShown]);
  useEffect(() => {
    // Only a whole setup goes to the preview - a half-typed one would break the tour there.
    if (tourConfigProblem(config)) return;
    latest.current = config;
    if (!shownRef.current) return; // sent when the preview is shown again
    const t = setTimeout(() => frame.current?.contentWindow?.postMessage({ type: "tour-draft", config }, location.origin), 250);
    return () => clearTimeout(t);
  }, [config]);
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      // Where the preview stands now (a scan point) - Scanpunkter rings it.
      if (e.origin === location.origin && e.source === frame.current?.contentWindow && e.data?.type === "tour-where") {
        setHere(typeof e.data.ss === "number" ? e.data.ss : null);
        return;
      }
      if (e.origin === location.origin && e.source === frame.current?.contentWindow && e.data?.type === "tour-staging-pick" && typeof e.data.id === "string") {
        // A staging surface tapped in the preview: open it here, ready to resize and move.
        setTab("staging");
        setStagingFocus((f) => ({ id: e.data.id, n: (f?.n ?? 0) + 1 }));
        return;
      }
      if (e.origin === location.origin && e.source === frame.current?.contentWindow && e.data?.type === "tour-ready") {
        // While a design is hovered, the restarted preview gets the design to show - not the saved look back.
        frame.current?.contentWindow?.postMessage({ type: "tour-draft", config: hovered.current ?? latest.current }, location.origin);
        // Out of sight (a phone, the settings in front): to sleep as soon as it's there.
        if (!shownRef.current) frame.current?.contentWindow?.postMessage({ type: "tour-sleep" }, location.origin);
        const to = carry.current;
        carry.current = null;
        if (to) setTimeout(() => frame.current?.contentWindow?.postMessage({ type: "tour-go", name: "", href: to }, location.origin), 300);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  // Autosave while there are changes: the browser at once, the server every 15 seconds.
  useEffect(() => {
    if (!dirty) return;
    const local = setTimeout(() => {
      try {
        localStorage.setItem(localKey, JSON.stringify({ config, at: new Date().toISOString() }));
      } catch {}
    }, 800);
    return () => clearTimeout(local);
  }, [config, dirty, localKey]);
  useEffect(() => {
    if (!dirty) return;
    const remote = setTimeout(() => {
      if (!navigator.onLine) return;
      saveTourDraft(slug, config)
        .then((r) => r.ok && setAutosavedAt(r.at))
        .catch(() => {});
    }, 15_000);
    return () => clearTimeout(remote);
  }, [config, dirty, slug]);
  // Leaving with unsaved changes: the browser asks first (they're autosaved either way).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const preview = useMemo<PreviewApi>(() => {
    /** Asks the preview something and waits for its answer (or gives up after a while). */
    const ask = <T extends object>(type: string, wait = 5000, progress?: (text: string) => void, extra?: object) =>
      new Promise<T & { error?: string }>((resolve) => {
        const id = Math.random().toString(36).slice(2);
        const done = (r: T & { error?: string }) => {
          window.removeEventListener("message", onMessage);
          clearTimeout(timer);
          resolve(r);
        };
        const onMessage = (e: MessageEvent) => {
          if (e.origin !== location.origin || e.data?.id !== id) return;
          if (e.data.type === `${type}-progress`) progress?.(String(e.data.text ?? ""));
          else if (e.data.type === type) done(e.data);
        };
        const timer = setTimeout(() => done({ error: "Forhåndsvisningen svarede ikke - er touren indlæst?" } as T & { error?: string }), wait);
        window.addEventListener("message", onMessage);
        const w = frame.current?.contentWindow;
        // A sleeping preview (a phone, the settings in front) is woken for the question - with the latest setup - and put back to sleep after.
        if (!shownRef.current && w) {
          w.postMessage({ type: "tour-wake" }, location.origin);
          if (!tourConfigProblem(latest.current)) w.postMessage({ type: "tour-draft", config: latest.current }, location.origin);
          setTimeout(() => w.postMessage({ type, id, ...extra }, location.origin), 500);
          const back = () => !shownRef.current && w.postMessage({ type: "tour-sleep" }, location.origin);
          window.addEventListener("message", function sleepAgain(e: MessageEvent) {
            if (e.origin === location.origin && e.data?.id === id && e.data.type === type) {
              window.removeEventListener("message", sleepAgain);
              setTimeout(back, 300);
            }
          });
          setTimeout(back, wait + 500);
        } else w?.postMessage({ type, id, ...extra }, location.origin);
      });
    return {
      view: () => ask<{ href?: string; room?: string | null; position?: { x: number; y: number; z: number } }>("tour-view"),
      shot: () => ask<{ image?: string }>("tour-shot", 15000),
      storyPictures: (progress, which = "missing") => ask<{ done?: boolean; taken?: number }>("tour-stories", 10 * 60_000, progress, { which }),
      guidePictures: (progress, guide) => ask<{ images?: string[] }>("tour-guide-shots", 5 * 60_000, progress, { guide }),
      placePictures: (progress, place, title, count) => ask<{ images?: string[] }>("tour-guide-shots", 2 * 60_000, progress, { place, title, count }),
      pick: () => ask<{ position?: { x: number; y: number; z: number }; normal?: { x: number; y: number; z: number }; ss?: number | null; room?: string | null }>("tour-pick", 120000),
      showMenu: () => frame.current?.contentWindow?.postMessage({ type: "tour-show-menu" }, location.origin),
      go: (name, href) => frame.current?.contentWindow?.postMessage({ type: "tour-go", name, href }, location.origin),
      device: () => deviceRef.current,
      panoView: () => ask<{ yaw?: number; pitch?: number; hfov?: number; phone?: boolean; image?: string }>("tour-pano-view"),
      droneView: () => ask<{ yaw?: number; pitch?: number; hfov?: number; vfov?: number; phone?: boolean }>("tour-drone-view"),
      dronePick: () => ask<{ yaw?: number; pitch?: number }>("tour-drone-pick", 62_000),
    };
  }, []);

  /**
   * Switches Computer / Mobil / På hjemmeside. Computer and Mobil share one
   * frame (nothing reloads); to or from "På hjemmeside" the tour loads again,
   * so the spot it stood in is taken along and flown back to.
   */
  // On a phone the preview shows the tour as on a phone.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the screen's width is only known in the browser
    if (window.matchMedia("(max-width: 767px)").matches) setDeviceNow("mobil");
  }, []);
  function setDevice(next: "computer" | "mobil" | "site") {
    if (next === device) return;
    if ((next === "site") === (device === "site")) return setDeviceNow(next);
    preview
      .view()
      .then((r) => {
        carry.current = r.href ?? null;
      })
      .finally(() => setDeviceNow(next));
  }

  /** Changes the draft (a copy - the saved tour is untouched until "Gem"). */
  function edit(fn: (draft: TourConfig) => void) {
    setConfig((c) => {
      const next = structuredClone(c);
      fn(next);
      return next;
    });
    setDirty(true);
    setMsg(null);
  }

  /** Saves the tour as it is in the editor now - true when it went well (else the error is shown). */
  async function saveNow(): Promise<boolean> {
    const r = await saveTour(slug, config, note);
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      return false;
    }
    setDirty(false);
    setNote("");
    // Saved for real - the draft is in the tour now (the server cleared its copy).
    try {
      localStorage.removeItem(localKey);
    } catch {}
    setAutosavedAt(null);
    setMsg({ ok: true, text: "Gemt" });
    setTimeout(() => setMsg(null), 2500);
    setPreviewKey((k) => k + 1);
    router.refresh();
    return true;
  }
  function save() {
    start(async () => void (await saveNow()));
  }
  /** "Gem og udgiv": saved (if anything changed), then out on tour.nextview360.dk as a new version - what the customer's website shows. */
  function saveAndPublish() {
    if (!confirm("Gem og udgiv touren på tour.nextview360.dk?\n\nKundens hjemmeside viser den nye version med det samme.")) return;
    start(async () => {
      const said = note.trim();
      if (dirty && !(await saveNow())) return;
      const r = await publishNow(slug, said);
      setMsg(r.ok ? { ok: true, text: `Udgivet - version ${r.value.version} er live` } : { ok: false, text: r.error });
      if (r.ok) setTimeout(() => setMsg(null), 4000);
    });
  }

  const linkCtx = { config, edit };
  /** A new logo: is it dark or light? Then it gets the background it can be seen on (Baggrund bag logoet → Automatisk). */
  const [logoNote, setLogoNote] = useState<string | null>(null);
  async function autoLogoTone(src: string) {
    if (!src) return;
    const tone = await logoTone(src);
    if (!tone) return setLogoNote("Kunne ikke se, om logoet er lyst eller mørkt - vælg selv nedenfor.");
    edit((d) => void (d.logoOnLight = tone === "dark"));
    setLogoNote(tone === "dark" ? "Mørkt logo fundet - det får en lys baggrund." : "Lyst logo fundet - det får hovedfarven bag sig.");
  }

  const askAi = (request: string, images?: string[]) => {
    setTab("claude");
    setAiAsk({ request, at: Date.now(), images });
  };

  return (
    <AskAiContext.Provider value={askAi}>
    <FilesContext.Provider value={{ slug, blob }}>
    <LinkOpenContext.Provider value={linkCtx}>
    {/* Arpo's own menu and top bar folded away, so the editor and its preview get the whole screen. */}
    {wide && <style>{`.arpo-sidebar,.arpo-topbar{display:none!important}.arpo-main{padding-top:12px!important}`}</style>}
    <div
      className={`-mx-4 -mb-4 flex ${wide ? "h-[calc(100vh-1.5rem)]" : "h-[calc(100vh-6rem)]"} max-md:h-[calc(100dvh-97px)] flex-col overflow-hidden rounded-t-2xl bg-[#f5f5f7] text-[#1d1d1f] sm:-mx-6 sm:-mb-6 lg:-mx-8 lg:-mb-8`}
      style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif' }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-black/[.06] bg-white/80 px-3 py-2 backdrop-blur-xl md:gap-3 md:px-5 md:py-3">
        <button
          type="button"
          onClick={() => setWide(!wide)}
          title={wide ? "Vis Arpo-menuen" : "Skjul Arpo-menuen (større forhåndsvisning)"}
          aria-label={wide ? "Vis Arpo-menuen" : "Skjul Arpo-menuen"}
          className="hidden rounded-lg p-1.5 text-[#6e6e73] hover:bg-black/[.05] hover:text-[#1d1d1f] md:block"
        >
          <Icon d='<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>' className="h-[18px] w-[18px]" />
        </button>
        <Link href="/arpo/tour-lab" className="flex items-center gap-1 text-[15px] text-[#0071e3] hover:opacity-80">
          <Icon d='<path d="M15 5l-7 7 7 7"/>' className="h-4 w-4" />
          Tours
        </Link>
        <div className="mx-auto min-w-0 text-center">
          <h1 className="truncate text-[15px] font-semibold tracking-tight">{config.title}</h1>
          <p className="truncate text-[12px] text-[#8e8e93]">
            {dirty ? `Ændringer ikke gemt${autosavedAt ? ` · autogemt ${new Date(autosavedAt).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })}` : ""}` : `Gemt · ${versions[0] ? when(versions[0].at) : ""}`}
          </p>
        </div>
        {/* Saving lives up here - never over the preview (where the tour's own bottom menu is). */}
        <div className="flex items-center gap-2">
          {msg && <span className={`hidden text-[13px] md:inline ${msg.ok ? "text-[#248a3d]" : "text-[#ff3b30]"}`}>{msg.ok ? "✓ " : ""}{msg.text}</span>}
          {dirty ? (
            <>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Hvad har du ændret? (valgfrit)"
                className="hidden w-56 rounded-full border-0 bg-[#f2f2f7] md:block px-3.5 py-1.5 text-[13px] placeholder:text-[#8e8e93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]"
              />
              <button
                type="button"
                onClick={() => {
                  setConfig(initial);
                  setDirty(false);
                  setMsg(null);
                  forgetDraft();
                }}
                className="rounded-full px-3 py-1.5 text-[13px] font-medium text-[#0071e3] hover:bg-[#0071e3]/10"
              >
                Fortryd
              </button>
              <button type="button" onClick={save} disabled={pending} className="rounded-full bg-[#0071e3] px-5 py-1.5 text-[13px] font-semibold text-white hover:bg-[#0077ed] disabled:opacity-50">
                {pending ? "Gemmer…" : "Gem"}
              </button>
            </>
          ) : (
            <a href={`/arpo/tour-lab/${slug}`} target="_blank" rel="noopener" className="rounded-full bg-[#f2f2f7] px-3.5 py-1.5 text-[13px] font-medium hover:bg-[#e9e9eb]">
              Åbn tour ↗
            </a>
          )}
          {onCloudflare && (
            <button
              type="button"
              onClick={saveAndPublish}
              disabled={pending}
              title="Gem ændringerne og læg touren ud på tour.nextview360.dk - den version, kundens hjemmeside viser"
              className="rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-[13px] font-semibold text-white hover:bg-black disabled:opacity-50"
            >
              {pending ? "Arbejder…" : dirty ? "Gem og udgiv" : "Udgiv"}
            </button>
          )}
          {onCloudflare && (
            // The published version (tour.nextview360.dk) - the one customers' websites show, which may be older than this.
            <a
              href={`${CLOUDFLARE_TOUR_ORIGIN}/${slug}`}
              target="_blank"
              rel="noopener"
              title="Den udgivne version på tour.nextview360.dk - den, kundens hjemmeside viser. Ændringer kommer først med, når du udgiver igen."
              className="hidden rounded-full bg-[#f2f2f7] px-3.5 py-1.5 text-[13px] font-medium hover:bg-[#e9e9eb] md:inline-block"
            >
              Cloudflare-version (udgivet) ↗
            </a>
          )}
        </div>
      </div>

      {offer && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-[#ff9500]/30 bg-[#fff6e5] px-4 py-2 text-[13px] text-[#8a5300]">
          <span>
            Der er ændringer, der ikke blev gemt (autogemt {new Date(offer.at).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            {offer.by ? ` af ${offer.by}` : ""}).
          </span>
          <button
            type="button"
            onClick={() => {
              setConfig(offer.config);
              setDirty(true);
              setOffer(null);
            }}
            className="rounded-full bg-[#ff9500] px-3 py-1 font-semibold text-white"
          >
            Fortsæt med dem
          </button>
          <button
            type="button"
            onClick={() => {
              setOffer(null);
              forgetDraft();
            }}
            className="rounded-full px-3 py-1 font-medium hover:bg-black/5"
          >
            Kassér
          </button>
        </div>
      )}
      <SafeArea onUndo={() => { setConfig(initial); setDirty(false); }}>
      <div className="flex min-h-0 flex-1">
        {/* Sections */}
        <SectionNav tab={tab} menu={config.menu} feedbackOpen={feedbackOpen} unused={unusedTabs(config)} onPick={pickTab} className={pane === "nav" ? "flex" : "hidden md:flex"} hidden={economy ? NO_TABS : NUMBERS_TABS} />

        {/* Settings */}
        <div className={`${pane === "settings" ? "flex" : "hidden md:flex"} min-h-0 w-full flex-none flex-col md:w-[400px]`}>
          <div className="flex items-center gap-1 border-b border-black/[.06] bg-white/70 px-1.5 py-1.5 md:hidden">
            <button type="button" onClick={() => setPane("nav")} className="flex flex-none items-center gap-0.5 rounded-lg px-1.5 py-1 text-[15px] text-[#0071e3]">
              <Icon d='<path d="M15 5l-7 7 7 7"/>' className="h-4 w-4" />
              Alle
            </button>
            <span className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold">{TABS.find(([t]) => t === tab)?.[1]}</span>
            <button type="button" onClick={() => setPane("preview")} className="flex-none rounded-full bg-[#0071e3] px-3 py-1 text-[13px] font-semibold text-white">
              Se touren
            </button>
          </div>
          {/* Always there, only hidden on the other tabs: what's being written (and an answer on its way) isn't lost when you look elsewhere. */}
          <div className={tab === "claude" ? "contents" : "hidden"}>
            <ClaudePanel
              preview={preview}
              ask={aiAsk}
              config={config}
              chat={chat}
              setChat={setChat}
              ready={aiReady}
              onApply={(c) => {
                setConfig(c);
                setDirty(true);
                setMsg(null);
              }}
            />
          </div>
          {tab === "claude" ? null : (
          <div className="flex-1 space-y-5 overflow-y-auto px-2 pb-28 pt-3">
            {tab === "generelt" && (
              <>
                <Group title="Tour">
                <Field title="Navn">
                  <input className={input} value={config.title} onChange={(e) => edit((d) => void (d.title = e.target.value))} />
                </Field>
                {assignment.canAssign && <DealPicker slug={slug} initial={deal} />}
                </Group>
                <AssignmentGroup slug={slug} a={assignment} />
                <SlugField slug={slug} dirty={dirty} />
                <Group title="I touren">
                <Field title="Firmanavn i touren">
                  <input className={input} value={config.brand} onChange={(e) => edit((d) => void (d.brand = e.target.value))} />
                </Field>
                <Field title="Undertitel">
                  <input className={input} value={config.subtitle ?? ""} onChange={(e) => edit((d) => void (d.subtitle = e.target.value || undefined))} />
                </Field>
                </Group>
                <Group title="Matterport" more={<MatterportParams config={config} edit={edit} />}>
                <Field title="Matterport-model" hint="Det ID, der står efter m= i Matterport-linket. Scanpunkterne hentes direkte fra Matterport.">
                  <input className={input} value={config.modelId ?? ""} placeholder={config.tourPage ? "Hentes fra MPSkins - frakobl herunder" : "Fx rxaXbNZcETf"} onChange={(e) => edit((d) => void (d.modelId = e.target.value.trim() || undefined))} />
                </Field>
                {config.tourPage && <DetachMpskins slug={slug} dirty={dirty} />}
                </Group>
                <FilesGroup slug={slug} config={config} onHosted={(c) => edit((d) => Object.assign(d, c))} />
              </>
            )}

            {tab === "design" && (
              <>
                <Group title="Farver og skrift">
                <SiteLookButton slug={slug} config={config} edit={edit} />
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ["main", "Hovedfarve"],
                      ["accent", "Accent"],
                      ["accentDark", "Accent, mørk"],
                      ["soft", "Baggrund, lys"],
                    ] as const
                  ).map(([k, text]) => (
                    <Field key={k} title={text}>
                      <div className="flex items-center gap-2">
                        <input type="color" className="h-9 w-9 flex-none cursor-pointer appearance-none overflow-hidden rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-black/10" value={config.colors[k]} onChange={(e) => edit((d) => void (d.colors[k] = e.target.value))} />
                        <input className={input} value={config.colors[k]} onChange={(e) => edit((d) => void (d.colors[k] = e.target.value))} />
                      </div>
                    </Field>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field title="Skrift" hint="Navn på en Google-skrift">
                    <input className={input} value={config.font} onChange={(e) => edit((d) => void (d.font = e.target.value))} />
                  </Field>
                  <Field title="Skrift til overskrifter">
                    <input className={input} value={config.fontHeading ?? ""} placeholder="Samme" onChange={(e) => edit((d) => void (d.fontHeading = e.target.value || undefined))} />
                  </Field>
                </div>
                </Group>
                <Group title="Farvefilter på touren">
                  {(
                    [
                      ["brightness", "Lysstyrke", 0.5, 1.5, 0.01, 1],
                      ["contrast", "Kontrast", 0.5, 1.5, 0.01, 1],
                      ["saturate", "Mætning", 0, 2, 0.01, 1],
                      ["grayscale", "Gråtone", 0, 1, 0.01, 0],
                      ["hue", "Farvetone", -180, 180, 1, 0],
                    ] as const
                  ).map(([k, text, min, max, step, neutral]) => {
                    const value = config.filter?.[k] ?? neutral;
                    return (
                      <Field key={k} title={`${text}: ${k === "hue" ? `${value}°` : value.toFixed(2).replace(".", ",")}`}>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          className="w-full accent-[#0071e3]"
                          value={value}
                          onPointerDown={() => frame.current?.contentWindow?.postMessage({ type: "tour-peek" }, location.origin)}
                          onChange={(e) =>
                            edit((d) => {
                              const f = { ...d.filter, [k]: Number(e.target.value) };
                              // Back at neutral everywhere = no filter at all.
                              const neutralAll = (f.brightness ?? 1) === 1 && (f.contrast ?? 1) === 1 && (f.saturate ?? 1) === 1 && !f.grayscale && !f.hue;
                              d.filter = neutralAll ? undefined : f;
                            })
                          }
                        />
                      </Field>
                    );
                  })}
                  {config.filter && (
                    <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => edit((d) => void (d.filter = undefined))}>
                      Nulstil filter
                    </button>
                  )}
                  <AiFilterButton slug={slug} config={config} preview={preview} onFilter={(f) => edit((d) => void (d.filter = f))} />
                  <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Lægges over selve 3D-touren - fx lidt lysere og varmere. Forhåndsvisningen går ind i touren, så du ser det, mens du trækker.</p>
                </Group>
                <Group title="Logo">
                <Field title="Logo">
                  <div className="flex items-center gap-2">
                    <div className="flex h-10 w-16 flex-none items-center justify-center rounded-lg p-1" style={{ background: config.logoOnLight ? "#f5f5f7" : config.colors.main }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {config.logo && <img src={config.logo} alt="" className="max-h-full max-w-full object-contain" />}
                    </div>
                    <input className={input} value={config.logo} onChange={(e) => edit((d) => void (d.logo = e.target.value))} />
                    <UploadButton
                      accept="image/*"
                      onDone={(url) => {
                        edit((d) => void (d.logo = url));
                        void autoLogoTone(url);
                        // Placed nicely on the welcome at once (left, a height for its shape).
                        void measureTourLogo(slug, url)
                          .then((fix) => fix.aspect && edit((d) => void Object.assign(d, placeLogo(d, fix))))
                          .catch(() => {});
                      }}
                    />
                  </div>
                  {config.logo && !/\.svg(\?|$)/i.test(config.logo) && <AiImageButton src={config.logo} onUse={(url) => edit((d) => void (d.logo = url))} />}
                  {config.logo && (
                    <button
                      type="button"
                      className="self-start rounded-lg px-2 py-1 text-[13px] font-medium text-[#0071e3] hover:bg-[#0071e3]/5"
                      onClick={async () => {
                        setLogoNote("Måler logoet …");
                        const fix: LogoFix = await measureTourLogo(slug, config.logo).catch(() => ({ tone: null, trimmed: null }));
                        if (!fix.tone && !fix.trimmed && !fix.aspect) return setLogoNote("Logoet kunne ikke læses - det står, som det er.");
                        edit((d) => {
                          Object.assign(d, placeLogo(d, fix));
                          if (fix.trimmed) d.logo = fix.trimmed;
                          if (fix.tone) {
                            d.logoOnLight = fix.tone === "dark" ? true : undefined;
                            if (fix.tone === "light" && d.logoBg === "light") d.logoBg = undefined;
                            if (fix.tone === "light" && d.logoBgTiles === "light") d.logoBgTiles = undefined;
                          }
                        });
                        setLogoNote([fix.trimmed ? "Den tomme kant er skåret væk" : null, fix.tone === "dark" ? "mørkt logo - lys baggrund" : fix.tone === "light" ? "lyst logo - hovedfarven bag" : null, fix.ownBg ? "logoet har sin egen baggrund - ingen boks om det" : null, "på velkomsten står det til venstre i en størrelse, der passer til formen"].filter(Boolean).join(", ") + ".");
                      }}
                    >
                      Sæt logoet pænt (mål farven, skær tom kant væk, placér og størrelse)
                    </button>
                  )}
                </Field>
                <Field title="Andre logoer nogle steder" hint="Tomt = logoet ovenfor. Fx kommunens logo i hjørnet og skolens eget i velkomsten. Samme baggrund som logoet ovenfor, så brug et logo i samme farve (lyst eller mørkt).">
                  {([
                    ["corner", "I hjørnet og øverst på luftfotoet"],
                    ["welcome", "Velkomsten og forsiden"],
                    ["menu", "Øverst i menuen"],
                  ] as const).map(([k, label]) => (
                    <div key={k} className="flex flex-col gap-1">
                      <span className="text-[12px] text-[#6e6e73]">{label}</span>
                      <div className="flex items-center gap-2">
                        <div className="flex h-10 w-16 flex-none items-center justify-center rounded-lg p-1" style={{ background: config.logoOnLight ? "#f5f5f7" : config.colors.main }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {(config.logos?.[k] || config.logo) && <img src={config.logos?.[k] || config.logo} alt="" className={`max-h-full max-w-full object-contain ${config.logos?.[k] ? "" : "opacity-40"}`} />}
                        </div>
                        <input
                          className={input}
                          placeholder="Samme som logoet"
                          value={config.logos?.[k] ?? ""}
                          onChange={(e) =>
                            edit((d) => {
                              const next = { ...d.logos, [k]: e.target.value.trim() || undefined };
                              d.logos = Object.values(next).some(Boolean) ? next : undefined;
                            })
                          }
                        />
                        <UploadButton accept="image/*" onDone={(url) => edit((d) => void (d.logos = { ...d.logos, [k]: url }))} />
                      </div>
                    </div>
                  ))}
                </Field>
                <Field title="Favicon" hint="Det lille ikon i browserfanen. Tomt = logoet.">
                  <div className="flex items-center gap-2">
                    <div className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-[#f2f2f7] p-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {(config.favicon || config.logo) && <img src={config.favicon || config.logo} alt="" className="max-h-full max-w-full object-contain" />}
                    </div>
                    <input className={input} placeholder="Samme som logoet" value={config.favicon ?? ""} onChange={(e) => edit((d) => void (d.favicon = e.target.value || undefined))} />
                    <UploadButton accept="image/png,image/svg+xml,image/x-icon,image/webp" onDone={(url) => edit((d) => void (d.favicon = url))} />
                  </div>
                  <SiteFavicon slug={slug} config={config} onDone={(url) => edit((d) => void (d.favicon = url))} />
                  {config.favicon && <CleanFavicon slug={slug} url={config.favicon} onDone={(url) => edit((d) => void (d.favicon = url))} />}
                </Field>
                <Field title={`Logostørrelse: ${config.logoSize ?? 46} px`}>
                  <input type="range" min={28} max={120} className="w-full accent-[#0071e3]" value={config.logoSize ?? 46} onChange={(e) => edit((d) => void (d.logoSize = Number(e.target.value)))} />
                </Field>
                {(["top", "side"] as const).map((k) => {
                  const v = config.logoOffset?.[k];
                  return (
                    <Field key={k} title={`Afstand fra ${k === "top" ? "toppen" : "siden"}: ${v != null ? `${v} px` : "standard"}`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0}
                          max={80}
                          className="w-full accent-[#0071e3]"
                          value={v ?? (k === "top" ? 14 : 16)}
                          onChange={(e) => edit((d) => void (d.logoOffset = { ...d.logoOffset, [k]: Number(e.target.value) }))}
                        />
                        {v != null && (
                          <button
                            type="button"
                            className="shrink-0 text-[12px] font-medium text-[#0071e3]"
                            onClick={() =>
                              edit((d) => {
                                const o = { ...d.logoOffset };
                                delete o[k];
                                d.logoOffset = o.top == null && o.side == null ? undefined : o;
                              })
                            }
                          >
                            Standard
                          </button>
                        )}
                      </div>
                    </Field>
                  );
                })}
                <Field title="Baggrund bag logoet øverst i touren" hint={logoNote ?? "Automatisk: et mørkt logo får lys baggrund, et lyst logo får hovedfarven - så det altid kan ses."}>
                  <Choice<"auto" | "none" | "light" | "main">
                    value={config.logoBg ?? "auto"}
                    options={[
                      ["auto", "Automatisk"],
                      ["none", "Gennemsigtig"],
                      ["light", "Lys"],
                      ["main", "Farve"],
                    ]}
                    onChange={(v) => {
                      edit((d) => void (d.logoBg = v === "auto" ? undefined : v));
                      if (v === "auto") void autoLogoTone(config.logo);
                    }}
                  />
                </Field>
                <Field title="Logoet på luftfotoet" hint="Baggrunden bag logoet i boksen på luftfotoet og kortet. Mørk er god, når logoet har samme farve som touren (fx et grønt logo på grønt).">
                  <Choice<"main" | "light" | "dark">
                    value={config.logoBgDrone ?? "main"}
                    options={[
                      ["main", "Farve"],
                      ["light", "Lys"],
                      ["dark", "Mørk"],
                    ]}
                    onChange={(v) => edit((d) => void (d.logoBgDrone = v === "main" ? undefined : v))}
                  />
                </Field>
                <Field title="Logoet på fliserne (velkomsten)" hint="Baggrund og placering i boksen med overskriften.">
                  <Choice<"same" | "auto" | "none" | "light" | "main">
                    value={config.logoBgTiles ?? "same"}
                    options={[
                      ["same", "Som øverst"],
                      ["none", "Gennemsigtig"],
                      ["light", "Lys"],
                      ["main", "Farve"],
                    ]}
                    onChange={(v) => edit((d) => void (d.logoBgTiles = v === "same" || v === "auto" ? undefined : v))}
                  />
                  <Choice<"left" | "midt" | "right">
                    value={config.logoAlignTiles ?? "midt"}
                    options={[
                      ["left", "Venstre"],
                      ["midt", "Midten"],
                      ["right", "Højre"],
                    ]}
                    onChange={(v) => edit((d) => void (d.logoAlignTiles = v === "midt" ? undefined : v))}
                  />
                </Field>
                <Field title={`Logoets størrelse på fliserne: ${config.logoSizeTiles ?? 56} px`} hint="Højden i boksen med overskriften på en computer - en telefon viser det lidt mindre.">
                  <input type="range" min={32} max={140} className="w-full accent-[#0071e3]" value={config.logoSizeTiles ?? 56} onChange={(e) => edit((d) => void (d.logoSizeTiles = Number(e.target.value) === 56 ? undefined : Number(e.target.value)))} />
                </Field>
                <Field title="Under logoet i menuen" hint="Til et logo, der selv viser navnet (fx Skyum): kun undertitlen - eller kun logoet.">
                  <Choice<"both" | "subtitle" | "none">
                    value={config.menuName === false ? "none" : config.menuName === "subtitle" ? "subtitle" : "both"}
                    options={[
                      ["both", "Navn og undertitel"],
                      ["subtitle", "Kun undertitel"],
                      ["none", "Kun logoet"],
                    ]}
                    onChange={(v) => edit((d) => void (d.menuName = v === "both" ? undefined : v === "none" ? false : "subtitle"))}
                  />
                </Field>
                <Toggle on={Boolean(config.logoOnLight)} onChange={(on) => edit((d) => void (d.logoOnLight = on))} title="Mørkt logo" hint="Et logo lavet til lys baggrund (bruges også i menuens top). Sættes af sig selv, når du uploader et logo." />
                {config.logoOnLight && (
                  <Toggle
                    on={config.logoCard !== false}
                    onChange={(on) => edit((d) => void (d.logoCard = on ? undefined : false))}
                    title="Hvidt kort bag logoet"
                    hint="Fra: logoet ligger gennemsigtigt direkte på touren, præcis som det er - som i MPSkins."
                  />
                )}
                </Group>
              </>
            )}

            {tab === "resultater" && (
              <>
                <InsightsPanel
                  slug={slug}
                  config={config}
                  onAsk={(request) => {
                    setTab("claude");
                    setAiAsk({ request, at: Date.now() });
                  }}
                />
                <HeatmapPanel slug={slug} config={config} preview={preview} />
                <LooksPanel slug={slug} config={config} preview={preview} />
                <ResultsPanel stats={stats} guideStops={guideStops(config).map((s) => s.title)} guideNames={Object.fromEntries([["#rundvisning", "Vis mig rundt"], ...(config.guides ?? []).map((g) => [`#rundvisning:${g.id}`, g.title])])} slug={slug} brand={config.brand} share={share} shareStats={shareStats} token={shareToken} />
              </>
            )}
            {tab === "okonomi" && economy && <EconomyPanel economy={economy} />}
            {tab === "feedback" && (
              <FeedbackPanel
                dirty={dirty}
                onSave={saveNow}
                slug={slug}
                token={reviewToken}
                preview={preview}
                config={config}
                onApply={(c) => {
                  setConfig(c);
                  setDirty(true);
                  setMsg(null);
                }}
              />
            )}
            {tab === "del" && (
              <SharePanel
                config={config}
                edit={edit}
                slug={slug}
                title={config.title}
                published={published}
                onCloudflare={onCloudflare}
                canDemo={canDemo}
                size={embed}
                setSize={(s) => {
                  setEmbed(s);
                  setDevice("site");
                }}
              />
            )}
            {tab === "layout" && <LayoutEditor config={config} edit={edit} onTab={setTab} preview={preview} />}
            {tab === "start" && <StartEditor config={config} edit={edit} slug={slug} preview={preview} />}
            {tab === "rundvisning" && (
              <>
              <GuideEditor
                config={config}
                edit={edit}
                preview={preview}
                slug={slug}
                onCloudflare={onCloudflare}
                onEditPoint={(id) => {
                  setPointFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
                  setTab("kortet");
                }}
              />
                <InviteEditor config={config} edit={edit} />
                <Group title="Historier - rummene som kort, der kører af sig selv">
                <Toggle
                  on={Boolean(config.stories?.mobile)}
                  onChange={(on) => edit((d) => void (d.stories = { ...d.stories, mobile: on, desktop: d.stories?.desktop ?? false }))}
                  title="Historier på mobil"
                  hint="Rummene som kort nederst, som Instagram-stories."
                />
                <Toggle
                  on={Boolean(config.stories?.desktop)}
                  onChange={(on) => edit((d) => void (d.stories = { ...d.stories, mobile: d.stories?.mobile ?? false, desktop: on }))}
                  title="Historier på computer"
                />
                {(config.stories?.mobile || config.stories?.desktop) && (
                  <Toggle
                    on={config.stories?.closed === true}
                    onChange={(on) => edit((d) => void (d.stories = { ...d.stories!, closed: on ? true : undefined }))}
                    title="Start skjult"
                    hint="Touren starter med historierne foldet sammen - kun knappen &quot;Historier&quot; står der, og gæsten åbner dem selv."
                  />
                )}
                {(config.stories?.mobile || config.stories?.desktop) && <StoryPictures slug={slug} preview={preview} rooms={storyRoomNames(config)} />}
                {(config.stories?.mobile || config.stories?.desktop) && (
                  <Field title="Scroll sidelæns i historierne" hint="Fra: alle historierne vises på én gang, fordelt på flere rækker.">
                    <Choice
                      value={config.stories?.scroll?.mobile === false ? (config.stories?.scroll?.desktop === false ? "ingen" : "computer") : config.stories?.scroll?.desktop === false ? "mobil" : "begge"}
                      options={[
                        ["begge", "Begge"],
                        ["mobil", "Kun mobil"],
                        ["computer", "Kun computer"],
                        ["ingen", "Ingen"],
                      ]}
                      onChange={(v) =>
                        edit((d) => {
                          const scroll = { ...(v === "computer" || v === "ingen" ? { mobile: false as const } : {}), ...(v === "mobil" || v === "ingen" ? { desktop: false as const } : {}) };
                          d.stories = { ...d.stories!, scroll: Object.keys(scroll).length ? scroll : undefined };
                        })
                      }
                    />
                  </Field>
                )}
                </Group>
              <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Vis mig rundt, Sådan ser en dag ud og historierne kører af sig selv - der kører altid kun én ad gangen: starter man en, stopper de andre.</p>
              </>
            )}
            {tab === "scan" && <ScanPointsEditor config={config} edit={edit} preview={preview} map={scanMap} mpskinsHidden={mpskinsHidden} expected={scanCount} here={here} />}
            {tab === "personer" && <PeopleEditor config={config} edit={edit} preview={preview} />}
            {tab === "tags" && <TagsEditor config={config} edit={edit} slug={slug} preview={preview} />}
            {tab === "staging" && <StagingEditor config={config} edit={edit} preview={preview} focus={stagingFocus} />}
            {tab === "linjedag" && <LineDayEditor config={config} edit={edit} preview={preview} />}
            {tab === "skema" && <ScheduleEditor config={config} edit={edit} preview={preview} />}
            {tab === "live" && (
              <>
                <LiveDataEditor config={config} edit={edit} slug={slug} preview={preview} />
                <ShopTourEditor config={config} edit={edit} slug={slug} />
                <EventsEditor config={config} edit={edit} slug={slug} />
                <ClassesEditor config={config} edit={edit} slug={slug} />
              </>
            )}
            {tab === "kortet" && (
              <>
                {(config.drone || config.map) && (
                  <Group title="Hvor touren starter">
                    <Choice<"drone" | "tour">
                      value={config.droneStart === false ? "tour" : "drone"}
                      options={[
                        ["drone", "På luftfotoet"],
                        ["tour", "Inde i touren"],
                      ]}
                      onChange={(v) => edit((d) => void (v === "tour" ? (d.droneStart = false) : delete d.droneStart))}
                    />
                    <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">
                      {config.droneStart === false
                        ? "Touren starter inde, og luftfotoet vises kun fra et menupunkt (eller en flise), der linker til det. Knappen til luftfotoet inde i touren slår du til herunder."
                        : "Touren starter på luftfotoet med boksen og filteret, og der er en knap tilbage til luften inde i touren."}
                    </p>
                    <Toggle
                      on={config.droneStart === false ? Boolean(config.droneButton) : config.droneButton !== false}
                      onChange={(on) =>
                        edit((d) => {
                          const label = d.droneButton ? d.droneButton.label : undefined;
                          const color = d.droneButton ? d.droneButton.color : undefined;
                          const kept = { ...(label ? { label } : {}), ...(color ? { color } : {}) };
                          if (d.droneStart === false) d.droneButton = on ? kept : undefined;
                          else d.droneButton = on ? (label || color ? kept : undefined) : false;
                        })
                      }
                      title="Knap til luftfotoet inde i touren"
                      hint='Nederst til venstre i touren, fx "Se skolen fra luften".'
                    />
                    {(config.droneStart === false ? Boolean(config.droneButton) : config.droneButton !== false) && (
                      <Field title="Knappens tekst">
                        <input
                          className={input}
                          placeholder={config.droneStart === false ? "Se det fra luften" : (config.drone?.backLabel ?? "Tilbage til luften")}
                          value={(config.droneButton && config.droneButton.label) || ""}
                          onChange={(e) => edit((d) => void (d.droneButton = { ...(d.droneButton || {}), label: e.target.value || undefined }))}
                        />
                      </Field>
                    )}
                    {(config.droneStart === false ? Boolean(config.droneButton) : config.droneButton !== false) && (
                      <Field title="Knappens farve" hint="Accentfarven er den samme som Find vej.">
                        <Choice
                          value={(config.droneButton && config.droneButton.color) || "main"}
                          options={[
                            ["main", "Hovedfarve"],
                            ["accent", "Accentfarve"],
                          ]}
                          onChange={(v) => edit((d) => void (d.droneButton = { ...(d.droneButton || {}), color: v === "accent" ? "accent" : undefined }))}
                        />
                      </Field>
                    )}
                  </Group>
                )}
                <MapEditor config={config} edit={edit} focus={pointFocus} preview={preview} slug={slug} />
                {(config.drone || config.map) && <FinderEditor config={config} edit={edit} />}
                {(config.drone || config.map) && <WeatherEditor config={config} edit={edit} />}
              </>
            )}
            {tab === "sprog" && (
              <LanguagesPanel slug={slug} config={config} edit={edit} showIn={(lang) => frame.current?.contentWindow?.postMessage({ type: "tour-lang", lang }, location.origin)} />
            )}
            {tab === "kort" && <CardsEditor config={config} edit={edit} preview={preview} scanMap={scanMap} mpskinsHidden={mpskinsHidden} />}
            {tab === "menu" && (
              <>
                <MenuEditor
                  menu={config.menu}
                  jumpFor={{ own: config.jumpFor, tour: config.jump }}
                  onJump={(href, j) =>
                    edit((d) => {
                      const all = { ...d.jumpFor };
                      if (j) all[href] = j;
                      else delete all[href];
                      d.jumpFor = Object.keys(all).length ? all : undefined;
                    })
                  }
                  preview={preview}
                  overview={Boolean(config.drone || config.map)}
                  onChange={(menu) => edit((d) => void (d.menu = menu))}
                  imageView={config.imageView}
                  onImageView={(src, z) =>
                    edit((d) => {
                      const all = { ...d.imageView };
                      if (z) all[src] = z;
                      else delete all[src];
                      d.imageView = Object.keys(all).length ? all : undefined;
                    })}
                />
                <button type="button" onClick={() => setTab("layout")} className="w-full rounded-xl bg-white px-4 py-3 text-left text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5">
                  Menuens udseende, åben ved start og placering vælges under Layout →
                </button>
                <button type="button" onClick={() => setTab("scan")} className="w-full rounded-xl bg-white px-4 py-3 text-left text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5">
                  Alle scanpunkter - spring rundt, skjul og læg i menuen under Scanpunkter →
                </button>
              </>
            )}

            {tab === "funktioner" && (
              <>
                <BoxesEditor config={config} edit={edit} />
                <Group
                  title="Navigation"
                  more={
                    <Field title={`Flyvetid mellem steder: ${((config.flyMs ?? 800) / 1000).toLocaleString("da-DK")} sek.`} hint="Standard 0,8 sek. Gælder når der flyves - også i Vis mig rundt og Find vej.">
                      <input type="range" min={300} max={3000} step={100} className="w-full accent-[#0071e3]" value={config.flyMs ?? 800} onChange={(e) => edit((d) => void (d.flyMs = Number(e.target.value)))} />
                    </Field>
                  }
                >
                <Field title="Bevægelse">
                  <Choice
                    value={config.navigation}
                    options={[
                      ["free", "Fri gang"],
                      ["points", "Kun menuens steder"],
                    ]}
                    onChange={(v) => edit((d) => void (d.navigation = v))}
                  />
                </Field>
                {config.navigation === "free" && (
                  <Toggle
                    on={Boolean(config.lockInHidden)}
                    onChange={(on) => edit((d) => void (on ? (d.lockInHidden = true) : delete d.lockInHidden))}
                    title="Låst inde i rummene"
                    hint="På gangene går man frit. De skjulte scanpunkter (Scanpunkter) kommer man kun ind i via menuen - og dér bliver man, til man vælger noget i menuen."
                  />
                )}
                {config.navigation === "free" && <ScanRoomsEditor config={config} edit={edit} map={scanMap} mpskinsHidden={mpskinsHidden} />}
                <Field title="Skift mellem steder">
                  <Choice
                    value={config.jump ?? "fly"}
                    options={[
                      ["fly", "Flyv"],
                      ["instant", "Skift direkte"],
                      ["fade", "Overblænding"],
                    ]}
                    onChange={(v) => edit((d) => void (d.jump = v))}
                  />
                </Field>
                </Group>
                <Group title="Zoom">
                  <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Hvor meget af rummet man ser. Telefonen står på højkant og viser mindre i bredden - zoom lidt ud dér, så man kan se rummet. Mindst 70 % - længere ud bliver billedet dårligt, og gæsten kan heller ikke selv zoome længere ud. En iPad på højkant bruger mobilens zoom.</p>
                  {(["desktop", "mobile"] as const).map((k) => {
                    const v = Math.max(0.7, config.zoom?.[k] ?? (k === "mobile" && config.mobileZoomLock ? 0.7 : 1));
                    return (
                      <Field key={k} title={`${k === "desktop" ? "Computer" : "Mobil"}: ${zoomLabel(v)}`}>
                        <div className="flex items-center gap-2 text-[12px] text-[#8e8e93]">
                          <span>Ud</span>
                          <input
                            type="range"
                            min={0.7}
                            max={2}
                            step={0.05}
                            className="flex-1 accent-[#0071e3]"
                            value={v}
                            onPointerDown={() => setDevice(k === "desktop" ? "computer" : "mobil")}
                            onFocus={() => setDevice(k === "desktop" ? "computer" : "mobil")}
                            onChange={(e) =>
                              edit((d) => {
                                const n = Number(e.target.value);
                                d.zoom = { ...d.zoom, [k]: n === 1 ? undefined : n };
                                if (d.zoom.desktop == null && d.zoom.mobile == null) d.zoom = undefined;
                              })
                            }
                          />
                          <span>Ind</span>
                        </div>
                      </Field>
                    );
                  })}
                  <Toggle on={Boolean(config.mobileZoomLock)} onChange={(on) => edit((d) => void (d.mobileZoomLock = on || undefined))} title="Lås zoom på mobil" hint="Gæsten kan ikke knibe-zoome - så man ikke ved et uheld zoomer helt ind." />
                </Group>
                <Group title="Ekstra">
                <Toggle
                  on={config.autoplay !== false}
                  onChange={(on) => edit((d) => void (on ? delete d.autoplay : (d.autoplay = false)))}
                  title="Start af sig selv på hjemmesider"
                  hint="Slået fra: på en hjemmeside viser touren et billede med en stor afspil-knap (som MPSkins). Intet hentes, før man trykker - og så åbner touren i fuld skærm (på en telefon i sin egen fane). Åbnes touren via sit eget link, starter den altid med det samme."
                />
                <Field
                  title="På en telefon, når touren sidder på en hjemmeside"
                  hint={
                    config.phoneEmbed === "inline"
                      ? "Touren bliver i rammen på siden, som på en computer."
                      : config.phoneEmbed === "play"
                        ? "Et billede med en stor afspil-knap - intet hentes, før man trykker, og så åbner touren i fuld skærm (på en iPhone i sin egen fane)."
                        : "Standard: touren loader i rammen, og første gang man trykker i den, går den i fuld skærm. En iPhone kan ikke gøre en ramme fuld skærm - dér viser touren en afspil-knap, der åbner den i fuld skærm i sin egen fane (som Matterport)."
                  }
                >
                  <Choice<"use" | "play" | "inline">
                    value={config.phoneEmbed ?? "use"}
                    options={[
                      ["use", "Fuld skærm ved brug"],
                      ["play", "Afspil-knap"],
                      ["inline", "I rammen"],
                    ]}
                    onChange={(v) => edit((d) => void (d.phoneEmbed = v === "use" ? undefined : v))}
                  />
                </Field>
                <Field
                  title="Baggrund bag afspil-knappen"
                  hint={
                    (config.playGate?.background ?? "auto") === "tour"
                      ? "Stil forhåndsvisningen der, hvor touren er flottest, og tryk Tag billede - det vises sløret bag navnet og knappen."
                      : config.playGate?.background === "image"
                        ? "Et billede af jeres eget, skarpt og med en mørk tone over, så teksten kan læses."
                        : config.playGate?.background === "color"
                          ? "Hovedfarven - roligt og hurtigt."
                          : "Ikke valgt: forsidens billede, hvis touren har et - ellers hovedfarven."
                  }
                >
                  <Choice<"color" | "tour" | "image">
                    value={config.playGate?.background ?? (config.cover?.image || config.places?.some((p) => p.image) ? "image" : "color")}
                    options={[
                      ["color", "Farve"],
                      ["tour", "Sløret tour"],
                      ["image", "Billede"],
                    ]}
                    onChange={(v) => edit((d) => void (d.playGate = { background: v, ...(v !== "color" && d.playGate?.image ? { image: d.playGate.image } : {}) }))}
                  />
                </Field>
                {config.playGate && config.playGate.background !== "color" && (
                  <PhotoPicker
                    image={config.playGate.image ?? ""}
                    onChange={(src) => edit((d) => void (d.playGate = { background: d.playGate?.background ?? "image", ...(src ? { image: src } : {}) }))}
                    preview={preview}
                    slug={slug}
                    photoKey="afspil-baggrund"
                  />
                )}
                <Toggle
                  on={Boolean(config.onboarding)}
                  onChange={(on) => edit((d) => void (d.onboarding = on || undefined))}
                  title="Hjælp, når man går ind"
                  hint='En kort "Sådan går du rundt", når man trykker Træd indenfor: træk for at kigge, tryk på cirklerne for at gå, menuen for at hoppe - og Vis mig rundt, hvis touren har den. Vises én gang pr. besøgende (i forhåndsvisningen hver gang).'
                />
                <Toggle on={Boolean(config.wayfinding)} onChange={(on) => edit((d) => void (d.wayfinding = on ? d.wayfinding ?? {} : undefined))} title="Find vej" hint="Vælg et rum, og touren går vejen derhen fra der, man står." />
                {config.wayfinding && (
                  <Field title="Teksten i Find vej" hint="Linjen under overskriften og teksten i søgefeltet - tomme = standardteksten. Oversættes med touren.">
                    <input className={input} placeholder="Vælg hvor du skal hen - så går touren vejen derhen fra der, hvor du står." value={config.wayfinding.lead ?? ""} onChange={(e) => edit((d) => void (d.wayfinding = { ...d.wayfinding, lead: e.target.value || undefined }))} />
                    <input className={`${input} mt-1.5`} placeholder={config.wayfinding.boxes ? "Søg rum eller boksnummer…" : "Søg…"} value={config.wayfinding.search ?? ""} onChange={(e) => edit((d) => void (d.wayfinding = { ...d.wayfinding, search: e.target.value || undefined }))} />
                  </Field>
                )}
                {config.wayfinding && <FindTargets config={config} edit={edit} preview={preview} />}
                {config.wayfinding && <FindBlocks config={config} edit={edit} preview={preview} />}
                {config.wayfinding && (
                  <Field title='Knap på "Du er fremme"' hint="Kortet, når Find vej er nået frem. Linket kan også være #live (listen med ledige), #kontakt (formularen) eller #vej.">
                    <Choice<"main" | "own" | "none">
                      value={config.wayfinding.arrive === false ? "none" : config.wayfinding.arrive ? "own" : "main"}
                      options={[
                        ["main", "Hovedknappen"],
                        ["own", "Egen knap"],
                        ["none", "Ingen"],
                      ]}
                      onChange={(v) =>
                        edit((d) => {
                          const main = d.cta.find((c) => c.primary);
                          d.wayfinding = { ...d.wayfinding, arrive: v === "none" ? false : v === "own" ? { label: main?.label ?? "Book", href: main?.href ?? "" } : undefined };
                        })
                      }
                    />
                    {config.wayfinding.arrive && (
                      <>
                        <input
                          className={input}
                          placeholder="Tekst på knappen"
                          value={config.wayfinding.arrive.label}
                          onChange={(e) => edit((d) => void (d.wayfinding = { ...d.wayfinding, arrive: { ...(d.wayfinding!.arrive as { label: string; href: string }), label: e.target.value } }))}
                        />
                        <LinkInput
                          value={config.wayfinding.arrive.href}
                          placeholder="https://… eller #live"
                          onChange={(href) => edit((d) => void (d.wayfinding = { ...d.wayfinding, arrive: { ...(d.wayfinding!.arrive as { label: string; href: string }), href } }))}
                        />
                      </>
                    )}
                    {!config.wayfinding.arrive && config.wayfinding.arrive !== false && (
                      <p className="px-1 text-[12px] text-[#8e8e93]">Nu: {config.cta.find((c) => c.primary)?.label ?? "ingen hovedknap"}</p>
                    )}
                  </Field>
                )}
                {config.wayfinding && (
                  <Field title='"Du er fremme" forsvinder' hint={config.wayfinding.arriveHide ? `Kortet går selv efter ${config.wayfinding.arriveHide} sekunder (eller når man lukker det).` : "Kortet bliver hængende, til man lukker det - som i dag."}>
                    <Choice<"stay" | "5" | "8">
                      value={config.wayfinding.arriveHide ? (String(config.wayfinding.arriveHide) as "5" | "8") : "stay"}
                      options={[
                        ["stay", "Bliver hængende"],
                        ["5", "Efter 5 sek."],
                        ["8", "Efter 8 sek."],
                      ]}
                      onChange={(v) => edit((d) => void (d.wayfinding = { ...d.wayfinding, arriveHide: v === "stay" ? undefined : Number(v) }))}
                    />
                  </Field>
                )}
                {config.wayfinding && (
                  <Field
                    title="Find vej træder til side for"
                    hint={(() => {
                      const vig = config.wayfinding.always === false ? FIND_ASIDE.map(([k]) => k) : (config.wayfinding.stepAside ?? []);
                      return vig.length
                        ? `Knappen gemmer sig, mens ${FIND_ASIDE.filter(([k]) => vig.includes(k)).map(([, l]) => l).join(", ")} vises - ellers står den der. Mens en historie afspilles, er den altid væk.`
                        : "Intet valgt: knappen står der altid - undtagen mens en historie afspilles. På en telefon rykker den op under menuen, så den ikke ligger oven i et kort.";
                    })()}
                  >
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {FIND_ASIDE.map(([k, label]) => {
                        const vig = config.wayfinding?.always === false ? FIND_ASIDE.map(([x]) => x) : (config.wayfinding?.stepAside ?? []);
                        return (
                          <label key={k} className="flex items-center gap-1.5 text-sm">
                            <input
                              type="checkbox"
                              checked={vig.includes(k)}
                              onChange={(e) =>
                                edit((d) => {
                                  const next = e.target.checked ? [...vig.filter((x) => x !== k), k] : vig.filter((x) => x !== k);
                                  d.wayfinding = { ...d.wayfinding, always: undefined, stepAside: next.length ? next : undefined };
                                })
                              }
                            />
                            {label}
                          </label>
                        );
                      })}
                    </div>
                  </Field>
                )}
                <Toggle on={Boolean(config.measure)} onChange={(on) => edit((d) => void (d.measure = on || undefined))} title="Vis mål" hint="En knap, der viser Matterports mål i rummet." />
                <Toggle on={Boolean(config.matterportUi)} onChange={(on) => edit((d) => void (d.matterportUi = on || undefined))} title="Behold Matterports egne knapper" hint="Normalt skjult - tourens egne knapper er brugerfladen." />
                </Group>
                <CommuteEditor config={config} edit={edit} />
                <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">
                  Tags på ting i rummet laves under Tags.
                </p>
              </>
            )}

            {tab === "datoer" && <DatesEditor config={config} edit={edit} />}
            {tab === "links" && (
              <>
                <Group title="Åbning">
                  <LinksOpenEditor config={config} edit={edit} />
                </Group>
                <Group title="Knapper">
                <CtaEditor cta={config.cta} live={Boolean(config.live)} form={Boolean(config.contactForm)} onChange={(cta) => edit((d) => void (d.cta = cta))} />
                </Group>
                <Group title="Faste knapper i højre side">
                  <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Op til 3 knapper, der sidder fast ude i højre kant hele tiden - som &quot;Tilmeld dig som elev&quot; på mange skolers hjemmesider. Den første er i hovedfarven, de andre hvide. Skjules, mens velkomsten, menuen eller en rundvisning er åben.</p>
                  {sideCtas(config).map((b, i) => {
                    const put = (patch: Partial<SideCta> | null) =>
                      edit((d) => {
                        const list = sideCtas(d).map((x, j) => (j === i ? (patch ? { ...x, ...patch } : null) : x)).filter((x): x is SideCta => Boolean(x));
                        d.sideCta = list.length ? list : undefined;
                      });
                    return (
                      <div key={i} className="space-y-1.5 rounded-xl bg-white p-2.5 ring-1 ring-black/[.06]">
                        <div className="flex items-center gap-2">
                          <input className={input} placeholder="Tilmeld dig som elev" value={b.label} onChange={(e) => put({ label: e.target.value })} />
                          <button type="button" aria-label="Fjern knappen" className="flex-none px-1 text-[18px] leading-none text-[#ff3b30]" onClick={() => put(null)}>
                            ×
                          </button>
                        </div>
                        <LinkInput value={b.href} onChange={(href) => put({ href })} />
                        <Choice<"person" | "calendar" | "phone" | "mail" | "arrow" | "none">
                          value={b.icon ?? "arrow"}
                          options={[
                            ["person", "Tilmeld"],
                            ["calendar", "Kalender"],
                            ["phone", "Telefon"],
                            ["mail", "Mail"],
                            ["arrow", "Pil"],
                            ["none", "Intet"],
                          ]}
                          onChange={(icon) => put({ icon })}
                        />
                        <Toggle on={b.phone !== false} onChange={(on) => put({ phone: on ? undefined : false })} title="Også på telefon" />
                      </div>
                    );
                  })}
                  {sideCtas(config).length < 3 && (
                    <button
                      type="button"
                      className="px-1 text-left text-[13px] font-medium text-[#0071e3] hover:underline"
                      onClick={() =>
                        edit((d) => {
                          const first = !sideCtas(d).length;
                          const main = d.cta.find((c) => c.primary);
                          // A new one starts with the label and link filled in (the main button's, for the first) - an empty one isn't shown.
                          d.sideCta = [...sideCtas(d), { label: first ? (main?.label ?? "Book en rundvisning") : "Kontakt os", href: first ? (main?.href ?? "#kontakt") : "#kontakt", icon: first ? "person" : "mail" }];
                        })
                      }
                    >
                      + Tilføj knap i højre side
                    </button>
                  )}
                </Group>
                <Group title="Kontakt">
                <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Vises nederst i menuen. Udfyld kun det, kunden vil have vist.</p>
                {(
                  [
                    ["phone", "Telefon", "Fx 75 75 75 84", "tel"],
                    ["email", "E-mail", "Fx info@kunde.dk", "email"],
                    ["address", "Adresse", "Fx Egelykkevej 2, 9310 Vodskov", "text"],
                  ] as const
                ).map(([k, text, example, type]) => (
                  <Field key={k} title={text} hint={k === "address" ? "Bliver et link, der åbner adressen i Google Maps." : undefined}>
                    <input
                      type={type}
                      className={input}
                      placeholder={example}
                      value={config.contact?.[k] ?? ""}
                      onChange={(e) => edit((d) => void (d.contact = { ...d.contact, [k]: e.target.value || undefined }))}
                      onBlur={(e) => k === "phone" && e.target.value && edit((d) => void (d.contact = { ...d.contact, phone: formatPhone(e.target.value) }))}
                    />
                  </Field>
                ))}
                <Field title="Åbningstider" hint='Står under kontaktoplysningerne med "Åbent nu, lukker 23.00", når dage og tider kan læses. Én række for hele ugen ("Mandag - søndag" · "05.00 - 23.00") eller én pr. dag.'>
                  <div className="space-y-1.5">
                    {(config.contact?.hours ?? []).map((h, i) => {
                      const setRow = (patch: Partial<{ days: string; time: string }>) =>
                        edit((d) => void (d.contact = { ...d.contact, hours: (d.contact?.hours ?? []).map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
                      return (
                        <div key={i} className="flex items-center gap-1.5">
                          <input className={input} placeholder="Mandag - søndag" value={h.days} onChange={(e) => setRow({ days: e.target.value })} />
                          <input className={`${input} w-36 flex-none`} placeholder="05.00 - 23.00" value={h.time} onChange={(e) => setRow({ time: e.target.value })} />
                          <button
                            type="button"
                            aria-label="Fjern rækken"
                            className="flex-none px-1 text-[18px] leading-none text-[#ff3b30]"
                            onClick={() =>
                              edit((d) => {
                                const hours = (d.contact?.hours ?? []).filter((_, j) => j !== i);
                                d.contact = { ...d.contact, hours: hours.length ? hours : undefined, ...(hours.length ? {} : { hoursNote: undefined }) };
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        className="px-1 text-[13px] font-medium text-[#0071e3] hover:underline"
                        onClick={() => edit((d) => void (d.contact = { ...d.contact, hours: [...(d.contact?.hours ?? []), { days: d.contact?.hours?.length ? "" : "Mandag - søndag", time: "" }] }))}
                      >
                        + Tilføj række
                      </button>
                      {!config.contact?.hours?.length && (
                        <button
                          type="button"
                          className="px-1 text-[13px] font-medium text-[#0071e3] hover:underline"
                          onClick={() => edit((d) => void (d.contact = { ...d.contact, hours: ["Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag", "Søndag"].map((days) => ({ days, time: "" })) }))}
                        >
                          + Én pr. dag
                        </button>
                      )}
                    </div>
                    {config.contact?.hours?.length ? (
                      <input
                        className={input}
                        placeholder="Lille linje under (valgfri) - fx Bemandet hverdage 9-12 og 16-19"
                        value={config.contact.hoursNote ?? ""}
                        onChange={(e) => edit((d) => void (d.contact = { ...d.contact, hoursNote: e.target.value || undefined }))}
                      />
                    ) : null}
                  </div>
                </Field>
                <Field title="Sociale medier" hint="Vises som ikoner nederst i menuen. Udfyld linket til dem, kunden vil have vist.">
                  <div className="space-y-1.5">
                    {SOCIALS.map((so) => {
                      // The old single Instagram field shows (and is moved over) here.
                      const value = config.contact?.social?.[so.kind] ?? (so.kind === "instagram" ? config.contact?.instagram : undefined) ?? "";
                      const setSocial = (v: string | undefined) =>
                        edit((d) => {
                          const social = { ...d.contact?.social, [so.kind]: v };
                          if (!v) delete social[so.kind];
                          const next = { ...d.contact, social: Object.keys(social).length ? social : undefined };
                          if (so.kind === "instagram") delete next.instagram;
                          d.contact = next;
                        });
                      return (
                        <label key={so.kind} className="flex items-center gap-2">
                          <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${value ? "text-[#1d1d1f]" : "text-[#c7c7cc]"}`} title={so.name}>
                            <svg viewBox="0 0 24 24" fill="currentColor" className="h-6 w-6" dangerouslySetInnerHTML={{ __html: so.icon }} />
                          </span>
                          <input
                            type="url"
                            className={input}
                            placeholder={`${so.name} - fx ${so.example}`}
                            value={value}
                            onChange={(e) => setSocial(e.target.value || undefined)}
                            onBlur={(e) => e.target.value && setSocial(withProtocol(e.target.value))}
                          />
                        </label>
                      );
                    })}
                  </div>
                </Field>
                {config.contact?.mapUrl && (
                  <Field title="Eget kort-link" hint="Bruges i stedet for Google Maps-linket. Tøm feltet for at bruge adressen.">
                    <input className={input} value={config.contact.mapUrl} onChange={(e) => edit((d) => void (d.contact = { ...d.contact, mapUrl: e.target.value || undefined }))} onBlur={(e) => e.target.value && edit((d) => void (d.contact = { ...d.contact, mapUrl: withProtocol(e.target.value) }))} />
                  </Field>
                )}
                </Group>
                {(() => {
                  // One e-mail (the contact e-mail above - a different one only behind ⚙) and one place to choose where "Skriv til os" is.
                  const form = config.contactForm;
                  const mains = config.cta.map((c, i) => ({ c, i })).filter(({ c }) => c.href === "#kontakt");
                  const inBox = form ? (form.inBox ?? !mains.length) : false;
                  const inMenu = config.menu.some((m) => ("items" in m ? m.items.some((i) => i[1] === "#kontakt") : m.href === "#kontakt"));
                  const ownTo = Boolean(form?.to && form.to !== config.contact?.email);
                  const toField = form && (
                    <Field title="Send beskederne til en anden e-mail" hint={config.contact?.email ? `Tom: kontakt-mailen (${config.contact.email}).` : "Kunden har ingen kontakt-e-mail ovenfor - skriv den her eller dér."}>
                      <input type="email" className={input} placeholder={config.contact?.email || "Fx info@kunde.dk"} value={form.to} onChange={(e) => edit((d) => void (d.contactForm = { ...d.contactForm!, to: e.target.value.trim() }))} />
                    </Field>
                  );
                  return (
                    <Group title="Kontaktformular i touren" more={form && config.contact?.email && !ownTo ? toField : undefined}>
                      <Toggle
                        on={Boolean(form)}
                        onChange={(on) => edit((d) => void (d.contactForm = on ? { to: "" } : undefined))}
                        title='"Skriv til os" inde i touren'
                        hint={`Gæsten skriver navn, e-mail, telefon og besked i touren og trykker Send. Vi sender den fra kontaktformular@nextview360.dk til ${config.contact?.email || "kundens kontakt-mail"}, med gæstens e-mail som svar-adresse - kunden trykker bare Svar. Beskeden gemmes ikke hos os.`}
                      />
                      {form && (
                        <>
                          {(!config.contact?.email || ownTo) && toField}
                          <Field title="Overskrift">
                            <input className={input} placeholder="Skriv til os" value={form.title ?? ""} onChange={(e) => edit((d) => void (d.contactForm = { ...d.contactForm!, title: e.target.value || undefined }))} />
                          </Field>
                          <Field title="Kort tekst (valgfri)">
                            <input className={input} placeholder="Fx Vi svarer inden for en dag." value={form.lead ?? ""} onChange={(e) => edit((d) => void (d.contactForm = { ...d.contactForm!, lead: e.target.value || undefined }))} />
                          </Field>
                          <Toggle on={form.phone !== false} onChange={(on) => edit((d) => void (d.contactForm = { ...d.contactForm!, phone: on ? undefined : false }))} title="Felt til telefonnummer" />
                          <Field
                            title='Hvor "Skriv til os" vises'
                            hint={mains.length ? `Hovedknappen "${mains[0].c.label}" åbner også formularen (sættes under Knapper). Vælg kontaktboksen med, og giv knapperne forskellig tekst.` : "Eller giv en knap linket #kontakt under Knapper."}
                          >
                            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                              <label className="flex items-center gap-1.5 text-sm">
                                <input type="checkbox" checked={inBox} onChange={(e) => edit((d) => void (d.contactForm = { ...d.contactForm!, inBox: e.target.checked === !mains.length ? undefined : e.target.checked }))} />I kontaktboksen
                              </label>
                              <label className="flex items-center gap-1.5 text-sm">
                                <input
                                  type="checkbox"
                                  checked={inMenu}
                                  onChange={(e) =>
                                    edit((d) => {
                                      if (e.target.checked) d.menu.push({ title: d.contactForm?.title || "Skriv til os", href: "#kontakt" });
                                      else d.menu = d.menu.filter((m) => "items" in m || m.href !== "#kontakt").map((m) => ("items" in m ? { ...m, items: m.items.filter((i) => i[1] !== "#kontakt") } : m));
                                    })
                                  }
                                />
                                I menuen
                              </label>
                            </div>
                          </Field>
                          {mains.map(({ c, i }) => (
                            <Field key={i} title="Tekst på hovedknappen">
                              <input className={input} value={c.label} onChange={(e) => edit((d) => void (d.cta = d.cta.map((x, j) => (j === i ? { ...x, label: e.target.value } : x))))} />
                            </Field>
                          ))}
                          {inBox && (
                            <Field title="Tekst på knappen i kontaktboksen" hint="Tom: formularens overskrift - eller &quot;Skriv til os&quot;, hvis hovedknappen siger det samme.">
                              <input className={input} placeholder="Skriv til os" value={form.boxLabel ?? ""} onChange={(e) => edit((d) => void (d.contactForm = { ...d.contactForm!, boxLabel: e.target.value || undefined }))} />
                            </Field>
                          )}
                          <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">I forhåndsvisningen kan formularen prøves, men intet sendes.</p>
                        </>
                      )}
                    </Group>
                  );
                })()}
              </>
            )}

            {tab === "avanceret" && (
              <>
                <Group title="Eget design (CSS)">
                  <p className="text-[12px] leading-snug text-[#8e8e93]">Til det, felterne ikke dækker - fx runde former eller en helt bestemt stil. Lettest: bed nextviewAI om det (&quot;gør knapperne runde og giv menuen glas-effekt&quot;), så skrives det her.</p>
                  <textarea
                    className="h-40 w-full rounded-xl border-0 bg-[#1d1d1f] p-3 font-mono text-[11.5px] leading-relaxed text-[#f5f5f7] outline-none focus:ring-2 focus:ring-[#0071e3]"
                    spellCheck={false}
                    placeholder=".hv-btn { border-radius: 999px; }"
                    value={config.customCss ?? ""}
                    onChange={(e) => edit((d) => void (d.customCss = e.target.value || undefined))}
                  />
                </Group>
                <p className="px-1 text-[13px] leading-snug text-[#6e6e73]">Hele opsætningen. Ret direkte her for alt det, der endnu ikke har sine egne felter (velkomstens fliser, punkter, steder, guidet tur, infopunkter…).</p>
                <textarea
                  className="h-[60vh] w-full rounded-2xl border-0 bg-[#1d1d1f] p-4 font-mono text-[11.5px] leading-relaxed text-[#f5f5f7] shadow-inner outline-none focus:ring-2 focus:ring-[#0071e3]"
                  spellCheck={false}
                  value={json ?? JSON.stringify(config, null, 2)}
                  onChange={(e) => setJson(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={json == null}
                    className="rounded-full bg-[#0071e3] px-4 py-1.5 text-[14px] font-medium text-white disabled:opacity-40"
                    onClick={() => {
                      try {
                        const parsed = JSON.parse(json!) as TourConfig;
                        setConfig(parsed);
                        setDirty(true);
                        setJson(null);
                        setMsg({ ok: true, text: "Anvendt - husk at gemme." });
                      } catch (err) {
                        setMsg({ ok: false, text: `Ikke gyldig JSON: ${err instanceof Error ? err.message : err}` });
                      }
                    }}
                  >
                    Anvend
                  </button>
                  {json != null && (
                    <button type="button" className="rounded-full px-4 py-1.5 text-[14px] text-[#0071e3] hover:bg-[#0071e3]/10" onClick={() => setJson(null)}>
                      Fortryd
                    </button>
                  )}
                </div>
                <RestartTour slug={slug} name={config.title} published={published || onCloudflare} deal={deal} />
                <DeleteTour slug={slug} name={config.title} published={published} />
              </>
            )}

            {tab === "versioner" && (
              <ul className="divide-y divide-black/[.06] overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">
                {versions.map((v, i) => (
                  <li key={v.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-[15px] text-[#1d1d1f]">
                        {when(v.at)} {i === 0 && <span className="ml-1 rounded-full bg-[#34c759]/15 px-2 py-0.5 text-[11px] font-medium text-[#248a3d]">Nuværende</span>}
                      </div>
                      <div className="text-[12px] text-[#8e8e93]">
                        {v.by ?? "Ukendt"}
                        {v.note ? ` · ${v.note}` : ""}
                      </div>
                    </div>
                    {i > 0 && (
                      <button
                        type="button"
                        disabled={pending}
                        className="flex-none rounded-full bg-[#f2f2f7] px-3 py-1 text-[13px] font-medium text-[#0071e3] hover:bg-[#e8e8ed]"
                        onClick={() =>
                          start(async () => {
                            if (dirty && !confirm("Du har ændringer, der ikke er gemt. Gendan alligevel?")) return;
                            const r = await restoreTourVersion(v.id);
                            if (!r.ok) return setMsg({ ok: false, text: r.error });
                            setMsg({ ok: true, text: "Versionen er gendannet." });
                            setDirty(false);
                            setPreviewKey((k) => k + 1);
                            router.refresh();
                            window.location.reload();
                          })
                        }
                      >
                        Gendan
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          )}
        </div>

        {/* Preview */}
        <div className={`${pane === "preview" ? "flex" : "hidden md:flex"} relative min-w-0 flex-1 flex-col p-2 md:p-3 md:pl-4`}>
          <button type="button" onClick={() => setPane("settings")} className="mb-2 flex items-center gap-0.5 self-start rounded-lg px-1 py-1 text-[15px] text-[#0071e3] md:hidden">
            <Icon d='<path d="M15 5l-7 7 7 7"/>' className="h-4 w-4" />
            {TABS.find(([t]) => t === tab)?.[1]}
          </button>
          <div className="mb-2 flex flex-wrap items-center gap-2 md:mb-3 md:gap-3">
            <div className="w-full md:w-80">
              <Choice
                value={device}
                options={[
                  ["computer", "Computer"],
                  ["mobil", "Mobil"],
                  ["site", "På hjemmeside"],
                ]}
                onChange={setDevice}
              />
            </div>
            {device === "site" && (
              <div className="w-40">
                <Choice
                  value={siteWidth}
                  options={[
                    ["computer", "Bred"],
                    ["mobil", "Mobil"],
                  ]}
                  onChange={setSiteWidth}
                />
              </div>
            )}
            <span className="hidden text-[12px] text-[#8e8e93] md:inline">{dirty ? "Live · ikke gemt endnu" : "Som den er gemt"}</span>
            <button type="button" onClick={() => setPreviewKey((k) => k + 1)} className="ml-auto rounded-full px-3 py-1 text-[13px] text-[#0071e3] hover:bg-[#0071e3]/10" title="Start touren forfra (fx for at se en ny velkomst)">
              Start forfra
            </button>
            <button type="button" onClick={openBig} className="flex items-center gap-1 rounded-full px-3 py-1 text-[13px] text-[#0071e3] hover:bg-[#0071e3]/10" title="Se forhåndsvisningen i stor skærm">
              <Icon d='<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>' className="h-3.5 w-3.5" />
              Stor skærm
            </button>
          </div>
          {big && <div className="fixed inset-0 z-[59] bg-black" onClick={closeBig} aria-hidden />}
          {/* The same element grows to fill the screen - the tour isn't reloaded, it stays where it is. */}
          <div ref={bigBox} className={big ? "fixed inset-0 z-[60] flex items-center justify-center bg-black" : "flex min-h-0 flex-1 items-center justify-center"}>
            {big && (
              <button
                type="button"
                onClick={closeBig}
                className={`absolute left-1/2 top-1 z-10 flex -translate-x-1/2 transition-opacity duration-500 ${bigHint ? "opacity-100" : "pointer-events-none opacity-0"} items-center gap-1.5 rounded-full bg-[#1d1d1f] px-3 py-1 text-[12px] font-medium text-white shadow-lg`}
              >
                Luk stor skærm <span className="text-[#8e8e93]">Esc</span>
              </button>
            )}
            {device === "site" ? (
              <SitePreview config={config} size={embed} width={siteWidth}>
                <iframe ref={frame} key={previewKey} onLoad={sleepIfHidden} title="Forhåndsvisning" src={`/arpo/tour-lab/${slug}`} className="h-full w-full bg-black" allow="fullscreen; xr-spatial-tracking; autoplay; clipboard-write" />
              </SitePreview>
            ) : (
              // Computer and phone share one frame, so switching between them (or grabbing a zoom slider) only changes the
              // frame around the tour - the tour itself isn't reloaded and stays where it is.
              <DeviceFrame phone={device === "mobil"} big={big} address={tourUrl(slug, "").replace(/^https?:\/\//, "") || `/t/${slug}`}>
                <iframe ref={frame} key={previewKey} onLoad={sleepIfHidden} title="Forhåndsvisning" src={`/arpo/tour-lab/${slug}`} className="h-full w-full bg-black" allow="fullscreen; xr-spatial-tracking; autoplay; clipboard-write" />
              </DeviceFrame>
            )}
          </div>

        </div>
      </div>
      </SafeArea>
    </div>
    </LinkOpenContext.Provider>
    </FilesContext.Provider>
    </AskAiContext.Provider>
  );
}

type ChatMsg = { role: "user" | "assistant"; text: string; images?: string[]; /** Where Arpo keeps the pictures sent (from nextviewAI's answer) - told again in later messages. */ imageUrls?: string[]; error?: boolean; changed?: number; before?: TourConfig; undone?: boolean; remembered?: string[]; forgot?: string[]; /** Notes nextviewAI asks whether to remember - and what the user answered (by index). */ askRemember?: MemoryNote[]; answered?: Record<number, "ja" | "nej"> };

/** A picture made small enough to send to nextviewAI (longest side 1600 px, JPEG) - as a data URL. */
/**
 * The sections down the left (on a phone: the first screen) with the search
 * over them. Its own component, so typing in the search only redraws this
 * list - not the whole editor and its preview.
 */
/** nextviewAI's memory under the chat - not drawn again while one types. */
const MemoryPanel = memo(AiMemoryPanel);

/** The sections for something the tour hasn't got (yet) - "ikke i brug" in the list, so a removed feature doesn't look like it's still there. */
function unusedTabs(c: TourConfig): string {
  const off: Tab[] = [];
  if (!c.lineDays?.lines.length) off.push("linjedag");
  if (!c.schedule) off.push("skema");
  if (!c.staging?.length) off.push("staging");
  if (!c.live) off.push("live");
  if (!c.info?.length) off.push("tags");
  if (!c.placeCards?.length) off.push("kort");
  return off.join(",");
}

/** "+ N ikke i brug" folded out or not - kept on this computer. */
const navOffSubscribe = (cb: () => void) => {
  window.addEventListener("editor-nav-off", cb);
  return () => window.removeEventListener("editor-nav-off", cb);
};
const navOffRead = () => {
  try {
    return localStorage.getItem("editor-nav-off") === "1";
  } catch {
    return false;
  }
};

const SectionNav = memo(function SectionNav({ tab, menu, feedbackOpen, unused, onPick, className, hidden }: { tab: Tab; menu: MenuEntry[]; feedbackOpen: number; unused: string; onPick: (t: Tab) => void; className: string; hidden: Tab[] }) {
  const [search, setSearch] = useState("");
  const found = useMemo(() => searchTabs(search, menu).filter((f) => !hidden.includes(f.tab)), [search, menu, hidden]);
  // The sections as headed in TABS (the first, nextviewAI, without a heading) - the order stays as it is.
  const sections = useMemo(() => {
    const out: { heading: string; tabs: (typeof TABS)[number][] }[] = [];
    for (const row of TABS.filter(([t]) => !hidden.includes(t))) {
      if (row[3] || !out.length) out.push({ heading: row[3] ?? "", tabs: [] });
      out[out.length - 1].tabs.push(row);
    }
    return out;
  }, [hidden]);
  const offList = unused.split(",").filter(Boolean);
  // Features not in use fold away into one quiet line per section; "Mere" folds away too - remembered on this computer.
  const showOff = useSyncExternalStore(navOffSubscribe, navOffRead, () => false);
  const toggleOff = () => {
    try {
      localStorage.setItem("editor-nav-off", showOff ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event("editor-nav-off"));
  };
  const [openMore, setOpenMore] = useState(false);
  return (
    <nav className={`${className} min-h-0 w-full flex-none flex-col md:w-[210px] gap-0.5 overflow-y-auto overscroll-contain p-3`}>
      <div className="relative mb-1.5">
        <Icon d='<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>' className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8e8e93]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSearch("");
            if (e.key === "Enter" && found[0]) {
              onPick(found[0].tab);
              setSearch("");
            }
          }}
          placeholder="Søg i funktioner og menu"
          className="w-full rounded-[9px] bg-black/[.05] py-[7px] pl-8 pr-2 text-[13px] outline-none placeholder:text-[#8e8e93] focus:bg-white focus:ring-2 focus:ring-[#0071e3]/40"
        />
      </div>
      {search.trim() &&
        (found.length ? (
          found.map((f, i) => (
            <button
              key={`${f.tab}-${f.label}-${i}`}
              type="button"
              onClick={() => {
                onPick(f.tab);
                setSearch("");
              }}
              className="rounded-[9px] px-2.5 py-[6px] text-left hover:bg-black/[.04]"
            >
              <span className="block text-[14px] text-[#1d1d1f]">{f.label}</span>
              {f.section && <span className="block text-[11px] text-[#8e8e93]">{f.section}</span>}
            </button>
          ))
        ) : (
          <p className="px-2.5 py-2 text-[12px] text-[#8e8e93]">Intet fundet - prøv et andet ord, eller spørg nextviewAI.</p>
        ))}
      {!search.trim() &&
        sections.map((sec) => {
          const off = sec.tabs.filter(([t]) => offList.includes(t) && t !== tab);
          const on = sec.tabs.filter((x) => !off.includes(x));
          const more = sec.heading === "Mere";
          const folded = more ? !openMore && !sec.tabs.some(([t]) => t === tab) : !showOff;
          return (
            <div key={sec.heading || "top"} className="contents">
              {sec.heading &&
                (more ? (
                  <button type="button" onClick={() => setOpenMore((o) => !o)} className="mt-3 flex items-center justify-between px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8e8e93] hover:text-[#6e6e73]">
                    {sec.heading}
                    <span className={`text-[10px] transition ${folded ? "" : "rotate-180"}`} aria-hidden>
                      ▾
                    </span>
                  </button>
                ) : (
                  <div className="mt-3 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8e8e93]">{sec.heading}</div>
                ))}
              {(more && folded ? [] : more ? sec.tabs : folded ? on : sec.tabs).map(([t, text, icon]) => {
                const unusedTab = offList.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onPick(t)}
                    title={unusedTab ? `${text}: ikke i brug i touren endnu - åbn for at slå det til` : undefined}
                    className={`group flex items-center gap-2.5 rounded-[9px] px-2 py-[5px] text-left text-[14px] transition ${tab === t ? "bg-white font-medium text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,.08)]" : "text-[#1d1d1f]/80 hover:bg-black/[.04]"}`}
                  >
                    <span className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[7px] transition ${tab === t ? "bg-[#0071e3] text-white" : unusedTab ? "bg-transparent text-[#aeaeb2] ring-1 ring-black/[.05]" : "bg-white text-[#6e6e73] ring-1 ring-black/[.06] group-hover:text-[#1d1d1f]"}`}>
                      <Icon d={icon} className="h-[15px] w-[15px]" />
                    </span>
                    <span className={`min-w-0 truncate ${unusedTab && tab !== t ? "text-[#1d1d1f]/40" : ""}`}>{text}</span>
                    {t === "feedback" && feedbackOpen > 0 && <span className="ml-auto rounded-full bg-[#ff9500] px-1.5 text-[11px] font-semibold text-white">{feedbackOpen}</span>}
                  </button>
                );
              })}
              {!more && off.length > 0 && (
                <button type="button" onClick={toggleOff} title={showOff ? undefined : off.map(([, text]) => text).join(", ")} className="px-2.5 py-[3px] text-left text-[12px] text-[#8e8e93] hover:text-[#0071e3]">
                  {showOff ? "Skjul dem, der ikke er i brug" : `+ ${off.length} ikke i brug`}
                </button>
              )}
            </div>
          );
        })}
    </nav>
  );
});

/** How many pictures one chat message can carry (a day on a line can take many). */
const MAX_CHAT_IMAGES = 30;

const SUGGESTIONS = ["Gør det helt enkelt - få store knapper og én menu", "Tilføj en knap til booking", "Gør farverne mørkere og mere eksklusive", "Ryd op i menuen, så den er nemmere at overskue"];

/**
 * Claude in the editor: write what should change, Claude makes the edit, and
 * the preview shows it at once - nothing is saved until "Gem", and each
 * answer can be undone on its own.
 */
function ClaudePanel({
  ask,
  config,
  chat,
  setChat,
  ready: initiallyReady,
  onApply,
  preview,
}: {
  /** The preview: where it stands is sent along with each message ("som er i forhåndsvisningen nu"). */
  preview?: PreviewApi;
  /** A request from elsewhere in the editor (a suggestion from Resultater) - sent as if typed. */
  ask?: { request: string; at: number; images?: string[] } | null;
  config: TourConfig;
  chat: ChatMsg[];
  setChat: React.Dispatch<React.SetStateAction<ChatMsg[]>>;
  ready: boolean;
  onApply: (c: TourConfig) => void;
}) {
  const [ready, setReady] = useState(initiallyReady);
  const [text, setText] = useState("");
  /** "@" typed: the places, points and features to pick from - picked, "@Name" goes into the message. */
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [mentionIndex, setMentionAt] = useState(0);
  const mentionHits = mention ? matchTargets(tourTargets(config), mention.query) : [];
  function pickMention(t: Target) {
    if (!mention) return;
    const end = mention.start + 1 + mention.query.length;
    setText((x) => `${x.slice(0, mention.start)}@${t.label} ${x.slice(end)}`);
    setMention(null);
  }
  /**
   * Pictures to send with the next message (pasted, dropped or picked) - up to MAX_CHAT_IMAGES. Each is made light
   * and kept with the tour's files as it's added, so only its address goes with the message (20 photos at once
   * would be too big to send along), and nextviewAI can put it straight into the tour.
   */
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const files = useContext(FilesContext);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  /** PDFs to send with the next message (a customer's corrections …) - nextviewAI reads them. At most 3, 20 MB each. */
  const [docs, setDocs] = useState<{ url: string; name: string }[]>([]);
  async function addImages(list: Iterable<File>) {
    const all = [...list];
    const pdfs = all.filter((f) => f.type === "application/pdf").slice(0, Math.max(0, 3 - docs.length));
    for (const f of pdfs) {
      if (f.size > 20_000_000) {
        setUploadError(`${f.name} er over 20 MB.`);
        continue;
      }
      setUploading((n) => n + 1);
      const url = await uploadToTour(files.slug, f, files.blob).catch((err: unknown) => (setUploadError(`${f.name} kunne ikke uploades (${err instanceof Error ? err.message : err}).`), null));
      setUploading((n) => n - 1);
      if (url) setDocs((d) => [...d, { url, name: f.name }].slice(0, 3));
    }
    const pics = all.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, MAX_CHAT_IMAGES - images.length - uploading));
    if (!pics.length) return;
    setUploadError(null);
    setUploading((n) => n + pics.length);
    // A few at a time - in the order they were picked.
    for (let i = 0; i < pics.length; i += 3) {
      const made = await Promise.all(
        pics.slice(i, i + 3).map((f) =>
          shrinkPhoto(f, 2400)
            .then((small) => uploadToTour(files.slug, small, files.blob))
            .catch((err: unknown) => (setUploadError(`Et billede kunne ikke uploades (${err instanceof Error ? err.message : err}).`), null))
        )
      );
      setUploading((n) => n - made.length);
      setImages((now) => [...new Set([...now, ...made.filter((x): x is string => Boolean(x))])].slice(0, MAX_CHAT_IMAGES));
    }
  }
  /** The question nextviewAI is answering now (its number) - Stop throws its answer away, so nothing is changed. */
  const runRef = useRef(0);
  const [waiting, setWaiting] = useState<{ id: number; text: string; images: string[] } | null>(null);
  const pending = Boolean(waiting);
  const [learned, setLearned] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  // A block body on purpose: newer Chrome returns a promise from scrollIntoView, and an effect must return nothing (or a cleanup).
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, pending]);

  function send(request: string, extraPics?: string[]) {
    const pics = extraPics ?? images;
    const sentDocs = docs;
    const ask = request.trim() || (sentDocs.length ? "Lav rettelserne fra PDF'en" : pics.length ? (pics.length === 1 ? "Se billedet" : "Se billederne") : "");
    if (!ask || pending || uploading) return;
    const history: ChatTurn[] = chat
      .filter((m) => !m.error)
      .map((m) => ({
        role: m.role,
        text: m.images?.length
          ? `${m.text}\n(${m.images.length === 1 ? "sendte et billede" : `sendte ${m.images.length} billeder`}${m.imageUrls?.length ? ` - gemt hos os, brug adresserne direkte i opsætningen: ${m.imageUrls.map((u, i) => `Billede ${i + 1}: ${u}`).join(", ")}` : ""})`
          : m.text,
      }));
    setChat((c) => [...c, { role: "user", text: sentDocs.length ? `${ask}\n📄 ${sentDocs.map((d) => d.name).join(", ")}` : ask, images: pics.length ? pics : undefined }]);
    setText("");
    setImages([]);
    setDocs([]);
    const before = config;
    const id = ++runRef.current;
    setWaiting({ id, text: request, images: pics });
    // Stopped (or a newer question) in the meantime: the answer is thrown away - nothing changes.
    const live = () => runRef.current === id;
    void (async () => {
      // "@Name" in the message: nextviewAI is told exactly which place, point or feature it means (and its link).
      const named = tourTargets(config).filter((t) => ask.includes(`@${t.label}`));
      // Where the preview stands right now (place + the way it looks) - so "det, der er i forhåndsvisningen nu" means something. A short wait at most.
      const here = preview ? await Promise.race([preview.view().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 2500))]) : null;
      const at = here?.href ? `\n\n(Forhåndsvisningen står lige nu her: ${here.room ? `"${here.room}", ` : ""}linket ${here.href} - med den retning, den kigger. Siger brugeren "her", "det jeg ser" eller "som i forhåndsvisningen", er det dette sted.)` : "";
      const sent = (named.length ? `${ask}\n\n(@-henvisninger: ${named.map((t) => `@${t.label} = ${t.kind.toLowerCase()} med linket ${t.href}`).join("; ")})` : ask) + at;
      const r = await askClaudeForTour(config, history, sent, pics, sentDocs.map((d) => d.url)).catch((err: unknown) => ({ ok: false as const, error: `Kunne ikke nå nextviewAI (${err instanceof Error ? err.message : err}) - prøv igen.` }));
      if (!live()) return;
      setWaiting(null);
      if (!r.ok) {
        // A revoked/changed key: ask for the new one right here.
        if (r.error.startsWith("nextviewAI-nøglen")) setReady(false);
        return setChat((c) => [...c, { role: "assistant", text: r.error, error: true }]);
      }
      // The pictures are kept now - their addresses go with this message in the history, so a later message can use them.
      if (r.imageUrls?.length) setChat((c) => c.map((m, i) => (i === c.length - 1 && m.role === "user" && m.images?.length ? { ...m, imageUrls: r.imageUrls } : m)));
      if (r.changed) onApply(r.config);
      if (r.remembered.length || r.forgot.length) setLearned((n) => n + 1);
      setChat((c) => [...c, { role: "assistant", text: r.reply, changed: r.changed, before: r.changed ? before : undefined, remembered: r.remembered, forgot: r.forgot, askRemember: r.askRemember }]);
    })().finally(() => live() && setWaiting(null));
  }

  /** Stop: nextviewAI's answer to the last message is thrown away (nothing changes), and the message is back in the box to be put right. */
  function stop() {
    if (!waiting) return;
    runRef.current++;
    const w = waiting;
    setWaiting(null);
    setChat((c) => {
      // The sent message goes back into the box - taken out of the conversation, as if it was never sent.
      const at = c.map((m) => m.role).lastIndexOf("user");
      return at >= 0 ? [...c.slice(0, at), ...c.slice(at + 1), { role: "assistant", text: "Stoppet - intet er ændret. Ret beskeden, og send den igen.", error: true }] : c;
    });
    setText(w.text);
    setImages(w.images);
  }

  // A suggestion from Resultater: sent once, as if typed (after the render, so not from inside the effect itself).
  const asked = useRef(0);
  useEffect(() => {
    if (!ask || asked.current === ask.at) return;
    asked.current = ask.at;
    requestAnimationFrame(() => send(ask.request, ask.images));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  /*
   * The conversation, drawn again only when it changes - not on every letter
   * typed in the box below (a long chat made typing slow, on a phone above all).
   */
  const sendRef = useRef(send);
  const applyRef = useRef(onApply);
  useEffect(() => {
    sendRef.current = send;
    applyRef.current = onApply;
  });
  const log = useMemo(
    () => (
      <>
            {chat.length === 0 && (
              <div className="px-2 pt-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d97757] text-white">
                  <Icon d={SPARK} className="h-5 w-5" />
                </span>
                <h2 className="mt-3 text-[20px] font-semibold tracking-tight">Hvad skal ændres?</h2>
                <p className="mt-1 text-[14px] leading-snug text-[#6e6e73]">
                  Skriv det, som du ville sige det til en kollega. Ændringen vises med det samme i forhåndsvisningen - intet gemmes, før du trykker Gem.
                </p>
                <div className="mt-5 flex flex-col items-start gap-2">
                  {SUGGESTIONS.map((sug) => (
                    <button key={sug} type="button" onClick={() => sendRef.current(sug)} className="rounded-full bg-white px-3.5 py-1.5 text-left text-[13px] text-[#1d1d1f] ring-1 ring-black/[.08] transition hover:ring-black/20">
                      {sug}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {chat.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex flex-col items-end gap-1.5">
                  {m.images && (
                    <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                      {m.images.map((src, j) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={j} src={src} alt="" className="h-24 rounded-xl object-cover ring-1 ring-black/[.06]" />
                      ))}
                    </div>
                  )}
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-[18px] bg-[#e9e9eb] px-3.5 py-2 text-[14px] leading-snug">{m.text}</p>
                </div>
              ) : (
                <div key={i} className="flex gap-2.5">
                  <span className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full text-white ${m.error ? "bg-[#ff3b30]" : "bg-[#d97757]"}`}>
                    <Icon d={m.error ? '<path d="M12 8v5M12 16h.01"/>' : SPARK} className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`whitespace-pre-wrap text-[14px] leading-relaxed ${m.error ? "text-[#ff3b30]" : ""}`}>{m.text}</p>
                    {m.remembered?.map((t) => (
                      <p key={t} className="mt-1 text-[12px] leading-snug text-[#8e8e93]">
                        Husker nu: {t}
                      </p>
                    ))}
                    {m.askRemember?.map((n, k) => {
                      const answer = m.answered?.[k];
                      const answerWith = (a: "ja" | "nej") => setChat((c) => c.map((x, j) => (j === i ? { ...x, answered: { ...x.answered, [k]: a } } : x)));
                      return (
                        <div key={k} className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-[13px] leading-snug">
                          <p className="text-[12px] font-medium text-[#8e8e93]">Skal jeg huske det? {n.scope === "all" ? "(alle tours)" : "(kun denne tour)"}</p>
                          <p className="mt-0.5">{n.text}</p>
                          {answer === "ja" ? (
                            <p className="mt-1.5 text-[12px] text-[#248a3d]">✓ Husket</p>
                          ) : answer === "nej" ? (
                            <p className="mt-1.5 text-[12px] text-[#8e8e93]">Ikke husket</p>
                          ) : (
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                className="rounded-full bg-[#0071e3] px-3 py-1 text-[12px] font-medium text-white"
                                onClick={async () => {
                                  const r = await addTourAiMemory(config.slug, n.scope, n.text).catch(() => ({ ok: false as const, error: "Kunne ikke gemmes - prøv igen." }));
                                  if (r.ok) {
                                    answerWith("ja");
                                    setLearned((x) => x + 1);
                                  } else alert(r.error);
                                }}
                              >
                                Husk det
                              </button>
                              <button type="button" className="rounded-full bg-white px-3 py-1 text-[12px] font-medium text-[#1d1d1f] ring-1 ring-black/[.08]" onClick={() => answerWith("nej")}>
                                Nej tak
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {m.forgot?.map((t) => (
                      <p key={t} className="mt-1 text-[12px] leading-snug text-[#8e8e93] line-through decoration-[#c7c7cc]">
                        Glemt: {t}
                      </p>
                    ))}
                    {m.before && (
                      <div className="mt-1.5 flex items-center gap-2 text-[12px] text-[#8e8e93]">
                        {m.undone ? (
                          <span>Fortrudt</span>
                        ) : (
                          <>
                            <span className="text-[#248a3d]">✓ {m.changed === 1 ? "1 ændring" : `${m.changed} ændringer`} - se forhåndsvisningen</span>
                            <button
                              type="button"
                              className="text-[#0071e3] hover:underline"
                              onClick={() => {
                                applyRef.current(m.before!);
                                setChat((c) => c.map((x, j) => (j >= i && x.before ? { ...x, undone: true } : x)));
                              }}
                            >
                              Fortryd
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
            {pending && (
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 flex-none animate-spin items-center justify-center rounded-full bg-[#d97757] text-white [animation-duration:2.5s]">
                  <Icon d={SPARK} className="h-3.5 w-3.5" />
                </span>
                <span className="text-[14px] text-[#8e8e93]">Arbejder på det…</span>
              </div>
            )}
      </>
    ),
    [chat, pending, setChat, config.slug]
  );

  if (!ready)
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#d97757] text-white">
          <Icon d={SPARK} className="h-6 w-6" />
        </span>
        <h2 className="text-[17px] font-semibold">{initiallyReady ? "nextviewAI-nøglen virker ikke længere" : "Sæt nextviewAI op"}</h2>
        <p className="mt-1 text-[13px] leading-snug text-[#6e6e73]">
          Nøglen fra Anthropic ligger kun i Vercel (hemmeligheder gemmes aldrig i Arpo): en admin sætter den under Settings → Environment Variables som <b>ANTHROPIC_API_KEY</b> og udgiver Arpo igen.
        </p>
      </div>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-4 pt-3">
        {log}
        <div ref={end} />
      </div>
      <MemoryPanel slug={config.slug} refresh={learned} />
      <form
        className={`mx-2 mb-3 rounded-[22px] bg-white p-2 shadow-[0_2px_12px_rgba(0,0,0,.06)] ring-1 focus-within:ring-black/20 ${dragging ? "ring-2 ring-[#0071e3]" : "ring-black/[.08]"}`}
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        onDragOver={(e) => {
          if (![...e.dataTransfer.items].some((it) => it.type.startsWith("image/"))) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          addImages(e.dataTransfer.files);
        }}
      >
        {(uploading > 0 || uploadError) && (
          <p className={`px-2 pb-1 text-[12px] ${uploadError ? "text-[#ff3b30]" : "text-[#6e6e73]"}`}>{uploading > 0 ? `Uploader ${uploading} ${uploading === 1 ? "fil" : "filer"}…` : uploadError}</p>
        )}
        {images.length > 0 && (
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto px-1 pb-1.5 pt-0.5">
            {images.map((src, i) => (
              <span key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-14 w-14 rounded-lg object-cover ring-1 ring-black/[.08]" />
                <button
                  type="button"
                  aria-label="Fjern billedet"
                  onClick={() => setImages((now) => now.filter((_, j) => j !== i))}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1d1d1f] text-[12px] leading-none text-white"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {docs.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-1.5 pt-0.5">
            {docs.map((d, i) => (
              <span key={d.url} className="flex items-center gap-1.5 rounded-lg bg-[#f2f2f7] py-1 pl-2 pr-1 text-[12.5px] ring-1 ring-black/[.06]">
                <span aria-hidden>📄</span>
                <span className="max-w-[200px] truncate">{d.name}</span>
                <button type="button" aria-label="Fjern PDF'en" onClick={() => setDocs((now) => now.filter((_, j) => j !== i))} className="flex h-5 w-5 items-center justify-center rounded-full text-[13px] text-[#6e6e73] hover:bg-black/10">
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {mentionHits.length > 0 && (
          <div className="relative">
            <div className="absolute bottom-1 left-0 right-0 z-30 [&>div]:mt-0">
              <MentionList items={mentionHits} active={mentionIndex} onPick={pickMention} />
            </div>
          </div>
        )}
        <textarea
          value={text}
          rows={2}
          onPaste={(e) => {
            const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
            if (!files.length) return;
            e.preventDefault();
            addImages(files);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setMention(mentionAt(e.target.value, e.target.selectionStart ?? e.target.value.length));
            setMentionAt(0);
          }}
          onKeyDown={(e) => {
            if (mentionHits.length) {
              if (e.key === "ArrowDown") return (e.preventDefault(), setMentionAt((a) => (a + 1) % mentionHits.length));
              if (e.key === "ArrowUp") return (e.preventDefault(), setMentionAt((a) => (a - 1 + mentionHits.length) % mentionHits.length));
              if (e.key === "Enter" || e.key === "Tab") return (e.preventDefault(), pickMention(mentionHits[mentionIndex] ?? mentionHits[0]));
              if (e.key === "Escape") return setMention(null);
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
          placeholder="Beskriv en ændring… (@ for et sted i touren - indsæt eller træk et billede eller en PDF ind)"
          className="block w-full resize-none border-0 bg-transparent px-2 py-1 text-[15px] placeholder:text-[#8e8e93] focus:outline-none focus:ring-0"
        />
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            title="Send billeder eller PDF'er med (fx skærmbilleder, fotos til touren, kundens rettelser - også på engelsk)"
            aria-label="Vedhæft billede"
            disabled={images.length + uploading >= MAX_CHAT_IMAGES}
            onClick={() => fileInput.current?.click()}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[#6e6e73] hover:bg-[#f2f2f7] disabled:opacity-40"
          >
            <Icon d='<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>' className="h-[18px] w-[18px]" />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addImages(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="flex-1 text-[11px] text-[#8e8e93]">nextviewAI kan tage fejl - tjek forhåndsvisningen.</span>
          {pending ? (
            <button type="button" onClick={stop} aria-label="Stop" title="Stop - intet bliver ændret" className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1d1d1f] text-white transition hover:bg-black">
              <span className="block h-2.5 w-2.5 rounded-[2px] bg-white" />
            </button>
          ) : (
            <button type="submit" disabled={uploading > 0 || (!text.trim() && !images.length && !docs.length)} aria-label="Send" className="flex h-8 w-8 items-center justify-center rounded-full bg-[#d97757] text-white transition hover:bg-[#c96442] disabled:bg-[#e9e9eb] disabled:text-[#8e8e93]">
              <Icon d='<path d="M12 19V5M5 12l7-7 7 7"/>' className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** The tour's files: how many still come from other sites, and copying them to us. */
function FilesGroup({ slug, config, onHosted }: { slug: string; config: TourConfig; onHosted: (c: TourConfig) => void }) {
  const outside = outsideFiles(config);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Group title="Filer">
      {outside.length ? (
        <>
          <p className="text-[14px] leading-snug">
            {outside.length === 1 ? "1 fil" : `${outside.length} filer`} hentes stadig fra andre sider (fx kundens hjemmeside) og kan forsvinde, hvis siden ændres.
          </p>
          <button
            type="button"
            disabled={pending}
            className="w-full rounded-xl bg-[#0071e3] py-2.5 text-[15px] font-medium text-white hover:bg-[#0077ed] disabled:opacity-50"
            onClick={() =>
              start(async () => {
                const r = await hostTourFiles(slug, config);
                onHosted(r.config);
                setMsg(`${r.copied} ${r.copied === 1 ? "fil" : "filer"} gemt hos os - husk at gemme touren.${r.failed.length ? ` Kunne ikke: ${r.failed.join("; ")}` : ""}`);
              })
            }
          >
            {pending ? "Henter filerne…" : "Gem alle filer hos os"}
          </button>
        </>
      ) : (
        <p className="text-[14px] leading-snug">✓ Alle tourens billeder, logo og videoer ligger hos os.</p>
      )}
      {msg && <p className="text-[12px] leading-snug text-[#6e6e73]">{msg}</p>}
    </Group>
  );
}

/**
 * An iPhone (15/16: a 393 × 852 screen) with the tour at its real size,
 * scaled down to fit - so the preview lays out exactly as on a phone.
 */
const PHONE = { w: 393, h: 852, bezel: 12 };
/** The browser window (computer) or the phone around the preview - the same elements either way, so the tour inside stays loaded. */
function DeviceFrame({ phone, big, address, children }: { phone: boolean; big: boolean; address: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.8);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientHeight / (PHONE.h + 2 * PHONE.bezel), el.clientWidth / (PHONE.w + 2 * PHONE.bezel)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="flex h-full w-full items-center justify-center overflow-hidden">
      <div style={phone ? { width: (PHONE.w + 2 * PHONE.bezel) * scale, height: (PHONE.h + 2 * PHONE.bezel) * scale } : { width: "100%", height: "100%" }}>
        <div
          className={
            phone
              ? "relative origin-top-left rounded-[58px] bg-[#1d1d1f] shadow-[0_30px_60px_rgba(0,0,0,.3)]"
              : `flex h-full w-full flex-col overflow-hidden bg-white ${big ? "" : "rounded-xl shadow-[0_20px_50px_rgba(0,0,0,.15)] ring-1 ring-black/10"}`
          }
          style={phone ? { width: PHONE.w + 2 * PHONE.bezel, height: PHONE.h + 2 * PHONE.bezel, padding: PHONE.bezel, transform: `scale(${scale})` } : undefined}
        >
          {phone ? (
            <span key="notch" className="absolute left-1/2 top-[23px] z-10 h-[34px] w-[124px] -translate-x-1/2 rounded-full bg-black" />
          ) : (
            <div key="bar" className={`${big ? "hidden" : "flex"} items-center gap-1.5 border-b border-black/[.06] bg-[#f6f6f6] px-3 py-2`}>
              <i className="h-3 w-3 rounded-full bg-[#ff5f57]" />
              <i className="h-3 w-3 rounded-full bg-[#febc2e]" />
              <i className="h-3 w-3 rounded-full bg-[#28c840]" />
              <span className="mx-auto rounded-md bg-white px-3 py-0.5 text-[11px] text-[#8e8e93] ring-1 ring-black/[.06]">{address}</span>
            </div>
          )}
          {/* One tree for both, so switching device never reloads the tour. On a phone, as in Safari on an iPhone: the page starts below the status bar - nothing hides behind the island. */}
          <div key="screen" className={phone ? "flex h-full w-full flex-col overflow-hidden rounded-[46px] bg-black" : "flex min-h-0 w-full flex-1 flex-col bg-black"}>
            <div className={phone ? "flex h-[54px] flex-none items-center justify-between px-9 pt-1 text-[15px] font-semibold text-white" : "hidden"}>
              <span>9:41</span>
              <span className="flex items-center gap-1.5">
                <svg viewBox="0 0 18 12" className="h-3 w-[18px] fill-white" aria-hidden>
                  <rect x="0" y="8" width="3" height="4" rx="1" />
                  <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
                  <rect x="10" y="3" width="3" height="9" rx="1" />
                  <rect x="15" y="0" width="3" height="12" rx="1" />
                </svg>
                <svg viewBox="0 0 27 13" className="h-3 w-[27px]" aria-hidden>
                  <rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="white" opacity=".5" />
                  <rect x="2" y="2" width="18" height="9" rx="2" fill="white" />
                  <rect x="25" y="4.5" width="1.5" height="4" rx=".75" fill="white" opacity=".5" />
                </svg>
              </span>
            </div>
            <div className="min-h-0 flex-1">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * If a setup can't be shown (a malformed edit), the editor stays up: a short
 * message and a way back to the saved version - never a crashed page.
 */
class SafeArea extends Component<{ onUndo: () => void; children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(err: unknown) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-[17px] font-semibold">Den seneste ændring kan ikke vises</p>
        <p className="max-w-md text-[13px] text-[#6e6e73]">Noget i opsætningen har en forkert form ({this.state.error}). Intet er gemt - gå tilbage til den gemte version og prøv igen.</p>
        <button
          type="button"
          className="rounded-full bg-[#0071e3] px-5 py-2 text-[15px] font-medium text-white"
          onClick={() => {
            this.props.onUndo();
            this.setState({ error: null });
          }}
        >
          Tilbage til den gemte version
        </button>
      </div>
    );
  }
}

/** "maps.google.dk" -> "https://maps.google.dk" - a link without https:// would point inside Arpo. */

/** "Fjern baggrund": the favicon without the solid square around its mark. */
function CleanFavicon({ slug, url, onDone }: { slug: string; url: string; onDone: (url: string) => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className="rounded-xl bg-white px-3 py-2 text-[13px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5 disabled:opacity-50"
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await cleanFaviconAction(slug, url);
            if (r.ok) onDone(r.url);
            setMsg(r.ok ? "Baggrunden er fjernet ✓ - husk Gem" : r.error);
          })
        }
      >
        {pending ? "Fjerner…" : "Fjern baggrund"}
      </button>
      {msg && <span className="text-[12px] text-[#8e8e93]">{msg}</span>}
    </div>
  );
}

/** "Hent fra hjemmesiden": the customer's own favicon, from the site the tour's main button leads to (or one typed in). */
function SiteFavicon({ slug, config, onDone }: { slug: string; config: TourConfig; onDone: (url: string) => void }) {
  const guess = (() => {
    const href = [...config.cta.filter((c) => c.primary), ...config.cta].map((c) => c.href).find((h) => /^https?:\/\//.test(h) && !/matterport|nextview360|google\.|instagram|facebook/.test(h));
    try {
      return href ? new URL(href).origin : "";
    } catch {
      return "";
    }
  })();
  const [site, setSite] = useState(guess);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <input className={`${input} min-w-0 flex-1 text-[13px]`} value={site} onChange={(e) => setSite(e.target.value)} placeholder="kunden.dk" />
      <button
        type="button"
        disabled={pending || !site.trim()}
        className="flex-none rounded-xl bg-white px-3 py-2 text-[13px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5 disabled:opacity-50"
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await fetchSiteFavicon(slug, site);
            if (r.ok) onDone(r.url);
            setMsg(r.ok ? "Hentet ✓ - husk Gem" : r.error);
          })
        }
      >
        {pending ? "Henter…" : "Hent fra hjemmesiden"}
      </button>
      {msg && <span className="w-full px-1 text-[12px] text-[#8e8e93]">{msg}</span>}
    </div>
  );
}

/** The tour's address - /t/<slug> (MPSkins' "Pretty-URL"). The old address keeps working. */
function SlugField({ slug, dirty }: { slug: string; dirty: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(slug);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Group title="Adresse (Pretty-URL)">
      <Field title="Tourens link" hint="Fx halvorsmindeefterskole. Det gamle link og koden på kundens side virker stadig - de sendes videre.">
        <div className="flex items-center gap-2">
          <span className="flex min-w-0 flex-1 items-center rounded-[10px] bg-[#f2f2f7] pl-3 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0071e3]">
            <span className="text-[15px] text-[#8e8e93]">/t/</span>
            <input className="min-w-0 flex-1 border-0 bg-transparent py-2 pr-3 text-[15px] focus:outline-none focus:ring-0" value={value} onChange={(e) => setValue(e.target.value.toLowerCase().replace(/[^a-z0-9æøå-]/g, ""))} />
          </span>
          <button
            type="button"
            disabled={pending || value === slug || !value || dirty}
            title={dirty ? "Gem dine ændringer først" : undefined}
            className="flex-none rounded-xl bg-[#0071e3] px-4 py-2 text-[14px] font-medium text-white disabled:opacity-40"
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await renameTourSlug(slug, value);
                if (!r.ok) return setError(r.error);
                router.replace(`/arpo/tour-lab/${r.slug}/rediger`);
              })
            }
          >
            {pending ? "Skifter…" : "Skift"}
          </button>
        </div>
        {error && <p className="px-1 text-[12px] text-[#ff3b30]">{error}</p>}
      </Field>
    </Group>
  );
}

/** A tour still running on an MPSkins page: one click moves it onto Matterport alone. */
function DetachMpskins({ slug, dirty }: { slug: string; dirty: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-xl bg-[#ff9500]/10 p-3">
      <p className="text-[13px] leading-snug text-[#a05a00]">Touren henter stadig sine scanpunkter fra MPSkins. Flyt den over, så den kun bruger Matterport - links, skjulte punkter og farvefilter kommer med.</p>
      <button
        type="button"
        disabled={pending || dirty}
        title={dirty ? "Gem dine ændringer først" : undefined}
        className="w-full rounded-xl bg-[#1d1d1f] py-2 text-[14px] font-medium text-white disabled:opacity-40"
        onClick={() =>
          start(async () => {
            const r = await detachToursFromMpskins(slug);
            if (!r.ok) return setError(r.error);
            if (r.failed.length) return setError(r.failed.join("; "));
            window.location.reload();
          })
        }
      >
        {pending ? "Flytter…" : "Frakobl MPSkins"}
      </button>
      {error && <p className="text-[12px] text-[#ff3b30]">{error}</p>}
    </div>
  );
}

function DealPicker({ slug, initial }: { slug: string; initial: { id: string; name: string } | null }) {
  const [deal, setDeal] = useState(initial);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; companyName: string; displayName: string | null }[]>([]);
  const [error, setError] = useState<string | null>(null);
  /*
   * Server actions run one at a time, so a search per keystroke queued up in
   * front of the pick: it searches once typing pauses, only the newest answer
   * counts, and a pick shows at once (saved meanwhile, put back if it fails).
   */
  const timer = useRef(0);
  const asked = useRef("");
  const search = (query: string) => {
    window.clearTimeout(timer.current);
    asked.current = query;
    if (query.trim().length < 2) return setHits([]);
    timer.current = window.setTimeout(async () => {
      const found = await searchDeals(query);
      if (asked.current === query) setHits(found);
    }, 250);
  };
  const pick = async (d: { id: string; name: string } | null) => {
    const before = deal;
    window.clearTimeout(timer.current);
    asked.current = "";
    setDeal(d);
    setQ("");
    setHits([]);
    setError(null);
    const r = await setTourDeal(slug, d?.id ?? null).catch(() => ({ ok: false as const, error: "Kunne ikke gemme kunden." }));
    if (!r.ok) {
      setDeal(before);
      setError("error" in r && r.error ? r.error : "Kunne ikke gemme kunden.");
    }
  };
  return (
    <Field title="Kunde">
      {deal ? (
        <div className="flex items-center justify-between rounded-[10px] bg-[#f2f2f7] px-3 py-2 text-[15px]">
          <Link href={`/arpo/deals/${deal.id}`} className="font-medium text-[#0071e3] hover:underline">
            {deal.name}
          </Link>
          <button type="button" className="text-[13px] text-[#ff3b30]" onClick={() => pick(null)}>
            Fjern
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            className={input}
            placeholder="Søg kunde…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              search(e.target.value);
            }}
          />
          {hits.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl bg-white/95 py-1 shadow-[0_10px_30px_rgba(0,0,0,.15)] ring-1 ring-black/[.06] backdrop-blur">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-[#0071e3] hover:text-white" onClick={() => pick({ id: h.id, name: h.displayName ?? h.companyName })}>
                    {h.displayName ?? h.companyName}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-[12px] text-[#ff3b30]">{error}</p>}
    </Field>
  );
}

type MenuGroup = { title: string; items: [string, string][] };
/** A row in the menu: a top-level entry (k left out) or a place inside a group. */
type Addr = { i: number; k?: number };
const same = (a: Addr | null, b: Addr | null) => Boolean(a && b && a.i === b.i && a.k === b.k);

/** Moves an entry: before another row, into a group (dropped on its header), or last (no target). */
function moveEntry(menu: MenuEntry[], from: Addr, to: Addr | null): MenuEntry[] {
  if (same(from, to)) return menu;
  const m = structuredClone(menu);
  // Remember the target by identity - indexes shift when the moved entry is taken out.
  const targetEntry = to ? m[to.i] : null;
  const targetItem = to?.k != null ? (m[to.i] as MenuGroup).items[to.k] : null;
  let moving: MenuEntry;
  if (from.k != null) {
    const [[title, href]] = (m[from.i] as MenuGroup).items.splice(from.k, 1);
    moving = { title, href };
  } else [moving] = m.splice(from.i, 1);
  if (!targetEntry || targetEntry === moving) return [...m, moving];
  if ("items" in targetEntry && !("items" in moving)) {
    const at = targetItem ? targetEntry.items.indexOf(targetItem) : 0;
    targetEntry.items.splice(at, 0, [moving.title, moving.href]);
  } else m.splice(m.indexOf(targetEntry), 0, moving);
  return m;
}

type Kind = "sted" | "web" | "luft" | "billede";
// No target yet (e.g. a menu item nextviewAI made, or just switched to "Et sted i touren") counts as a place waiting to be picked - not a web page.
// A point on the drone scene / map ("#punkt:<id>") counts as the overview too: it opens the point there.
const kindOf = (href: string): Kind => (isDroneHref(href) || pointOfHref(href) ? "luft" : href.startsWith(IMAGE_HREF) ? "billede" : !href || isPlaceHref(href) ? "sted" : "web");
function whereText(href: string) {
  const kind = kindOf(href);
  if (!href) return "Mangler et mål";
  if (kind === "luft") return pointOfHref(href) ? "Et punkt på kortet / luftfotoet" : "Tilbage til luftfotoet";
  if (kind === "billede") return imageOfHref(href) ? "Viser et billede" : "Mangler et billede";
  if (kind === "sted") {
    const ss = new URLSearchParams(href.split("?")[1] ?? "").get("ss");
    return `Sted i touren${ss ? ` · punkt ${ss}` : ""}`;
  }
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}
const KIND_ICON: Record<Kind | "group", [string, string]> = {
  sted: ["bg-[#34c759]", '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'],
  web: ["bg-[#0071e3]", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>'],
  billede: ["bg-[#af52de]", '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>'],
  luft: ["bg-[#5ac8fa]", '<path d="M3 14l4-1 4-7 2 1-2 6 5-1 2-3h2l-1 4 1 4h-2l-2-3-5-1 2 6-2 1-4-7-4-1z"/>'],
  group: ["bg-[#ff9500]", '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'],
};


/**
 * The menu as one list - like a phone's settings or a web shop's navigation
 * editor: drag rows to reorder (onto a group's header to put them in it),
 * click a row to edit it, and add places by walking to them in the preview.
 */
function MenuEditor({
  menu,
  onChange,
  preview,
  overview = false,
  imageView,
  onImageView,
  jumpFor,
  onJump,
}: {
  /** Each place's own move (by its link) - and the tour's default for the label. */
  jumpFor?: { own?: TourConfig["jumpFor"]; tour?: TourConfig["jump"] };
  onJump?: (href: string, jump: "fly" | "fade" | "instant" | undefined) => void;
  menu: MenuEntry[];
  onChange: (m: MenuEntry[]) => void;
  preview: PreviewApi;
  /** The tour starts on a drone picture / map - a menu item can lead back to it. */
  overview?: boolean;
  /** How zoomed each 360° picture opens (by its address). */
  imageView?: TourConfig["imageView"];
  onImageView: (src: string, view: NonNullable<TourConfig["imageView"]>[string] | undefined) => void;
}) {
  const [open, setOpen] = useState<Addr | null>(null);
  const [drag, setDrag] = useState<Addr | null>(null);
  const [over, setOver] = useState<Addr | "end" | null>(null);
  /** The row whose handle is held - only it can be dragged. */
  const [armed, setArmed] = useState<Addr | null>(null);
  useEffect(() => {
    if (!armed) return;
    const off = () => setArmed(null);
    window.addEventListener("pointerup", off);
    return () => window.removeEventListener("pointerup", off);
  }, [armed]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const get = (a: Addr): { title: string; href?: string; group?: boolean } => {
    const e = menu[a.i];
    if (a.k != null) {
      const [title, href] = (e as MenuGroup).items[a.k];
      return { title, href };
    }
    return "items" in e ? { title: e.title, group: true } : { title: e.title, href: e.href };
  };
  const set = (a: Addr, patch: { title?: string; href?: string }) =>
    onChange(
      menu.map((e, i): MenuEntry => {
        if (i !== a.i) return e;
        if (a.k != null && "items" in e) return { ...e, items: e.items.map((it, k): [string, string] => (k === a.k ? [patch.title ?? it[0], patch.href ?? it[1]] : it)) };
        return { ...e, ...patch } as MenuEntry;
      })
    );
  const remove = (a: Addr) => {
    onChange(a.k != null ? menu.map((e, i) => (i === a.i && "items" in e ? { ...e, items: e.items.filter((_, k) => k !== a.k) } : e)) : menu.filter((_, i) => i !== a.i));
    setOpen(null);
  };
  /** Adds an entry - inside the open group (or the group of the open place), otherwise last. */
  const add = (title: string, href: string) => {
    const g = open && "items" in menu[open.i] ? open.i : null;
    if (g != null) {
      const items = (menu[g] as MenuGroup).items;
      onChange(menu.map((e, i) => (i === g ? { ...(e as MenuGroup), items: [...items, [title, href]] } : e)));
      setOpen({ i: g, k: items.length });
    } else {
      onChange([...menu, { title, href }]);
      setOpen({ i: menu.length });
    }
  };
  async function fromPreview(then: (href: string, room: string | null) => void) {
    setBusy(true);
    setNote(null);
    const r = await preview.view();
    setBusy(false);
    if (r.error || !r.href) return setNote(r.error ?? "Forhåndsvisningen svarede ikke.");
    then(r.href, r.room ?? null);
  }

  // A row moves only when picked up by its handle (⋮⋮) - dragging a slider or a 360° picture inside it never moves the menu.
  const rowProps = (a: Addr) => ({
    draggable: same(armed, a),
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      setDrag(a);
    },
    onDragEnd: () => {
      setDrag(null);
      setOver(null);
      setArmed(null);
    },
    onDragOver: (e: React.DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      if (!same(over as Addr, a)) setOver(a);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (drag) onChange(moveEntry(menu, drag, a));
      setDrag(null);
      setOver(null);
      setOpen(null);
    },
  });

  function row(a: Addr, depth: number) {
    const it = get(a);
    const kind = it.group ? "group" : kindOf(it.href ?? "");
    const isOpen = same(open, a);
    const isOver = same(over as Addr, a) && !same(drag, a);
    const groupDrop = isOver && it.group && drag?.k == null && !("items" in menu[drag!.i]);
    return (
      <div key={a.k ?? "top"} {...rowProps(a)} className={`${same(drag, a) ? "opacity-40" : ""}`}>
        {isOver && !groupDrop && <div className="mx-4 h-0.5 rounded-full bg-[#0071e3]" />}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setOpen(isOpen ? null : a)}
          onKeyDown={(e) => e.key === "Enter" && setOpen(isOpen ? null : a)}
          className={`group/row flex cursor-pointer items-center gap-3 py-2.5 pr-3 transition ${groupDrop ? "bg-[#0071e3]/10" : isOpen ? "bg-[#f2f2f7]" : "hover:bg-[#f9f9fb]"}`}
          style={{ paddingLeft: 12 + depth * 28 }}
        >
          <span className="cursor-grab text-[#c7c7cc] active:cursor-grabbing" title="Træk for at flytte" onPointerDown={() => setArmed(a)} onClick={(e) => e.stopPropagation()}>
            <Icon d='<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>' className="h-4 w-4" />
          </span>
          <span className={`flex h-[28px] w-[28px] flex-none items-center justify-center rounded-[7px] text-white ${KIND_ICON[kind][0]}`}>
            <Icon d={KIND_ICON[kind][1]} className="h-[16px] w-[16px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-[15px] ${it.group ? "font-semibold" : ""}`}>{it.title || "Uden navn"}</span>
            <span className={`block truncate text-[12px] ${it.href === "" ? "text-[#ff9500]" : "text-[#8e8e93]"}`}>
              {it.group ? `Gruppe · ${(menu[a.i] as MenuGroup).items.length} steder` : whereText(it.href ?? "")}
            </span>
          </span>
          {kind === "sted" && (
            <button
              type="button"
              title="Vis i forhåndsvisningen"
              onClick={(e) => {
                e.stopPropagation();
                preview.go(it.title, it.href!);
              }}
              className="rounded-full px-2 py-1 text-[12px] font-medium text-[#0071e3] opacity-0 transition hover:bg-[#0071e3]/10 group-hover/row:opacity-100"
            >
              Vis
            </button>
          )}
          <Icon d={isOpen ? '<path d="M6 9l6 6 6-6"/>' : '<path d="M9 6l6 6-6 6"/>'} className="h-4 w-4 flex-none text-[#c7c7cc]" />
        </div>
        {isOpen && (
          <div className="space-y-3 border-t border-black/[.04] bg-[#f9f9fb] px-4 py-3" style={{ paddingLeft: 52 + depth * 28 }}>
            <Field title="Navn">
              <input autoFocus className={`${input} bg-white`} value={it.title} onChange={(e) => set(a, { title: e.target.value })} />
            </Field>
            {!it.group && (
              <Field title="Fører til">
                <Choice
                  value={kindOf(it.href ?? "")}
                  options={[
                    ["sted", "Sted i touren"],
                    ["billede", "Billede"],
                    ...(overview || kindOf(it.href ?? "") === "luft" ? ([["luft", "Luftfotoet"]] as [string, string][]) : []),
                    ["web", "Webside"],
                  ]}
                  onChange={(v) => set(a, { href: v === "web" ? "https://" : v === "billede" ? IMAGE_HREF : v === "luft" ? "#luften" : "" })}
                />
                {kindOf(it.href ?? "") === "luft" ? (
                  <div className="mt-2 space-y-2">
                    <p className="text-[12px] leading-snug text-[#8e8e93]">Fører tilbage til luftfotoet / kortet, touren starter på.</p>
                    {isDroneHref(it.href ?? "") && overview && (
                      <DroneViewPicker what="menupunktet" views={droneViewsOfHref(it.href ?? "")} preview={preview} onChange={(v) => set(a, { href: droneHref(v ?? {}) })} />
                    )}
                  </div>
                ) : kindOf(it.href ?? "") === "billede" ? (
                  <div className="mt-2 space-y-2">
                    {imageOfHref(it.href ?? "") && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imageOfHref(it.href ?? "")!} alt="" className="max-h-32 w-full rounded-lg object-cover ring-1 ring-black/[.06]" />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <UploadButton accept="image/*" label={imageOfHref(it.href ?? "") ? "Skift billede" : "Upload billede"} onDone={(url) => set(a, { href: IMAGE_HREF + url })} />
                      {imageOfHref(it.href ?? "") && <AiImageButton src={imageOfHref(it.href ?? "")!} onUse={(url) => set(a, { href: IMAGE_HREF + url })} />}
                    </div>
                    <p className="text-[12px] leading-snug text-[#8e8e93]">Vises i fuld skærm i touren - fx et dronefoto, et situationskort eller en plantegning. Et 360°-billede (2:1) åbner som 360°.</p>
                    {imageOfHref(it.href ?? "") && (
                      <PanoZoom src={imageOfHref(it.href ?? "")!} name={it.title} preview={preview} value={imageView?.[imageOfHref(it.href ?? "")!]} onChange={(z) => onImageView(imageOfHref(it.href ?? "")!, z)} />
                    )}
                  </div>
                ) : kindOf(it.href ?? "") === "web" ? (
                  <LinkInput className="mt-2 bg-white" value={it.href ?? ""} onChange={(href) => set(a, { href })} />
                ) : (
                  <div className="mt-2 space-y-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fromPreview((href) => set(a, { href }))}
                      className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-white py-2 text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5 disabled:opacity-50"
                    >
                      <Icon d={KIND_ICON.sted[1]} className="h-4 w-4" />
                      {it.href ? "Brug det udsyn, forhåndsvisningen viser nu" : "Brug det sted, forhåndsvisningen viser"}
                    </button>
                    <p className="text-[12px] leading-snug text-[#8e8e93]">Gå hen og drej, så det ser rigtigt ud i forhåndsvisningen til højre - tryk så her. Den retning, du kigger, kommer med.</p>
                    {it.href && onJump && (
                      <div className="space-y-1 pt-1">
                        <p className="text-[12px] font-medium text-[#1d1d1f]">Skiftet hertil</p>
                        <Choice<"tour" | "fly" | "fade" | "instant">
                          value={jumpFor?.own?.[it.href] ?? "tour"}
                          options={[
                            ["tour", `Som touren (${{ fly: "flyv", fade: "fade", instant: "spring" }[jumpFor?.tour ?? "fly"]})`],
                            ["fly", "Flyv"],
                            ["fade", "Fade"],
                            ["instant", "Spring"],
                          ]}
                          onChange={(v) => onJump(it.href!, v === "tour" ? undefined : v)}
                        />
                      </div>
                    )}
                    <details className="text-[12px] text-[#8e8e93]">
                      <summary className="cursor-pointer select-none">Indsæt link i stedet</summary>
                      <input className={`${input} mt-1.5 bg-white text-[13px]`} value={it.href} placeholder="U-link fra Matterport eller MPSkins-link" onChange={(e) => set(a, { href: e.target.value })} />
                    </details>
                  </div>
                )}
              </Field>
            )}
            <button type="button" onClick={() => remove(a)} className="text-[13px] text-[#ff3b30] hover:underline">
              {it.group ? "Slet gruppen og dens steder" : "Slet"}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Group>
        <div className="-m-4">
          {menu.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-[#8e8e93]">Menuen er tom. Gå til et sted i forhåndsvisningen, og tryk &quot;Tilføj det sted, du ser&quot;.</p>}
          <div className="divide-y divide-black/[.05]">
            {menu.map((e, i) => (
              <div key={i}>
                {row({ i }, 0)}
                {"items" in e && e.items.map((_, k) => row({ i, k }, 1))}
              </div>
            ))}
          </div>
          {drag && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setOver("end");
              }}
              onDrop={(e) => {
                e.preventDefault();
                onChange(moveEntry(menu, drag, null));
                setDrag(null);
                setOver(null);
              }}
              className={`m-2 rounded-xl border-2 border-dashed py-2 text-center text-[12px] ${over === "end" ? "border-[#0071e3] text-[#0071e3]" : "border-black/10 text-[#8e8e93]"}`}
            >
              Slip her for at lægge nederst
            </div>
          )}
        </div>
      </Group>

      <div className="space-y-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => fromPreview((href, room) => add(room ?? "Nyt sted", href))}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0071e3] py-2.5 text-[15px] font-medium text-white shadow-sm hover:bg-[#0077ed] disabled:opacity-50"
        >
          <Icon d='<path d="M12 5v14M5 12h14"/>' className="h-4 w-4" />
          {busy ? "Henter stedet…" : "Tilføj det sted, du ser"}
        </button>
        {note && <p className="px-1 text-[12px] text-[#ff3b30]">{note}</p>}
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => add("Ny side", "https://")} className="rounded-xl bg-white py-2 text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5">
            + Webside
          </button>
          <button type="button" onClick={() => add("Nyt billede", IMAGE_HREF)} className="rounded-xl bg-white py-2 text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5">
            + Billede
          </button>
          <button
            type="button"
            onClick={() => {
              onChange([...menu, { title: "Ny gruppe", items: [] }]);
              setOpen({ i: menu.length });
            }}
            className="rounded-xl bg-white py-2 text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5"
          >
            + Gruppe
          </button>
        </div>
        <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">
          Træk i <span className="tracking-tighter">⋮⋮</span> for at flytte. Slip et sted på en gruppe for at lægge det i gruppen. Er en gruppe åben, lægges nye steder i den.
        </p>
      </div>
    </div>
  );
}

function CtaEditor({ cta, live, form, onChange }: { cta: TourConfig["cta"]; live: boolean; form: boolean; onChange: (c: TourConfig["cta"]) => void }) {
  const set = (i: number, patch: Partial<TourConfig["cta"][number]>) => onChange(cta.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  type To = "web" | "live" | "form";
  const toOf = (href: string): To => (href === "#live" ? "live" : href === "#kontakt" ? "form" : "web");
  const options: [To, string][] = [["web", "Webside"], ...(live ? [["live", "Live data"] as [To, string]] : []), ...(form ? [["form", "Kontaktformular"] as [To, string]] : [])];
  return (
    <Field title="Knapper (fx Book, Kontakt)">
      <div className="space-y-2">
        {cta.map((c, i) => {
          const to = toOf(c.href);
          return (
            <div key={i} className="space-y-1.5 rounded-xl bg-[#f2f2f7]/60 p-2.5">
              <div className="flex gap-1.5">
                <input className={input} value={c.label} placeholder="Tekst" onChange={(e) => set(i, { label: e.target.value })} />
                <button type="button" className="text-[#c7c7cc] hover:text-[#ff3b30]" onClick={() => onChange(cta.filter((_, j) => j !== i))} aria-label="Slet">
                  ×
                </button>
              </div>
              {(options.length > 1 || to !== "web") && (
                <Choice<To> value={to} options={options.some(([v]) => v === to) ? options : [...options, [to, to === "live" ? "Live data" : "Kontaktformular"]]} onChange={(v) => set(i, { href: v === "live" ? "#live" : v === "form" ? "#kontakt" : "" })} />
              )}
              {to === "web" ? (
                <LinkInput value={c.href} onChange={(href) => set(i, { href })} onBlur={(v) => v && set(i, { href: withProtocol(v) })} />
              ) : (
                <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">{to === "live" ? "Åbner listen med de ledige (Live data) inde i touren." : "Åbner kontaktformularen inde i touren."}</p>
              )}
              <label className="flex items-center gap-2 text-[13px] text-[#1d1d1f]">
                <input type="checkbox" className="accent-[#0071e3]" checked={c.primary} onChange={(e) => set(i, { primary: e.target.checked })} />
                Hovedknap (fremhævet)
              </label>
            </div>
          );
        })}
        <button type="button" className="text-sm font-medium text-[#0071e3]" onClick={() => onChange([...cta, { label: "Ny knap", href: "", primary: cta.length === 0 }])}>
          + Knap
        </button>
      </div>
    </Field>
  );
}

/** "nextviewAI: farvefilter": a picture of the preview to nextviewAI, which sets a subtle filter that matches the tour's look. */
function AiFilterButton({ slug, config, preview, onFilter }: { slug: string; config: TourConfig; preview: PreviewApi; onFilter: (f: NonNullable<TourConfig["filter"]>) => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setNote(null);
          const shot = await preview.shot();
          if (shot.error || !shot.image) {
            setBusy(false);
            return setNote({ text: shot.error ?? "Gå ind i touren i forhåndsvisningen først.", error: true });
          }
          const r = await suggestTourFilter(slug, shot.image, { brand: config.brand, colors: config.colors as unknown as Record<string, string> }).catch((err: unknown) => ({ ok: false as const, error: String(err) }));
          setBusy(false);
          if (!r.ok) return setNote({ text: r.error, error: true });
          onFilter(r.filter);
          setNote({ text: `${r.reason} Juster selv med skyderne - eller Fortryd.` });
        }}
        className="w-full rounded-xl bg-gradient-to-r from-[#7c3aed] to-[#0071e3] py-2 text-[14px] font-medium text-white disabled:opacity-60"
      >
        {busy ? "nextviewAI kigger på touren…" : "✦ Lad nextviewAI lave et filter, der matcher"}
      </button>
      {note && <p className={`px-1 text-[12px] leading-snug ${note.error ? "text-[#ff3b30]" : "text-[#6e6e73]"}`}>{note.text}</p>}
    </div>
  );
}

/* Matterport's own viewer settings (matterportParams) - behind the ⚙ on Matterport. Left as they are, the tour works as always. */
const MP_PARAMS: [string, string, string, string][] = [
  // key, title, hint, Matterport's own standard when the setup leaves it out
  ["dh", "Dukkehus-knap", "Matterports knap til 3D-modellen udefra.", "1"],
  ["fp", "Plantegning-knap", "Matterports knap til plantegningen.", "1"],
  ["f", "Etagevælger", "Matterports knap til at skifte etage.", "1"],
  ["gt", "Matterports guidede tur", "Matterports egne afspil-knapper (vores Vis mig rundt er uafhængig af den).", "1"],
  ["hr", "Matterports highlights", "Billedstrimlen nederst fra Matterport.", "1"],
  ["mls", "Matterport-tilstand uden branding", "Til = Matterports \"MLS\"-visning (skjuler bl.a. links).", "0"],
  ["search", "Matterports søgning", "", "1"],
  ["vr", "VR-knap", "", "1"],
  ["help", "Hjælp ved start", "Matterports egen hjælp, første gang touren åbnes.", "0"],
  ["title", "Matterports titel", "Modellens navn øverst fra Matterport.", "1"],
  ["brand", "Matterports branding", "", "1"],
  ["qs", "Hurtig start", "Springer Matterports indflyvning over.", "0"],
  ["play", "Start af sig selv", "Touren åbner uden et ekstra tryk.", "0"],
];

function MatterportParams({ config, edit }: { config: TourConfig; edit: (fn: (d: TourConfig) => void) => void }) {
  const P = config.matterportParams ?? {};
  const extra = Object.keys(P).filter((k) => !MP_PARAMS.some(([key]) => key === k));
  return (
    <>
      <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Matterports egne knapper og indstillinger. Standarden passer til næsten alle tours - tourens egne knapper er brugerfladen.</p>
      {MP_PARAMS.map(([key, title, hint, std]) => (
        <Toggle
          key={key}
          on={(P[key] ?? std) === "1"}
          onChange={(on) =>
            edit((d) => {
              const next = { ...d.matterportParams };
              next[key] = on ? "1" : "0";
              d.matterportParams = next;
            })
          }
          title={title}
          hint={hint || undefined}
        />
      ))}
      {extra.length > 0 && <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Også sat (kan rettes under Avanceret → JSON): {extra.map((k) => `${k}=${P[k]}`).join(", ")}</p>}
    </>
  );
}

/** The story rooms by name, as the tour picks them (the menu's places, or the chosen ones) - for "Tag billede af ét rum". */
function storyRoomNames(config: TourConfig): string[] {
  const all = config.menu.flatMap((m) => ("items" in m ? m.items : [[m.title, m.href] as [string, string]])).filter(([, href]) => isPlaceHref(href));
  const names = [...new Set(all.map(([n]) => n))];
  return config.stories?.rooms ? config.stories.rooms.filter((r) => names.includes(r)) : names;
}

/** "Tag billeder til historierne": the preview visits the story rooms and keeps a picture of each (gemt med det samme) - only those without one, one chosen room, or all again. */
function StoryPictures({ slug, preview, rooms }: { slug: string; preview: PreviewApi; rooms: string[] }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const take = async (which: string, start: string) => {
    setBusy(true);
    setNote({ text: start });
    const r = await preview.storyPictures((text) => setNote({ text }), which);
    setBusy(false);
    setNote(r.error ? { text: r.error, error: true } : { text: r.taken === 0 ? "Alle historier har allerede et billede - tag ét rum igen nedenfor." : "Billederne er taget og gemt - de ses på historierne nu." });
  };
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={busy}
        onClick={() => take("missing", "Går til de rum, der mangler et billede …")}
        className="w-full rounded-xl bg-white py-2 text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5 disabled:opacity-50"
      >
        {busy ? "Tager billeder …" : "📷 Tag billeder af historier uden billede"}
      </button>
      <div className="flex gap-1.5">
        <select
          className={`${input} bg-white`}
          value=""
          disabled={busy}
          onChange={(e) => e.target.value && take(`room:${e.target.value}`, `Går til ${e.target.value} …`)}
        >
          <option value="">Tag billede igen af ét rum …</option>
          {rooms.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy}
          onClick={() => confirm(`Tag nye billeder af alle ${rooms.length} historier?`) && take("all", "Går rundt i hele touren …")}
          className="flex-none rounded-xl bg-white px-3 text-[13px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5 disabled:opacity-50"
        >
          Alle igen
        </button>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (!confirm("Fjern billederne fra historierne? Kortene viser så rummets forbogstav igen - du kan altid tage nye.")) return;
          setBusy(true);
          const r = await deleteStoryImages(slug).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : String(err) }));
          setBusy(false);
          setNote(r.ok ? { text: `${r.removed} billeder fjernet. Genindlæs forhåndsvisningen for at se det.` } : { text: r.error, error: true });
        }}
        className="w-full text-[13px] font-medium text-[#ff3b30] disabled:opacity-50"
      >
        Fjern billederne fra historierne
      </button>
      <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">{note ? <span className={note.error ? "text-[#ff3b30]" : ""}>{note.text}</span> : "Forhåndsvisningen går til hvert rum og tager et billede. Gem først, hvis du har ændret menuen."}</p>
    </div>
  );
}

/** "Brug hjemmesidens farver": nextviewAI reads the customer's site and sets the tour's colours and font - menu, stories, buttons and cards follow. */
function SiteLookButton({ slug, config, edit }: { slug: string; config: TourConfig; edit: (fn: (d: TourConfig) => void) => void }) {
  const guess = config.cta.find((c) => /^https?:/.test(c.href))?.href ?? "";
  const [site, setSite] = useState(() => {
    try {
      return guess ? new URL(guess).origin : "";
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  return (
    <div className="space-y-1.5 rounded-xl bg-[#f2f2f7] p-2.5">
      <div className="flex gap-1.5">
        <input className={`${input} bg-white`} value={site} placeholder="Kundens hjemmeside, fx https://kunden.dk" onChange={(e) => setSite(e.target.value)} />
        <button
          type="button"
          disabled={busy || !site.trim()}
          onClick={async () => {
            setBusy(true);
            setNote(null);
            const r = await suggestSiteLook(slug, withProtocol(site)).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : String(err) }));
            setBusy(false);
            if (!r.ok) return setNote({ text: r.error, error: true });
            edit((d) => {
              d.colors = r.colors;
              d.font = r.font;
              d.fontHeading = r.fontHeading || undefined;
            });
            setNote({ text: `${r.reason} Ret selv nedenfor - eller Fortryd.` });
          }}
          className="shrink-0 rounded-[10px] bg-gradient-to-r from-[#7c3aed] to-[#0071e3] px-3 text-[13px] font-medium text-white disabled:opacity-50"
        >
          {busy ? "Læser siden …" : "✦ Brug hjemmesidens farver"}
        </button>
      </div>
      <p className={`px-1 text-[12px] leading-snug ${note?.error ? "text-[#ff3b30]" : "text-[#6e6e73]"}`}>
        {note?.text ?? "Farver og skrift fra kundens hjemmeside - så menu, historier, Afspil, knapper og kort har samme røde tråd som siden (bruger de blå knapper, bliver touren blå)."}
      </p>
    </div>
  );
}

/** By category, then by the first number in the name (1-34 before 35-67 before 301-332), then by name. */
const sortByNumber = <T extends { name: string; group?: string }>(list: T[]): T[] => {
  const first = (s: string) => Number(s.match(/\d+/)?.[0] ?? Infinity);
  const groups = [...new Set(list.map((x) => x.group ?? ""))];
  return [...list].sort((a, b) => groups.indexOf(a.group ?? "") - groups.indexOf(b.group ?? "") || first(a.name) - first(b.name) || a.name.localeCompare(b.name, "da"));
};
/** A category name as compared: case and spaces aside (as the tour does). */
const groupKey = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

type FindExtraPlace = NonNullable<NonNullable<TourConfig["wayfinding"]>["extra"]>[number];

/**
 * "Find vej kan finde": the menu's places, by category, each with a tick - and
 * under each category the places of its own that Find vej can find too
 * (wayfinding.extra, e.g. Pigefløj under "Dit hjem på Skyum"), added right
 * there with "+ Tilføj sted her". Places without a category stand last, under
 * Andre steder.
 */
function FindTargets({ config, edit, preview }: { config: TourConfig; edit: (fn: (d: TourConfig) => void) => void; preview: PreviewApi }) {
  const menuGroups = config.menu.map((m) => ({ title: "items" in m ? m.title : "", places: ("items" in m ? m.items : [[m.title, m.href] as [string, string]]).filter(([, href]) => isPlaceHref(href)) }));
  const all = [...new Set(menuGroups.flatMap((g) => g.places.map(([, href]) => href)))];
  const skip = config.wayfinding?.skip ?? [];
  const on = all.filter((h) => !skip.includes(h)).length;
  const setSkip = (next: string[]) => edit((d) => void (d.wayfinding = { ...d.wayfinding, skip: next.length ? next : undefined }));
  const extra = config.wayfinding?.extra ?? [];
  const setAll = (next: FindExtraPlace[]) => edit((d) => void (d.wayfinding = { ...d.wayfinding, extra: next.length ? next : undefined }));
  const set = (i: number, patch: Partial<FindExtraPlace>) => setAll(extra.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  // The sections: the menu's categories (in menu order, the places without one first), then categories only its own
  // places have, then Andre steder.
  const titled = [...new Set(menuGroups.map((g) => g.title).filter(Boolean))];
  const own = [...new Set(extra.map((x) => x.group?.trim() ?? "").filter((g) => g && !titled.some((t) => groupKey(t) === groupKey(g))))];
  const sections = [
    ...(menuGroups.some((g) => !g.title && g.places.length) ? [{ key: "_menu", title: "", menu: menuGroups.filter((g) => !g.title).flatMap((g) => g.places) }] : []),
    ...titled.map((t) => ({ key: t, title: t, menu: menuGroups.filter((g) => g.title === t).flatMap((g) => g.places) })),
    ...own.map((t) => ({ key: t, title: t, menu: [] as [string, string][] })),
    { key: "_andre", title: "Andre steder", menu: [] as [string, string][] },
  ];
  const sectionOf = (x: FindExtraPlace) => {
    const g = groupKey(x.group);
    if (!g) return "_andre";
    return titled.find((t) => groupKey(t) === g) ?? own.find((t) => groupKey(t) === g) ?? "_andre";
  };
  // Up or down among the places of the same section.
  const step = (i: number, by: -1 | 1) => {
    const sec = sectionOf(extra[i]);
    let j = i + by;
    while (j >= 0 && j < extra.length && sectionOf(extra[j]) !== sec) j += by;
    if (j < 0 || j >= extra.length) return;
    const next = [...extra];
    [next[i], next[j]] = [next[j], next[i]];
    setAll(next);
  };
  const categories = [...titled, ...own];

  return (
    <Field
      title="Find vej kan finde"
      hint={`${on} af ${all.length} steder fra menuen${extra.length ? ` og ${extra.length} egne` : ""}. Nye steder i menuen kommer med af sig selv - fjern fluebenet ved dem, Find vej ikke skal vise. "+ Tilføj sted her" giver en kategori et sted, der ikke står i menuen (fx en gang eller toiletterne).`}
    >
      {all.length > 0 && (
        <div className="flex gap-3 pb-1 text-[12px] font-medium text-[#0071e3]">
          <button type="button" onClick={() => setSkip([])}>
            Vælg alle
          </button>
          <button type="button" onClick={() => setSkip(all)}>
            Fravælg alle
          </button>
          {extra.length > 1 && (
            <button type="button" className="ml-auto" onClick={() => setAll(sortByNumber(extra))}>
              Sortér egne efter nummer
            </button>
          )}
        </div>
      )}
      <div className="space-y-3">
        {sections.map((sec) => {
          const mine = extra.map((x, i) => ({ x, i })).filter(({ x }) => sectionOf(x) === sec.key);
          if (sec.key === "_menu" && !mine.length && !sec.menu.length) return null;
          return (
            <div key={sec.key}>
              {sec.title && <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8e8e93]">{sec.title}</p>}
              {sec.menu.map(([name, href]) => (
                <label key={href + name} className="flex items-center gap-2 py-0.5 text-[14px] text-[#1d1d1f]">
                  <input type="checkbox" checked={!skip.includes(href)} onChange={(e) => setSkip(e.target.checked ? skip.filter((h) => h !== href) : [...skip, href])} />
                  {name}
                </label>
              ))}
              {mine.map(({ x, i }) => (
                <FindExtraRow
                  key={i}
                  place={x}
                  categories={categories}
                  category={sec.key === "_andre" ? "" : sec.key}
                  preview={preview}
                  onChange={(patch) => set(i, patch)}
                  onUp={() => step(i, -1)}
                  onDown={() => step(i, 1)}
                  onDelete={() => setAll(extra.filter((_, j) => j !== i))}
                />
              ))}
              {sec.key !== "_menu" && (
                <button type="button" className="mt-0.5 text-[13px] font-medium text-[#0071e3]" onClick={() => setAll([...extra, { name: "", href: "", ...(sec.key === "_andre" ? {} : { group: sec.title }) }])}>
                  + Tilføj sted her
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Field>
  );
}

/** One of Find vej's own places: its name, its point, its category - and up, down, delete. */
function FindExtraRow({
  place,
  categories,
  category,
  preview,
  onChange,
  onUp,
  onDown,
  onDelete,
}: {
  place: FindExtraPlace;
  categories: string[];
  category: string;
  preview: PreviewApi;
  onChange: (patch: Partial<FindExtraPlace>) => void;
  onUp: () => void;
  onDown: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(!place.href);
  return (
    <div className="my-1 rounded-xl bg-white p-2 ring-1 ring-black/[.06]">
      <div className="flex items-center gap-1.5">
        <input className={`${input} bg-white`} placeholder="Navn, fx Pigefløj" value={place.name} onChange={(e) => onChange({ name: e.target.value })} />
        <button type="button" aria-label="Flyt op" className="px-1 text-[14px] font-medium text-[#0071e3]" onClick={onUp}>
          ↑
        </button>
        <button type="button" aria-label="Flyt ned" className="px-1 text-[14px] font-medium text-[#0071e3]" onClick={onDown}>
          ↓
        </button>
        <button type="button" aria-label="Slet" className="px-1 text-[16px] text-[#c7c7cc] hover:text-[#ff3b30]" onClick={onDelete}>
          ×
        </button>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-[12px]">
        <span className={isPlaceHref(place.href) ? "text-[#34a853]" : "text-[#ff9500]"}>{isPlaceHref(place.href) ? "✓ Punkt valgt" : "Intet punkt endnu"}</span>
        <button type="button" className="font-medium text-[#0071e3]" onClick={() => setOpen((o) => !o)}>
          {open ? "Luk" : "Punkt og kategori"}
        </button>
      </div>
      {open && (
        <div className="mt-1.5 space-y-1.5">
          <LinkInput className="bg-white" value={place.href} onChange={(href) => onChange({ href })} placeholder="Punktet i touren" />
          <div className="text-[13px]">
            <ViewFromPreview preview={preview} onPick={(href) => onChange({ href })} />
          </div>
          <label className="flex items-center gap-2 text-[12px] text-[#6e6e73]">
            Kategori
            <select
              className={`${input} bg-white`}
              value={category}
              onChange={(e) => {
                if (e.target.value !== "_ny") return onChange({ group: e.target.value || undefined });
                const name = prompt("Navn på den nye kategori")?.trim();
                if (name) onChange({ group: name });
              }}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="">Andre steder</option>
              <option value="_ny">Ny kategori …</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

/**
 * Find vej: walks it may never take - where it went through a window, a glass
 * door or a wall. Stand on one side in the preview, press, step to the other
 * side, press again: those two scan points are never walked between directly.
 */
function FindBlocks({ config, edit, preview }: { config: TourConfig; edit: (fn: (d: TourConfig) => void) => void; preview: PreviewApi }) {
  const blocks = config.wayfinding?.blocks ?? [];
  const [first, setFirst] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  async function here() {
    const v = await preview.view();
    const ss = v.href ? Number(new URLSearchParams(v.href.split("?")[1] ?? "").get("ss")) : NaN;
    if (!Number.isFinite(ss) || ss <= 0) return setNote("Stil forhåndsvisningen på et scanpunkt i touren først.");
    if (first == null) {
      setFirst(ss);
      return setNote(`Scanpunkt ${ss} valgt. Gå til punktet på den anden side af væggen/døren, og tryk igen.`);
    }
    if (ss === first) return setNote("Det er det samme punkt - gå til punktet på den anden side.");
    edit((d) => void (d.wayfinding = { ...d.wayfinding, blocks: [...(d.wayfinding?.blocks ?? []), [first, ss]] }));
    setFirst(null);
    setNote(`Find vej går ikke længere direkte mellem ${first} og ${ss}.`);
  }
  return (
    <Field title="Spær vejen" hint="Gik Find vej gennem en væg, et vindue eller en lukket dør? Stil dig på den ene side i forhåndsvisningen og tryk, gå til den anden side og tryk igen. Så tager ruten aldrig det skridt - den går rundt gennem den rigtige dør.">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#0071e3] hover:bg-[#0071e3]/5" onClick={here}>
            {first == null ? "Spær vejen herfra" : `… og hertil (fra ${first})`}
          </button>
          {first != null && (
            <button type="button" className="text-[13px] text-[#8e8e93]" onClick={() => (setFirst(null), setNote(null))}>
              Fortryd
            </button>
          )}
        </div>
        {note && <p className="px-1 text-[12px] leading-snug text-[#1f7a35]">{note}</p>}
        {blocks.map(([a, b], i) => (
          <div key={`${a}-${b}-${i}`} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[13px] ring-1 ring-black/[.06]">
            <span>
              Scanpunkt {a} ↔ {b}
            </span>
            <button
              type="button"
              aria-label="Fjern spærringen"
              className="px-1 text-[16px] leading-none text-[#ff3b30]"
              onClick={() => edit((d) => void (d.wayfinding = { ...d.wayfinding, blocks: (d.wayfinding?.blocks ?? []).filter((_, j) => j !== i) }))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Field>
  );
}
