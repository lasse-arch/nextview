import type { MainAction } from "./strategy";

/*
 * Kundeopstart and brancheprofiler: the fixed way every new website starts,
 * so the tenth site is made the same way as the first. A branch profile is
 * a head start, not a template: the main action, the pages that win in
 * Google, the front page's order on a phone, the schema.org type, what the
 * branch must live up to, and the extra things we need from that kind of
 * customer. Profiles are data (the SiteProfile table, edited under
 * Hjemmesider -> Brancher without new code); the ones here are the
 * defaults they start from. Each site copies the profile's extra checklist
 * items when the profile is chosen, so every customer has their own list.
 * Pure code, shared by the editor and the server.
 */

export type ChecklistItem = { key: string; area: string; what: string; why: string };
export type ChecklistStatus = "mangler" | "modtaget" | "ikke";
export const CHECKLIST_STATUS: [ChecklistStatus, string][] = [
  ["mangler", "Mangler"],
  ["modtaget", "Modtaget"],
  ["ikke", "Ikke relevant"],
];

/** What we need from every customer - gone through at the kick-off meeting. */
export const COMMON_CHECKLIST: ChecklistItem[] = [
  { key: "kontakt", area: "Praktisk", what: "Kontaktperson, og hvem der godkender", why: "Én der svarer og godkender" },
  { key: "firma", area: "Praktisk", what: "Firmanavn, CVR, adresse, telefon, mail", why: "Bunden af siden, strukturerede data, Google" },
  { key: "tider", area: "Praktisk", what: "Åbnings- eller kontortider", why: "Siden og Google-profilen" },
  { key: "domaene", area: "Adgange", what: "Domæne: hvor det er registreret, og adgang til DNS", why: "CNAME ved lancering" },
  { key: "mail", area: "Adgange", what: "Hvem står for mailen (MX)", why: "Mailen må ikke gå ned ved skiftet" },
  { key: "search-console", area: "Adgange", what: "Adgang til Search Console", why: "Søgeord og 16 måneders historik" },
  { key: "business-profile", area: "Adgange", what: "Adgang til Google Business Profile", why: "Lokale søgninger og kortet" },
  { key: "sporing", area: "Adgange", what: "Nuværende Analytics, Meta Pixel, Google Ads", why: "Flyttes med, under samtykke" },
  { key: "logo", area: "Brand", what: "Logo som vektor (SVG eller PDF)", why: "Skarpt på alle skærme" },
  { key: "farver", area: "Brand", what: "Farver, skrifter eller designmanual", why: "Sidens design" },
  { key: "billeder", area: "Brand", what: "Billeder og video, eller aftale om optagelse", why: "Egne billeder sælger bedre end stock" },
  { key: "ydelser", area: "Indhold", what: "Ydelser eller fag med en kort beskrivelse", why: "Sidestruktur og SEO" },
  { key: "medarbejdere", area: "Indhold", what: "Medarbejdere: navn, titel, foto (med samtykke)", why: "Tillid" },
  { key: "udtalelser", area: "Indhold", what: "Anmeldelser og udtalelser (med tilladelse)", why: "Tillid og flere henvendelser" },
  { key: "handling", area: "Indhold", what: "Hvad besøgende skal gøre: ringe, booke, tilmelde sig", why: "Sidens mål og hvad vi måler" },
  { key: "dokumenter", area: "Indhold", what: "Dokumenter: PDF'er, priser, betingelser", why: "Flyttes med" },
  { key: "konkurrenter", area: "SEO", what: "3-5 konkurrenter", why: "Søgeordsanalyse" },
  { key: "omraader", area: "SEO", what: "Byer og områder, de vil findes i", why: "Lokal SEO" },
  { key: "soegeord", area: "SEO", what: "Søgeord, de selv tror på", why: "Udgangspunkt for analysen" },
  { key: "privatliv", area: "Jura", what: "Privatlivspolitik og dataansvarlig", why: "Formularer og cookies" },
  { key: "henvendelser", area: "Jura", what: "Hvem må se henvendelser, og slettefrist", why: "Mini-CRM og følsomme data" },
  { key: "inspiration", area: "Inspiration", what: "3-4 sider de kan lide, 1-2 de ikke kan lide", why: "Design" },
];

/** The same seven steps for every customer, from day 1. */
export const ONBOARDING_STEPS: { key: string; name: string; when: string; text: string }[] = [
  { key: "moede", name: "Opstartsmøde", when: "60 min, dag 1", text: "Vi gennemgår tjeklisten, viser 3-4 lignende sider, og kunden peger på, hvad de kan lide og ikke kan lide. Vi aftaler målet: hvad skal siden få folk til at gøre?" },
  { key: "adgange", name: "Adgange", when: "Dag 1-3", text: "Domæne og DNS, Search Console, Google Business Profile, Analytics og eventuelle pixels. Kunden giver adgang, aldrig adgangskoder i mail eller chat." },
  { key: "analyse", name: "Analyse", when: "Dag 2-5", text: "Den nuværende side, Search Console og konkurrenterne giver søgeordsforslag (Beskyt, Løft, Nyt) og flyttelisten." },
  { key: "struktur", name: "Sidestruktur og søgeord godkendt", when: "Uge 1-2", text: "Kunden godkender menuen, siderne og søgeordene." },
  { key: "design", name: "Design og indhold", when: "Uge 2-3", text: "Design-chat eller import af et Claude-design, tekster fra den gamle side og nye SEO-tekster." },
  { key: "feedback", name: "Feedback og godkendelse", when: "Uge 3-4", text: "Kunden får gennemsyns-linket, retter og godkender side for side." },
  { key: "lancering", name: "Lancering og 30 dages vagt", when: "Lancering", text: "Omdirigeringer, DNS, mail-tjek, Search Console, placeringsmåling og før-og-efter-rapport." },
];

export const MEETING_AGENDA: [string, string][] = [
  ["10 min", "Hvem er I, hvem er jeres kunder, og hvad skal de gøre på siden (ringe, booke, tilmelde sig)?"],
  ["15 min", "De lignende sider. Hvad kan I lide, og hvad er forkert for jer?"],
  ["15 min", "Tjeklisten, punkt for punkt."],
  ["10 min", "Konkurrenter og søgeord, I gerne vil findes på."],
  ["10 min", "Næste skridt, datoer og hvem hos kunden der godkender."],
];

export type ProfileData = {
  name: string;
  /** What visitors must do - the buttons in the phone's bottom bar and what we measure as the goal. */
  actions: string;
  mainAction: MainAction | "";
  /** schema.org type, so Google understands the site. */
  schemaKind: string;
  /** The pages the branch almost always has, and the page types that win in Google. */
  sitemap: { slug: string; name: string; note: string }[];
  /** The front page's blocks in the phone's order; block = the engine's block to start from ("" = no block, e.g. the footer). */
  front: { label: string; block: string }[];
  /** What the branch must live up to - always checked with the customer. */
  requirements: string[];
  /** Extra things we need from this branch, on top of the common checklist. */
  checklist: ChecklistItem[];
  /** Two design directions we show, and what we avoid. */
  directions: { name: string; note: string }[];
  avoid: string;
  /** Good sites in the branch with our notes. */
  references: { name: string; url: string; note: string }[];
  /** Booking, signup, table booking... The 360° tour can always be put in. */
  integrations: string;
};

const p = (d: Partial<ProfileData> & Pick<ProfileData, "name" | "actions" | "schemaKind">): ProfileData => ({
  mainAction: "",
  sitemap: [],
  front: [],
  requirements: [],
  checklist: [],
  directions: [],
  avoid: "",
  references: [],
  integrations: "",
  ...d,
});

/** The profiles we start with - from the plan "Hjemmesider på Nextview-motoren". */
export const DEFAULT_PROFILES: Record<string, ProfileData> = {
  advokat: p({
    name: "Advokat",
    actions: "Ring, skriv til os",
    mainAction: "ring",
    schemaKind: "LegalService",
    sitemap: [
      { slug: "specialer", name: "Specialer", note: "Oversigt og én side pr. speciale (det er her, SEO'en vindes)" },
      { slug: "brancher", name: "Brancher", note: "Hvis de arbejder sådan" },
      { slug: "personer", name: "Personer", note: "Filter på speciale, én side pr. person med telefon, mail, vCard, LinkedIn og specialer" },
      { slug: "sager", name: "Sager og nyheder", note: "" },
      { slug: "om-os", name: "Om os", note: "Sådan arbejder vi, værdier, kontorer" },
      { slug: "karriere", name: "Karriere", note: "" },
      { slug: "kontakt", name: "Kontakt", note: "Kontorer med kort" },
    ],
    front: [
      { label: "Én sætning og knappen \"Kontakt os\"", block: "hero" },
      { label: "Valg mellem Erhverv og Privat, hvis de har begge", block: "services" },
      { label: "De 6-8 vigtigste specialer og \"Se alle\"", block: "services" },
      { label: "Udvalgte sager", block: "news" },
      { label: "Personer med portrætter og søgning", block: "team" },
      { label: "Sådan arbejder vi, i tre punkter", block: "steps" },
      { label: "Nyheder", block: "news" },
      { label: "\"Snak med en af vores eksperter\"", block: "cta" },
      { label: "Bund med kontorer og juridiske oplysninger", block: "" },
    ],
    requirements: [
      "Sagsområder delt i Privat og Erhverv, hver med sin egen side (vigtigt for SEO)",
      "Advokaterne: foto, speciale, telefon og mail pr. person",
      "Telefon synlig i toppen, og \"Book et møde\" eller \"Ring til os\" på alle sider",
      "Priser eller prisprincipper (fastpris, timepris, første samtale), hvis de vil vise det",
      "Udtalelser fra klienter, kun med tilladelse",
      "Markedsføringen skal følge Advokatsamfundets regler. Det bekræfter advokaten selv",
      "Følsomme henvendelser: kontaktformularen spørger kun om det nødvendige, og henvendelser krypteres og slettes efter en fast frist",
      "Bunden: CVR, privatlivspolitik, forretningsbetingelser og de oplysninger, advokater skal give (fx klageadgang og forsikring; tjekkes med advokaten)",
    ],
    checklist: [
      { key: "advokat-specialer", area: "Indhold", what: "Specialer delt i Privat og Erhverv, med en kort tekst til hver", why: "Én side pr. speciale vinder i Google" },
      { key: "advokat-priser", area: "Indhold", what: "Prisprincipper: fastpris, timepris, første samtale (hvis de vil vise dem)", why: "Tillid og færre spørgsmål" },
      { key: "advokat-regler", area: "Jura", what: "Advokatsamfundets regler for markedsføring bekræftet af advokaten", why: "Branchens krav" },
      { key: "advokat-bund", area: "Jura", what: "Klageadgang, forsikring og forretningsbetingelser", why: "Oplysninger advokater skal give" },
      { key: "advokat-slettefrist", area: "Jura", what: "Slettefrist for henvendelser", why: "Følsomme henvendelser krypteres og slettes" },
    ],
    directions: [
      { name: "A, Klassisk tyngde", note: "Serif-overskrifter, varm grå, mørk bund, rolig video." },
      { name: "B, Moderne ro", note: "En stram sans-serif, lys flade, én accentfarve, store sætninger." },
    ],
    avoid: "Karrusel øverst, tekst direkte over levende billeder på mobil, cookie-banner over hovedknappen og stockbilleder.",
    references: [
      { name: "Mazanti-Andersen", url: "", note: "Telefon i toppen, sagsområder i menuen, en kort film og mange klientudtalelser. \"Find den rette rådgiver\" fører direkte til holdet." },
      { name: "Advodan", url: "", note: "Klar opdeling i Privat og Erhverv, og kontorer sorteret efter region." },
      { name: "Kromann Reumert", url: "", note: "Udvalgte sager, priser fra uafhængige ranglister og en dateliste med arrangementer." },
    ],
    integrations: "Booking af møde. 360°-rundvisningen kan altid sættes ind.",
  }),
  efterskole: p({
    name: "Efterskole",
    actions: "Bliv elev, book besøg",
    mainAction: "book",
    schemaKind: "School",
    sitemap: [
      { slug: "linjefag", name: "Linjefag", note: "Én side pr. linje (det er her, SEO'en vindes)" },
      { slug: "hverdagen", name: "Hverdagen", note: "Dagen, værelser, mad, rejser" },
      { slug: "besoeg-os", name: "Besøg os", note: "Datoer, booking og 360-rundvisning" },
      { slug: "bliv-elev", name: "Bliv elev", note: "Priser, tilmelding, venteliste, elevstøtte" },
      { slug: "til-foraeldre", name: "Til forældre", note: "" },
      { slug: "om-skolen", name: "Om skolen", note: "" },
      { slug: "fortaellinger", name: "Fortællinger", note: "" },
      { slug: "kontakt", name: "Kontakt", note: "" },
    ],
    front: [
      { label: "Video eller billede med \"Bliv elev\" og \"Book besøg\"", block: "hero" },
      { label: "Næste besøgsdag", block: "news" },
      { label: "Linjefag som kort", block: "services" },
      { label: "Se skolen i 360", block: "tour" },
      { label: "Det sker, med datoer", block: "news" },
      { label: "Fortællinger fra elever", block: "reviews" },
      { label: "Til forældre: priser og det praktiske", block: "textImage" },
      { label: "Ofte stillede spørgsmål", block: "faq" },
      { label: "Instagram", block: "" },
      { label: "Bund med kontakt", block: "contact" },
    ],
    requirements: [
      "Linjefag og valgfag med en kort, skarp beskrivelse og billeder fra hver",
      "\"Book besøgsdag\" og \"Tilmelding\" synligt på alle sider, med datoer for besøgsdage og infomøder",
      "Økonomi: pris pr. uge, elevstøtte og hvad der er med i prisen",
      "Elevliv: en uge på skolen, video, og historier fra elever og forældre (med samtykke)",
      "FAQ til forældre: værelser, mobil, mad, weekender, trivsel",
      "Deres Nextview360-tour indbygget på siden, så man kan se skolen hjemmefra",
      "Ingen elevers navne eller personlige oplysninger uden samtykke",
    ],
    checklist: [
      { key: "efterskole-linjer", area: "Indhold", what: "Linjefag og valgfag med kort beskrivelse og billeder", why: "Én side pr. linje vinder i Google" },
      { key: "efterskole-datoer", area: "Indhold", what: "Datoer for besøgsdage og infomøder", why: "\"Book besøgsdag\" på alle sider" },
      { key: "efterskole-oekonomi", area: "Indhold", what: "Pris pr. uge, elevstøtte og hvad der er med", why: "Forældrenes vigtigste spørgsmål" },
      { key: "efterskole-tilmelding", area: "Adgange", what: "Hvilket system de bruger til tilmelding", why: "Så vi kan linke eller bygge det ind" },
      { key: "efterskole-samtykke", area: "Jura", what: "Samtykke til billeder, video og historier fra elever", why: "Ingen elever uden samtykke" },
    ],
    directions: [
      { name: "A, Energi", note: "Versaler, kraftig kontrast, store elevbilleder." },
      { name: "B, Varm og rund", note: "Bløde former, grøn eller blå, genvejsbjælke." },
    ],
    avoid: "Datoer, der skrives i hånden og bliver gamle, tunge videoer, der gør siden langsom på mobil, og billeder af elever uden samtykke.",
    references: [
      { name: "Vejstrup Efterskole", url: "", note: "\"Bliv elev\" i toppen og en booking af besøgsdag direkte på forsiden. Linjerne som kort med én sætning hver, og en film med eleverne." },
      { name: "Høng Efterskole", url: "", note: "Tilmelding og \"Tilmeld dig rundvisning\" i menuen, linjefag som kort med en kort pitch, og én tydelig knap til åbent hus." },
      { name: "Oure", url: "", note: "Besøgsdage med datoer og billeder, der er nemme at overskue, og historier fra elever og forældre." },
    ],
    integrations: "Tilmeldingssystem (link eller indbygget). 360°-rundvisningen på siden (\"Se skolen nu\").",
  }),
  restaurant: p({ name: "Restaurant og café", actions: "Book bord, se menu", mainAction: "book", schemaKind: "Restaurant", sitemap: [{ slug: "menu", name: "Menu", note: "" }, { slug: "selskaber", name: "Selskaber", note: "" }], integrations: "Bordbestilling. 360°-rundvisningen kan altid sættes ind." }),
  hotel: p({ name: "Hotel, camping, feriested", actions: "Book ophold", mainAction: "book", schemaKind: "Hotel", sitemap: [{ slug: "vaerelser", name: "Værelser og pladser", note: "" }, { slug: "oplevelser", name: "Oplevelser i området", note: "" }], integrations: "Booking. 360°-rundvisningen kan altid sættes ind. Camping bruger schema-typen Campground." }),
  fitness: p({ name: "Fitness og sport", actions: "Prøvetime, bliv medlem", mainAction: "tilmeld", schemaKind: "ExerciseGym", sitemap: [{ slug: "hold", name: "Hold", note: "" }, { slug: "centre", name: "Centre", note: "" }] }),
  haandvaerker: p({ name: "Håndværker og erhverv", actions: "Ring, få tilbud", mainAction: "ring", schemaKind: "LocalBusiness", sitemap: [{ slug: "ydelser", name: "Ydelser", note: "Én side pr. ydelse + by" }] }),
  klinik: p({ name: "Klinik (tand, fys, læge)", actions: "Book tid", mainAction: "book", schemaKind: "MedicalClinic", sitemap: [{ slug: "behandlinger", name: "Behandlinger", note: "Én side pr. behandling, by" }] }),
  butik: p({ name: "Butik med fysisk forretning", actions: "Find vej, ring", mainAction: "besoeg", schemaKind: "Store", sitemap: [{ slug: "maerker", name: "Mærker", note: "" }, { slug: "kategorier", name: "Kategorier", note: "" }] }),
};

const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const ACTIONS = ["ring", "formular", "book", "koeb", "tilmeld", "besoeg"] as const;

/** Anything into a profile: unknown keys dropped, lengths capped (it is saved as it comes back). */
export function profileOf(raw: unknown): ProfileData {
  const o = obj(raw);
  const item = (x: unknown, prefix: string, i: number): ChecklistItem => {
    const c = obj(x);
    return { key: s(c.key, 60).replace(/[^a-z0-9-]/g, "") || `${prefix}-${i + 1}`, area: s(c.area, 40) || "Indhold", what: s(c.what, 200), why: s(c.why, 200) };
  };
  return {
    name: s(o.name, 60),
    actions: s(o.actions, 120),
    mainAction: ACTIONS.includes(o.mainAction as never) ? (o.mainAction as MainAction) : "",
    schemaKind: /^[A-Za-z]{3,40}$/.test(String(o.schemaKind)) ? String(o.schemaKind) : "LocalBusiness",
    sitemap: arr(o.sitemap, 30)
      .map((x) => obj(x))
      .map((x) => ({ slug: s(x.slug, 60).toLowerCase().replace(/[^a-z0-9/-]/g, ""), name: s(x.name, 60), note: s(x.note, 300) }))
      .filter((x) => x.slug && x.name),
    front: arr(o.front, 20)
      .map((x) => obj(x))
      .map((x) => ({ label: s(x.label, 200), block: s(x.block, 30) }))
      .filter((x) => x.label),
    requirements: arr(o.requirements, 30).map((x) => s(x, 400)).filter(Boolean),
    checklist: arr(o.checklist, 40).map((x, i) => item(x, "ekstra", i)).filter((x) => x.what),
    directions: arr(o.directions, 4)
      .map((x) => obj(x))
      .map((x) => ({ name: s(x.name, 80), note: s(x.note, 400) }))
      .filter((x) => x.name),
    avoid: s(o.avoid, 600),
    references: arr(o.references, 12)
      .map((x) => obj(x))
      .map((x) => ({ name: s(x.name, 80), url: /^https:\/\/[^\s"<>]+$/.test(String(x.url)) ? s(x.url, 300) : "", note: s(x.note, 600) }))
      .filter((x) => x.name),
    integrations: s(o.integrations, 600),
  };
}

/** The onboarding of one site: kept in its strategy (lib/sites/strategy.ts). */
export type Onboarding = {
  /** The day of the kick-off meeting (yyyy-mm-dd), "" = not held. */
  meeting: string;
  /** Status and a note per checklist item, by its key. */
  items: Record<string, { status: ChecklistStatus; note: string }>;
  /** The profile's extra items, copied when the profile was chosen, plus our own. */
  extra: ChecklistItem[];
  /** The customer's approvals: who and when (yyyy-mm-dd). */
  structureApproved: string;
  designApproved: string;
  /** The launch checklist: item key -> the day it was ticked (yyyy-mm-dd). */
  launch: Record<string, string>;
};

export const EMPTY_ONBOARDING: Onboarding = { meeting: "", items: {}, extra: [], structureApproved: "", designApproved: "", launch: {} };

/** Moving a site and launching it: before, on the day and the 30 days after (the same for every customer). */
export const LAUNCH_CHECKLIST: { key: string; when: "Før" | "Lanceringsdagen" | "De første 30 dage"; text: string }[] = [
  { key: "flytteliste", when: "Før", text: "Flyttelisten er gennemgået: hver gammel adresse peger på en ny side" },
  { key: "godkendt", when: "Før", text: "Kunden har godkendt siden" },
  { key: "mobil", when: "Før", text: "Siden er set igennem på en telefon: menu, knapper, formular og ring-knap virker" },
  { key: "sporing", when: "Før", text: "Analytics og pixels er flyttet med (under Google og måling), så de kun kører efter samtykke" },
  { key: "mx", when: "Før", text: "Mailens MX-opsætning er skrevet ned og røres ikke ved skiftet" },
  { key: "dns", when: "Lanceringsdagen", text: "Domænet peger på den nye side (CNAME)" },
  { key: "mailtjek", when: "Lanceringsdagen", text: "Mail virker efter skiftet: en testmail er sendt og modtaget" },
  { key: "formular", when: "Lanceringsdagen", text: "En prøvehenvendelse er sendt fra siden og er landet i Arpo" },
  { key: "omdirigeringer", when: "Lanceringsdagen", text: "Et par gamle adresser er prøvet og lander på den rigtige side" },
  { key: "search-console", when: "Lanceringsdagen", text: "Search Console: domænet er bekræftet og sitemap.xml er indsendt" },
  { key: "404", when: "De første 30 dage", text: "404-vagten er tom, eller adresserne har fået en omdirigering" },
  { key: "placeringer", when: "De første 30 dage", text: "Placeringerne er målt før og efter skiftet" },
  { key: "rapport", when: "De første 30 dage", text: "Før-og-efter-rapporten er sendt til kunden" },
];

const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

export function onboardingOf(raw: unknown): Onboarding {
  const o = obj(raw);
  const items: Onboarding["items"] = {};
  for (const [k, v] of Object.entries(obj(o.items)).slice(0, 120)) {
    if (!/^[a-z0-9-]{1,60}$/.test(k)) continue;
    const x = obj(v);
    items[k] = { status: (["mangler", "modtaget", "ikke"] as const).includes(x.status as never) ? (x.status as ChecklistStatus) : "mangler", note: s(x.note, 300) };
  }
  const extra = arr(o.extra, 60)
    .map((x) => obj(x))
    .map((x) => ({ key: s(x.key, 60).replace(/[^a-z0-9-]/g, ""), area: s(x.area, 40) || "Indhold", what: s(x.what, 200), why: s(x.why, 200) }))
    .filter((x) => x.key && x.what);
  const launch: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(o.launch))) if (LAUNCH_CHECKLIST.some((x) => x.key === k) && day(v)) launch[k] = day(v);
  return { meeting: day(o.meeting), items, extra, structureApproved: s(o.structureApproved, 120), designApproved: s(o.designApproved, 120), launch };
}

/** The site's whole checklist: the common items and its own extras. */
export const checklistOf = (o: Onboarding): ChecklistItem[] => [...COMMON_CHECKLIST, ...o.extra.filter((x) => !COMMON_CHECKLIST.some((c) => c.key === x.key))];
export const statusOf = (o: Onboarding, key: string): ChecklistStatus => o.items[key]?.status ?? "mangler";
/** Items still missing. */
export const missingOf = (o: Onboarding) => checklistOf(o).filter((i) => statusOf(o, i.key) === "mangler");
