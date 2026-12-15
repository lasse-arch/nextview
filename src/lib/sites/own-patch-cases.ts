/*
 * The case pages on nextview360.dk in one red thread, the same for every branch (December 2026, DRAFT - not in
 * OWN_PATCHES until the owner has said "godkendt"):
 *   1. the opening: the place, what they wanted (never "a problem"), and "Se touren", which opens the tour layer
 *   2. what they wanted, and how the tour helps them do it in a smarter way (no facts grid)
 *   3. the tour chapter by chapter (caseTour): text for search engines beside the real picture, opening the tour there
 *   4. how it was made (or one menu, several journeys, where there are no pictures yet)
 *   5. "Se også" and the close.
 * Under it all, unsaid: the reader (another school, shop, place) wants the same - the case shows the real product,
 * the tour itself, with every chapter opening it on that spot.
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
    lead: "Vi planlægger, optager og bygger touren, og I får ét link til hjemmesiden, mails, annoncer og messer.",
    actions: [{ label: "Se touren", href: tour }, { label: "Få en lignende løsning", href: "#kontakt" }, ...(branch ? [branch] : [])],
  });

/**
 * Stidsholt: the real content in the thread - what they wanted, then the tour chapter by chapter (each picture opens
 * the tour on that very spot), how it was made, and "Se også". The hidden message: you can have this too.
 */
export function stidsholtCase(old: Json[]): Json[] {
  const tour = CASE_TOURS.stidsholt;
  const at = (rum: string) => `${tour}?rum=${rum}`;
  const process = old.find((b) => b.template === "process");
  return [
    {
      tone: "plain",
      type: "hero",
      variant: "case",
      title: "Stidsholt Efterskole",
      note: "Virtuel rundvisning af en efterskole ved Sæby",
      lead: "Stidsholt ville vise, hvordan det føles at gå på skolen. Vi byggede en tour, hvor kommende elever og deres familier går fra forstanderens velkomst til deres mulige værelse, med svar på deres spørgsmål undervejs.",
      actions: [{ label: "Se touren", href: tour }, { label: "Book et møde", href: "#kontakt" }],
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
      body: "Stidsholt ville give familierne et ægte billede af skolen længe før det, på hjemmesiden, i mails og på messer. Vi hjalp dem med at gøre det på en smartere måde: en virtuel rundvisning, der fortæller skolens historie, svarer på spørgsmålene i rummene og bliver brugt hele vejen fra første klik til første skoledag.",
    }),
    section("caseTour", {
      title: "Touren, kapitel for kapitel",
      lead: "Det hele ligger i touren. Tryk på et billede, og stå selv på stedet.",
      items: [
        item({ label: "Velkomst", title: "Touren starter med et velkommen, ikke med en gang", text: "Første stop er forstanderen, der byder velkommen direkte på væggen. Teksten møder den unge, hvor de er: *er det her noget for mig?* Derfra går historien videre gennem årshjulet, hverdagen, skoledagen og elevernes hjem.", image: { src: "/site/img/st-velkommen.webp", alt: "Velkomst fra forstanderen i touren hos Stidsholt Efterskole" }, href: at("[velkomst]") }),
        item({ label: "Infopunkter", title: "Klik på et værelse, og læs om livet der", text: "Infopunkter i rummene åbner korte kort med fakta og stemning. På 4-mandsværelset står der, hvor mange der bor der, at der er eget bad og aflåseligt skab, og at eleverne bytter værelse tre gange om året. Hvert kort slutter med Book rundvisning og Se ledige pladser.", image: { src: "/site/img/st-vaerelse.webp", alt: "Infokort om et 4-mandsværelse i touren hos Stidsholt Efterskole" }, href: at("[vaerelse]") }),
        item({ label: "Menuen", title: "Én menu til alle, der er med i valget", text: "Eleven vil se hverdagen. Forældrene vil se, hvor deres barn skal bo. Bedsteforældrene vil bare se stedet. Menuen er bygget, så hver af dem finder sit eget svar: velkomsten, årshjulet, hverdagen, skoledagen og hjemmet, i skolens eget logo og farver.", image: { src: "/site/img/st-menu.webp", alt: "Menuen i touren hos Stidsholt Efterskole" }, href: tour }),
        item({ label: "Årshjulet", title: "Et helt skoleår på ét minut", text: "En animeret film viser skoleåret måned for måned: skolestart, linjetur til La Santa, idrætsdag og galla, med skolens egne billeder. Den ligger under Årshjul i menuen og bruges også på hjemmesiden, på messer og på sociale medier.", image: { src: "/site/img/stidsholt-aar-poster.webp", alt: "Årshjulet fra touren hos Stidsholt Efterskole" }, href: at("[aarshjul]") }),
        item({ label: "Fra luften", title: "Hele området på én gang", text: "Dronen viser skolen fra oven med punkter på husene, hallen og banerne. Et tryk på et punkt, og man står inde i bygningen.", image: { src: "/site/img/st-drone.webp", alt: "Stidsholt Efterskole fra luften i touren" }, href: at("[luften]") }),
        item({ label: "Find vej", title: "Nye elever finder rundt fra første dag", text: "Klasselokaler, musiklokale og spisesal ligger som punkter i touren. Nye elever kan bruge den på mobilen de første dage, og forældrene ved, hvor deres barn er.", image: { src: "/site/img/st-kort.webp", alt: "Kortet med punkter i touren hos Stidsholt Efterskole" }, href: at("[find-vej]") }),
      ],
    }),
    ...(process ? [{ ...process, title: "Sådan blev den lavet", tone: "soft" }] : []),
    seeAlso("stidsholt-efterskole"),
    closing("Skal vi vise jer, hvordan det kunne se ud hos jer?", tour, { label: "Tours til efterskoler", href: "/brancher/efterskoler" }),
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
