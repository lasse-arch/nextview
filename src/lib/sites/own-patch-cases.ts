/*
 * The case pages on nextview360.dk in one red thread, the same for every branch (December 2026, DRAFT - not in
 * OWN_PATCHES until the owner has said "godkendt"):
 *   1. the opening: the place, what they wanted (never "a problem"), and "Se touren", which opens the tour layer
 *   2. what they wanted, and how the tour helps them do it in a smarter way (no facts grid)
 *   3. what we built (only with real pictures from the tour)
 *   4. one menu, several journeys: the visitor, the parents, the grandparents and the others who help decide
 *   5. "Se også" and the close.
 * Under it all, unsaid: the tour makes people want to come and see the place for real.
 * Texts in [brackets] are placeholders the owner fills in with real facts - nothing about a customer is made up.
 */

type Json = Record<string, unknown>;

const item = (x: Json): Json => ({ images: [], list: [], meta: [], actions: [], taps: [], ...x });
const section = (template: string, x: Json): Json => ({ tone: "plain", type: "section", template, images: [], items: [], list: [], actions: [], ...x });

/** The tours on tour.nextview360.dk (only those; the old explore links don't open in the layer). */
export const CASE_TOURS = {
  stidsholt: "https://tour.nextview360.dk/[stidsholt]",
  mors: "https://tour.nextview360.dk/[hojskolen-mors]",
  frederikshavn: "https://tour.nextview360.dk/frederikshavn-friskole-s-i",
};

const seeAlso = (skip: string): Json =>
  section("caseCards", {
    tone: "soft",
    title: "Se også",
    items: [
      { slug: "stidsholt-efterskole", label: "Efterskole", title: "Stidsholt Efterskole", text: "En tour, der følger eleven fra første klik til første skoledag.", image: { src: "/site/img/st-drone.webp", alt: "Stidsholt Efterskole fra luften" } },
      { slug: "hojskolen-mors", label: "Højskole", title: "Højskolen Mors", text: "Kommende kursister kan mærke stedet, før de melder sig til." },
      { slug: "frederikshavn-friskole", label: "Friskole", title: "Frederikshavn Friskole", text: "Forældre kan se skolen og SFO'en, før de vælger skole til deres barn." },
    ]
      .filter((x) => x.slug !== skip)
      .map(({ slug, ...x }) => item({ ...x, href: `/cases/${slug}`, linkLabel: "Se casen" })),
  });

const closing = (title: string, tour: string, branch?: { label: string; href: string }): Json =>
  section("closing", {
    title,
    lead: "Vi bygger tours, hvor hver gæst finder svar på sine egne spørgsmål, og hvor stedet bliver husket.",
    actions: [{ label: "Se touren", href: tour }, { label: "Få en lignende løsning", href: "#kontakt" }, ...(branch ? [branch] : [])],
  });

/** Stidsholt: the same real content, in the new thread (no facts grid, "Se touren", the menu built for several journeys). */
export function stidsholtCase(old: Json[]): Json[] {
  const tour = CASE_TOURS.stidsholt;
  const showcase = old.find((b) => b.template === "showcase");
  const items = Array.isArray(showcase?.items) ? (showcase.items as Json[]) : [];
  const menu = items.map((i) =>
    i.label === "Skaber tillid"
      ? {
          ...i,
          title: "Én menu, bygget til alle, der er med i valget",
          text: "Eleven spørger: *Er det her noget for mig?* Forældrene spørger: *Hvor skal mit barn bo, og hvordan ser en dag ud?* Bedsteforældre og andre, der hjælper med valget, vil bare se stedet.\n\nMenuen er bygget, så hver af dem finder sit eget svar: velkomsten, årshjulet, hverdagen, skoledagen og hjemmet. Skolens eget logo og farver gør, at touren føles som Stidsholt.",
          actions: [{ label: "Se touren", href: tour }],
        }
      : i,
  );
  return [
    {
      tone: "plain",
      type: "hero",
      variant: "case",
      title: "Stidsholt Efterskole",
      note: "Efterskole ved Sæby",
      lead: "Stidsholt ville vise, hvordan det føles at gå på skolen. Nu kan en kommende elev gå fra velkomsten til sit mulige værelse, hjemme fra sofaen.",
      actions: [{ label: "Se touren", href: tour }, { label: "Få en lignende løsning", href: "#kontakt" }],
      image: { src: "/site/img/stidsholt-tour-poster.webp", alt: "Optagelse fra touren hos Stidsholt Efterskole" },
      video: "/site/img/stidsholt-tour.mp4",
      tiles: [],
      proof: [],
      matches: [],
      ticks: [],
    },
    section("facts", {
      title: "Det, Stidsholt ville",
      lead: "At vælge efterskole er et valg, hele familien tager sammen. Mange bor langt fra skolen og når kun at komme forbi én gang.",
      body: "Stidsholt ville give familierne et ægte billede af skolen længe før det. Vi hjalp dem med at gøre det på en smartere måde: en tour, der fortæller skolens historie, svarer på spørgsmålene undervejs og bliver brugt hele vejen fra hjemmesiden til første skoledag.",
    }),
    ...(showcase ? [{ ...showcase, title: "Det har vi bygget", lead: undefined, items: menu }] : []),
    section("journey", {
      title: "Én tour, flere rejser",
      lead: "Den samme tour gør noget forskelligt, alt efter hvem der går rundt i den.",
      items: [
        item({ label: "Er det her noget for mig?", title: "Eleven", heading: "Eleven går rundt på egen hånd", text: "Fra opholdsstuen til spisesalen og videre til sit mulige værelse. Den unge ser hverdagen, linjefagene og årshjulet i sit eget tempo, og kan vise vennerne det bagefter.", list: ["Hjemmeside", "Mobil"] }),
        item({ label: "Er det trygt?", title: "Forældrene", heading: "Forældrene ser, hvor deres barn skal bo", text: "Husene, værelserne og en almindelig skoledag. \"Ledige pladser\" og \"Bliv elev\" ligger lige i menuen, når familien er klar.", list: ["Boliger", "Hverdag", "Ledige pladser"] }),
        item({ label: "Vi vil også se det", title: "Familien", heading: "Bedsteforældre og andre, der hjælper med valget", text: "Linket kan sendes videre, så alle ser det samme hjemmefra og kan snakke om det samme sted.", list: ["Delelink", "Mail", "SMS"] }),
        item({ label: "Vi kender vejen", title: "Besøget", heading: "Når familien kommer forbi", text: "De har allerede gået rundt. De ved, hvor spisesalen ligger, og hvilket hus de gerne vil se. Besøget handler ikke om at finde vej, men om at mærke stemningen.", list: ["Rundvisning", "Åbent hus"] }),
        item({ label: "Find vej", title: "Første uge", heading: "Nye elever finder rundt", text: "Klasselokaler, musiklokale og spisesal ligger som punkter i touren, så nye elever kan bruge den på mobilen de første dage.", list: ["Mobil", "QR-kode"] }),
      ],
    }),
    seeAlso("stidsholt-efterskole"),
    closing("Er I også en efterskole?", tour, { label: "Tours til efterskoler", href: "/brancher/efterskoler" }),
  ];
}

/** Højskolen Mors: a new case page. Facts in [brackets] come from the owner. */
export function morsCase(): Json[] {
  const tour = CASE_TOURS.mors;
  return [
    { tone: "plain", type: "hero", variant: "case", title: "Højskolen Mors", note: "Højskole på Mors", lead: "Højskolen Mors ville vise stemningen på stedet til kommende kursister. Nu kan man gå rundt på skolen, før man melder sig til.", actions: [{ label: "Se touren", href: tour }, { label: "Få en lignende løsning", href: "#kontakt" }], tiles: [], proof: [], matches: [], ticks: [] },
    section("facts", {
      title: "Det, Højskolen Mors ville",
      lead: "Et højskoleophold er noget, man glæder sig til længe. Man vil vide, hvor man skal bo, hvem man skal være sammen med, og hvordan en dag ser ud.",
      body: "[Hvad skolen ville opnå, med deres egne ord.] Vi hjalp dem med at gøre det på en smartere måde: en tour med en menu, der svarer på det, kursisterne spørger om, og som kan deles med dem, der er med i beslutningen.",
    }),
    section("journey", {
      title: "Én tour, flere rejser",
      lead: "Den samme tour gør noget forskelligt, alt efter hvem der går rundt i den.",
      items: [
        item({ label: "Er det her noget for mig?", title: "Kursisten", heading: "Kursisten finder sit ophold", text: "[Værelser, fag og fællesskab, som de ligger i touren.] Man går rundt i sit eget tempo og ser, hvor man skal bo og være.", list: ["Hjemmeside", "Mobil"] }),
        item({ label: "Er det trygt?", title: "Familien", heading: "Forældre og familie ser stedet", text: "Linket kan sendes videre, så familien ser det samme og kan snakke om det samme sted.", list: ["Delelink", "Mail", "SMS"] }),
        item({ label: "Vi kender vejen", title: "Ankomsten", heading: "Når kursisten kommer", text: "Første dag er ikke første gang, man ser skolen. Man ved, hvor man skal hen, og kan bruge dagen på dem, man skal være sammen med.", list: ["Første dag"] }),
      ],
    }),
    seeAlso("hojskolen-mors"),
    closing("Er I også en højskole?", tour),
  ];
}

/** Frederikshavn Friskole: a new case page. Facts in [brackets] come from the owner. */
export function frederikshavnCase(): Json[] {
  const tour = CASE_TOURS.frederikshavn;
  return [
    { tone: "plain", type: "hero", variant: "case", title: "Frederikshavn Friskole", note: "Friskole i Frederikshavn", lead: "Frederikshavn Friskole ville vise forældre, hvordan en dag på skolen ser ud. Nu kan familien gå rundt i klasserne og SFO'en hjemmefra.", actions: [{ label: "Se touren", href: tour }, { label: "Få en lignende løsning", href: "#kontakt" }], tiles: [], proof: [], matches: [], ticks: [] },
    section("facts", {
      title: "Det, Frederikshavn Friskole ville",
      lead: "Valget af skole er et af de første store valg, forældre tager for deres barn. De vil vide, hvor barnet skal være hele dagen.",
      body: "[Hvad skolen ville opnå, med deres egne ord.] Vi hjalp dem med at gøre det på en smartere måde: en tour med punkter i rummene, som forældrene kan gå rundt i, før de vælger.",
    }),
    section("journey", {
      title: "Én tour, flere rejser",
      lead: "Den samme tour gør noget forskelligt, alt efter hvem der går rundt i den.",
      items: [
        item({ label: "Er det trygt?", title: "Forældrene", heading: "Forældrene ser hele dagen", text: "Fra klasselokalet til SFO'en. Punkterne i touren fortæller om rummene, så forældrene ved, hvor barnet skal være. [Mere fra touren.]", list: ["Hjemmeside", "SFO"] }),
        item({ label: "Hvor skal jeg være?", title: "Barnet", heading: "Barnet ser sin nye skole", text: "Barnet kan se klassen og SFO'en sammen med sine forældre, så det nye bliver kendt.", list: ["Mobil", "Tablet"] }),
        item({ label: "Vi vil også se det", title: "Familien", heading: "Bedsteforældre og andre, der hjælper til", text: "Linket kan sendes videre, så alle ser det samme sted.", list: ["Delelink", "Mail", "SMS"] }),
        item({ label: "Vi kender vejen", title: "Besøget", heading: "Når familien kommer forbi", text: "De har allerede set skolen. Besøget handler om menneskerne og stemningen.", list: ["Rundvisning", "Indskrivning"] }),
      ],
    }),
    seeAlso("frederikshavn-friskole"),
    closing("Er I også en skole?", tour),
  ];
}
