/*
 * More languages on one site. The content is written in the site's own language (site.language, normally Danish);
 * each extra language (site.languages) is the same site at /<code>/..., with the texts looked up in
 * site.translations[<code>].texts (the original text -> its translation, so the same words stay the same
 * everywhere) and, if wanted, the pages' addresses translated too (translations[<code>].slugs). A text without a
 * translation shows the original, so a page is never empty.
 *
 * The engine's own words (form labels, "Ring", the consent banner ...) are written in Danish in the components
 * and go through word(): the site's own translation first (nextviewAI or a person may have written one), then the
 * engine's built-in ones below, then the Danish.
 *
 * Kept in the original language only: the privacy policy (a legal text, not something to machine-translate),
 * the helper (it answers from the Danish pages) and the elevstøtte calculator (Danish state support).
 */

export const LANGS = ["da", "en", "de", "sv", "no", "fr", "es", "it", "nl", "pl", "fi"] as const;
export type Lang = (typeof LANGS)[number];

/** Each language in its own words (the language switcher) and in Danish (Arpo). */
export const LANG_NAMES: Record<Lang, { own: string; da: string }> = {
  da: { own: "Dansk", da: "Dansk" },
  en: { own: "English", da: "Engelsk" },
  de: { own: "Deutsch", da: "Tysk" },
  sv: { own: "Svenska", da: "Svensk" },
  no: { own: "Norsk", da: "Norsk" },
  fr: { own: "Français", da: "Fransk" },
  es: { own: "Español", da: "Spansk" },
  it: { own: "Italiano", da: "Italiensk" },
  nl: { own: "Nederlands", da: "Hollandsk" },
  pl: { own: "Polski", da: "Polsk" },
  fi: { own: "Suomi", da: "Finsk" },
};

export const LOCALES: Record<Lang, string> = { da: "da_DK", en: "en_GB", de: "de_DE", sv: "sv_SE", no: "nb_NO", fr: "fr_FR", es: "es_ES", it: "it_IT", nl: "nl_NL", pl: "pl_PL", fi: "fi_FI" };

/** The privacy policy's address (kept in schema.ts too - repeated here so this file needs nothing else). */
const PRIVACY = "privatlivspolitik";

type Translations = Partial<Record<Lang, { texts?: Record<string, string>; slugs?: Record<string, string> }>>;
type SiteLike = { language: Lang; languages?: Lang[]; translations?: Translations; pages: { slug: string; blocks: { type: string }[] }[] };

/** The engine's own words (Danish), with {name} for what is filled in. Every one goes through word(). */
export const UI_WORDS = [
  "Spring til indhold",
  "Hovedmenu",
  "Menu",
  "Luk",
  "til forsiden",
  "Forside",
  "Brødkrumme",
  "Sider",
  "Kontakt",
  "Ring",
  "Privatlivspolitik",
  "Cookieindstillinger",
  "Sprog",
  "Må vi måle dit besøg?",
  "og",
  "Må vi se, hvad der virker?",
  "Cookies fra {who} viser os, hvilke annoncer der hjælper. Vi sælger intet, og siden virker fint uden.",
  "Nødvendige",
  "Husker dit valg. Altid slået til.",
  "Statistik",
  "Google Analytics: hvilke sider der bliver brugt.",
  "Marketing",
  "{services}: om vores annoncer virker, og hvem der skal se dem.",
  "Vælg selv",
  "Gem mit valg",
  "Ja, gerne",
  "{name} vil gerne bruge cookies til statistik og annoncer, så vi kan se, hvad der virker. Siden virker fint uden.",
  "Læs om cookies",
  "Nej tak",
  "Ja tak",
  "Dit samtykke-id:",
  "Læs op",
  "Stop oplæsning",
  "Lad dette felt være tomt",
  "Navn *",
  "E-mail *",
  "Virksomhed",
  "Telefon",
  "Besked",
  "Hvad er du interesseret i?",
  "Hvilken linje?",
  "Hvilket skoleår?",
  "Ved ikke endnu",
  "Hvem skriver?",
  "Forælder",
  "Den unge selv",
  "UU-vejleder",
  "Kommune/sagsbehandler",
  "Andet",
  "Beskeden kunne ikke sendes. Ring gerne på {phone}.",
  "Beskeden kunne ikke sendes. Prøv igen om lidt.",
  "Det lykkedes ikke. Prøv igen om lidt.",
  "Det lykkedes ikke at sende. Ring gerne på {phone}.",
  "Det lykkedes ikke at sende. Prøv igen om lidt.",
  "Tak! Vi giver dig besked.",
  "Besked om: {topic}",
  "Sender…",
  "Dit resultat i quizzen sendes med: {result}",
  "Sendt",
  "Hvilke dage passer jer?",
  "Dag {n}",
  "Hvornår på dagen?",
  "Er der noget, vi skal vide før besøget?",
  "Ansøgningsfrist {date}",
  "Ansøgningsfristen er udløbet",
  "Kort over {place}",
  "Kortet hentes fra Google Maps, når du klikker.",
  "Find vej",
  "Hent PDF",
  "Åbn",
  "Kontakt for fagfolk",
  "Eller ring på",
  "Videoen hentes fra {service}, når du klikker.",
  "Åbn i fuld skærm",
  "Dit navn",
  "Eller ring selv til {name}:",
  "Eller ring selv:",
  "Ring selv op",
  "Bliv ringet op",
  "Ringer dig op, eller tag den direkte",
  "Ring direkte til {name}.",
  "Ring direkte til os.",
  "Ring til {name}",
  "Ring til os",
  "Få en tour vist af {name}",
  "Få en tour vist",
  "Ring {phone}",
  "Luk touren",
  "Gå selv rundt",
  "Ring mig op",
  "Bliv ringet op. Det tager 10 sekunder.",
  "Tak! Vi ringer dig op hurtigst muligt.",
] as const;

/** The engine's words in the languages we have written them in ourselves; the rest nextviewAI translates in Arpo. */
const BUILT_IN: Partial<Record<Lang, Record<string, string>>> = {
  en: {
    "Spring til indhold": "Skip to content",
    Hovedmenu: "Main menu",
    Menu: "Menu",
    Luk: "Close",
    "til forsiden": "to the front page",
    Forside: "Home",
    Brødkrumme: "Breadcrumb",
    Sider: "Pages",
    Kontakt: "Contact",
    Ring: "Call",
    Privatlivspolitik: "Privacy policy (Danish)",
    Cookieindstillinger: "Cookie settings",
    Sprog: "Language",
    "Må vi måle dit besøg?": "May we measure your visit?",
    "og": "and",
    "Må vi se, hvad der virker?": "May we see what works?",
    "Cookies fra {who} viser os, hvilke annoncer der hjælper. Vi sælger intet, og siden virker fint uden.": "Cookies from {who} show us which ads help. We sell nothing, and the site works fine without them.",
    "Nødvendige": "Necessary",
    "Husker dit valg. Altid slået til.": "Remembers your choice. Always on.",
    "Statistik": "Statistics",
    "Google Analytics: hvilke sider der bliver brugt.": "Google Analytics: which pages are used.",
    "Marketing": "Marketing",
    "{services}: om vores annoncer virker, og hvem der skal se dem.": "{services}: whether our ads work, and who should see them.",
    "Vælg selv": "Let me choose",
    "Gem mit valg": "Save my choice",
    "Ja, gerne": "Yes, sure",
    "{name} vil gerne bruge cookies til statistik og annoncer, så vi kan se, hvad der virker. Siden virker fint uden.": "{name} would like to use cookies for statistics and ads, so we can see what works. The site works fine without them.",
    "Læs om cookies": "About cookies (Danish)",
    "Nej tak": "No thanks",
    "Ja tak": "Yes please",
    "Dit samtykke-id:": "Your consent id:",
    "Læs op": "Read aloud",
    "Stop oplæsning": "Stop reading",
    "Lad dette felt være tomt": "Leave this field empty",
    "Navn *": "Name *",
    "E-mail *": "Email *",
    Virksomhed: "Company",
    Telefon: "Phone",
    Besked: "Message",
    "Hvad er du interesseret i?": "What are you interested in?",
    "Hvilken linje?": "Which line?",
    "Hvilket skoleår?": "Which school year?",
    "Ved ikke endnu": "Not sure yet",
    "Hvem skriver?": "Who is writing?",
    Forælder: "Parent",
    "Den unge selv": "The young person",
    "UU-vejleder": "School guidance counsellor",
    "Kommune/sagsbehandler": "Municipality/caseworker",
    Andet: "Other",
    "Beskeden kunne ikke sendes. Ring gerne på {phone}.": "The message could not be sent. Please call {phone}.",
    "Beskeden kunne ikke sendes. Prøv igen om lidt.": "The message could not be sent. Please try again shortly.",
    "Det lykkedes ikke. Prøv igen om lidt.": "That did not work. Please try again shortly.",
    "Det lykkedes ikke at sende. Ring gerne på {phone}.": "It could not be sent. Please call {phone}.",
    "Det lykkedes ikke at sende. Prøv igen om lidt.": "It could not be sent. Please try again shortly.",
    "Tak! Vi giver dig besked.": "Thank you! We will let you know.",
    "Besked om: {topic}": "Notify about: {topic}",
    "Sender…": "Sending…",
    "Dit resultat i quizzen sendes med: {result}": "Your quiz result is sent along: {result}",
    Sendt: "Sent",
    "Hvilke dage passer jer?": "Which days suit you?",
    "Dag {n}": "Day {n}",
    "Hvornår på dagen?": "What time of day?",
    "Er der noget, vi skal vide før besøget?": "Is there anything we should know before the visit?",
    "Ansøgningsfrist {date}": "Apply by {date}",
    "Ansøgningsfristen er udløbet": "The deadline has passed",
    "Kort over {place}": "Map of {place}",
    "Kortet hentes fra Google Maps, når du klikker.": "The map loads from Google Maps when you click.",
    "Find vej": "Directions",
    "Hent PDF": "Download PDF",
    Åbn: "Open",
    "Kontakt for fagfolk": "Contact for professionals",
    "Eller ring på": "Or call",
    "Videoen hentes fra {service}, når du klikker.": "The video loads from {service} when you click.",
    "Åbn i fuld skærm": "Open full screen",
    "Dit navn": "Your name",
    "Eller ring selv til {name}:": "Or call {name}:",
    "Eller ring selv:": "Or call us:",
    "Ring selv op": "Call us",
    "Bliv ringet op": "Get a call",
  },
  de: {
    "Spring til indhold": "Zum Inhalt springen",
    Hovedmenu: "Hauptmenü",
    Menu: "Menü",
    Luk: "Schließen",
    "til forsiden": "zur Startseite",
    Forside: "Startseite",
    Brødkrumme: "Brotkrümelnavigation",
    Sider: "Seiten",
    Kontakt: "Kontakt",
    Ring: "Anrufen",
    Privatlivspolitik: "Datenschutzerklärung (Dänisch)",
    Cookieindstillinger: "Cookie-Einstellungen",
    Sprog: "Sprache",
    "Må vi måle dit besøg?": "Dürfen wir Ihren Besuch messen?",
    "og": "und",
    "Må vi se, hvad der virker?": "Dürfen wir sehen, was funktioniert?",
    "Cookies fra {who} viser os, hvilke annoncer der hjælper. Vi sælger intet, og siden virker fint uden.": "Cookies von {who} zeigen uns, welche Anzeigen helfen. Wir verkaufen nichts, und die Seite funktioniert auch ohne.",
    "Nødvendige": "Notwendig",
    "Husker dit valg. Altid slået til.": "Speichert Ihre Wahl. Immer aktiv.",
    "Statistik": "Statistik",
    "Google Analytics: hvilke sider der bliver brugt.": "Google Analytics: welche Seiten genutzt werden.",
    "Marketing": "Marketing",
    "{services}: om vores annoncer virker, og hvem der skal se dem.": "{services}: ob unsere Anzeigen wirken und wer sie sehen soll.",
    "Vælg selv": "Selbst wählen",
    "Gem mit valg": "Auswahl speichern",
    "Ja, gerne": "Ja, gerne",
    "{name} vil gerne bruge cookies til statistik og annoncer, så vi kan se, hvad der virker. Siden virker fint uden.": "{name} möchte Cookies für Statistik und Werbung verwenden, damit wir sehen, was funktioniert. Die Seite funktioniert auch ohne.",
    "Læs om cookies": "Über Cookies (Dänisch)",
    "Nej tak": "Nein danke",
    "Ja tak": "Ja gerne",
    "Dit samtykke-id:": "Ihre Einwilligungs-ID:",
    "Læs op": "Vorlesen",
    "Stop oplæsning": "Vorlesen beenden",
    "Lad dette felt være tomt": "Dieses Feld leer lassen",
    "Navn *": "Name *",
    "E-mail *": "E-Mail *",
    Virksomhed: "Firma",
    Telefon: "Telefon",
    Besked: "Nachricht",
    "Hvad er du interesseret i?": "Wofür interessieren Sie sich?",
    "Hvilken linje?": "Welche Linie?",
    "Hvilket skoleår?": "Welches Schuljahr?",
    "Ved ikke endnu": "Noch nicht sicher",
    "Hvem skriver?": "Wer schreibt?",
    Forælder: "Elternteil",
    "Den unge selv": "Der/die Jugendliche selbst",
    "UU-vejleder": "Berufsberater/in",
    "Kommune/sagsbehandler": "Gemeinde/Sachbearbeiter",
    Andet: "Anderes",
    "Beskeden kunne ikke sendes. Ring gerne på {phone}.": "Die Nachricht konnte nicht gesendet werden. Rufen Sie gerne {phone} an.",
    "Beskeden kunne ikke sendes. Prøv igen om lidt.": "Die Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es gleich noch einmal.",
    "Det lykkedes ikke. Prøv igen om lidt.": "Das hat nicht geklappt. Bitte versuchen Sie es gleich noch einmal.",
    "Det lykkedes ikke at sende. Ring gerne på {phone}.": "Das Senden hat nicht geklappt. Rufen Sie gerne {phone} an.",
    "Det lykkedes ikke at sende. Prøv igen om lidt.": "Das Senden hat nicht geklappt. Bitte versuchen Sie es gleich noch einmal.",
    "Tak! Vi giver dig besked.": "Danke! Wir geben Ihnen Bescheid.",
    "Besked om: {topic}": "Benachrichtigung zu: {topic}",
    "Sender…": "Wird gesendet…",
    "Dit resultat i quizzen sendes med: {result}": "Ihr Quiz-Ergebnis wird mitgesendet: {result}",
    Sendt: "Gesendet",
    "Hvilke dage passer jer?": "Welche Tage passen Ihnen?",
    "Dag {n}": "Tag {n}",
    "Hvornår på dagen?": "Zu welcher Tageszeit?",
    "Er der noget, vi skal vide før besøget?": "Gibt es etwas, das wir vor dem Besuch wissen sollten?",
    "Ansøgningsfrist {date}": "Bewerbungsfrist {date}",
    "Ansøgningsfristen er udløbet": "Die Bewerbungsfrist ist abgelaufen",
    "Kort over {place}": "Karte von {place}",
    "Kortet hentes fra Google Maps, når du klikker.": "Die Karte wird beim Klicken von Google Maps geladen.",
    "Find vej": "Route",
    "Hent PDF": "PDF herunterladen",
    Åbn: "Öffnen",
    "Kontakt for fagfolk": "Kontakt für Fachleute",
    "Eller ring på": "Oder rufen Sie an:",
    "Videoen hentes fra {service}, når du klikker.": "Das Video wird beim Klicken von {service} geladen.",
    "Åbn i fuld skærm": "Im Vollbild öffnen",
    "Dit navn": "Ihr Name",
    "Eller ring selv til {name}:": "Oder rufen Sie {name} an:",
    "Eller ring selv:": "Oder rufen Sie uns an:",
    "Ring selv op": "Anrufen",
    "Bliv ringet op": "Rückruf",
  },
};

/** One of the engine's words in `lang`, with {name} filled in (the values are not translated). */
export function word(site: { translations?: Translations }, lang: Lang, danish: string, vars: Record<string, string | number> = {}): string {
  const own = lang === "da" ? undefined : site.translations?.[lang]?.texts?.[danish]?.trim();
  const s = own || BUILT_IN[lang]?.[danish] || danish;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** The engine's words `lang` has no built-in translation for (nextviewAI translates these with the content). */
export const missingUiWords = (lang: Lang): string[] => (lang === "da" ? [] : UI_WORDS.filter((w) => !BUILT_IN[lang]?.[w]));

/** The extra languages that are switched on (never the site's own, no repeats). */
export const extraLanguages = (site: Pick<SiteLike, "language" | "languages">): Lang[] => [...new Set(site.languages ?? [])].filter((l) => l !== site.language);

/** Pages that stay in the original language only. */
const stays = (p: { slug: string; blocks: { type: string }[] }) => p.slug === PRIVACY || p.slug === "404" || p.blocks.some((b) => b.type === "privacy");

/** A page's slug in `lang`: "en", "en/prices" ... (the original slug for the site's own language and the pages that stay). */
export function slugIn(site: SiteLike, lang: Lang, page: { slug: string; blocks: { type: string }[] }): string {
  if (lang === site.language || stays(page)) return page.slug;
  const own = page.slug ? site.translations?.[lang]?.slugs?.[page.slug]?.trim() || page.slug : "";
  return own ? `${lang}/${own}` : lang;
}

/** The language a path is in ("/en/prices" -> "en"), for a site with that language switched on. */
export function langOfPath(site: Pick<SiteLike, "language" | "languages">, path: string): Lang {
  const first = path.replace(/^\/+/, "").split(/[/?#]/)[0];
  return (extraLanguages(site) as string[]).includes(first) ? (first as Lang) : site.language;
}

// Fields that are never text to translate: addresses, pictures, choices, ids, dates, numbers and the site's settings.
const SKIP = new Set([
  "href", "src", "file", "url", "slug", "type", "id", "icon", "topic", "date", "deadline", "posted", "updated", "kind", "phone", "email", "cvr", "zip",
  "country", "tone", "layout", "variant", "visual", "template", "anchor", "employment", "fields", "address", "street", "city", "domain", "language",
  "languages", "translations", "themes", "theme", "skin", "tags", "endpoints", "redirects", "shareImage", "density", "headingCase",
]);
// Of the business, only these are words for visitors (its name, phone and address stay as they are).
const BUSINESS_TEXT = new Set(["about", "facts", "logo", "logoLight", "social"]);
const notText = (s: string) => !/\p{L}/u.test(s) || /^(https?:|mailto:|tel:|\/|#)/i.test(s.trim());

type Visit = (s: string, key: string) => string;
function walk(v: unknown, key: string, visit: Visit, hrefs: (s: string) => string): unknown {
  if (typeof v === "string") return key === "href" ? hrefs(v) : SKIP.has(key) || notText(v) ? v : visit(v, key);
  if (Array.isArray(v)) return v.map((x) => walk(x, key, visit, hrefs));
  if (!v || typeof v !== "object") return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (key === "business" && !BUSINESS_TEXT.has(k)) out[k] = x;
    else if (SKIP.has(k) && k !== "href") out[k] = x;
    else out[k] = walk(x, k, visit, hrefs);
  }
  return out;
}

/** Every text on the site a visitor can read, in the original language, once each - what a translation must cover. */
export function translatableTexts(site: SiteLike): string[] {
  const seen = new Set<string>();
  const add: Visit = (s) => (seen.add(s), s);
  const { pages, ...rest } = site as SiteLike & Record<string, unknown>;
  walk(rest, "", add, (s) => s);
  // The elevstøtte calculator is only on the pages in the site's own language (Block.astro): nothing to translate.
  for (const p of pages) if (!stays(p)) walk({ ...p, blocks: p.blocks.filter((b) => b.type !== "support") }, "page", add, (s) => s);
  return [...seen];
}

/** The texts of one page only (not the menu, footer and the engine's words) - for "Oversæt denne side". */
export const pageTexts = (site: SiteLike, slug: string): string[] => {
  const p = site.pages.find((x) => x.slug === slug);
  return p ? translatableTexts({ language: site.language, pages: [p] }) : [];
};

/**
 * The site as it is in `lang`: the texts translated (or left as they are), the pages at their /<lang>/ addresses and
 * every link to one of the site's pages pointing at that language's version. The site's own language = the site itself.
 */
export function localize<S extends SiteLike>(site: S, lang: Lang): S {
  if (lang === site.language || !extraLanguages(site).includes(lang)) return site;
  const texts = site.translations?.[lang]?.texts ?? {};
  const moved = new Map(site.pages.map((p) => [p.slug ? `/${p.slug}` : "/", `/${slugIn(site, lang, p)}`]));
  const hrefs = (h: string) => {
    const m = /^(\/[^?#]*)(.*)$/.exec(h);
    if (!m || h.startsWith("//")) return h;
    const to = moved.get(m[1].replace(/\/+$/, "") || "/");
    return to ? to + m[2] : h;
  };
  const tr: Visit = (s) => texts[s]?.trim() || s;
  const { pages, ...rest } = site as S & Record<string, unknown>;
  const out = walk(rest, "", tr, hrefs) as Record<string, unknown>;
  // The business section is kept as it is by walk, apart from its visitor texts.
  return {
    ...out,
    language: lang,
    pages: pages.map((p) => (stays(p) ? p : { ...(walk(p, "page", tr, hrefs) as object), slug: slugIn(site, lang, p) })),
  } as unknown as S;
}
