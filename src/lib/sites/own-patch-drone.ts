/* The approved Droneoptagelser page (December 2026), laid on by the own patch "drone-2026-12" (own-patch.ts). No prices. */

export const DRONE_TITLE = "Droneoptagelser og luftfoto | Nextview360";
export const DRONE_DESCRIPTION = "Droneoptagelser og luftfoto, der viser hele jeres sted og området omkring det. På hjemmesiden, som kort i jeres Nextview360 tour og i film. Aalborg og hele Danmark.";

export const DRONE_BLOCKS: Record<string, unknown>[] = [
  {
    type: "section",
    template: "drHero",
    eyebrow: "Droneoptagelser",
    title: "Vis hele stedet, *før de går ind.*",
    lead: "Dronen giver overblikket, touren tager folk med indenfor. Og de samme optagelser bliver til billeder og film, I kan bruge overalt.",
    actions: [
      { label: "Få et uforpligtende tilbud", href: "/kontakt" },
      { label: "Sådan hænger det sammen", href: "#sadan" },
    ],
  },
  {
    type: "section",
    template: "drThree",
    anchor: "sadan",
    title: "Fra luften og ind ad døren",
    items: [
      { title: "Overblikket fra luften", text: "Hele området på ét billede. Folk ser med det samme, hvor stort det er, og hvad der ligger rundt om." },
      { title: "Ind ad døren", text: "Et tryk på et punkt på luftfotoet, og man står indenfor i touren. Luftfotoet er kortet, man finder rundt med." },
      { title: "Billeder og film til alt det andet", text: "De samme optagelser kan bruges på hjemmesiden, Google-profilen, i opslag og i annoncer." },
    ],
    note: "Dronen gør touren lettere at finde rundt i. Touren gør dronebillederne til mere end et pænt billede.",
  },
  {
    type: "section",
    template: "drSplit",
    variant: "blaa",
    title: "Se, hvordan det hænger sammen",
    lead: "Luftfotoet bliver forsiden af touren. Folk vælger det sted, de vil se, og står indenfor. De kan altid hoppe op i luften igen og vælge et nyt sted. Bagefter klipper vi de samme optagelser til korte film.",
    list: ["Fra luften", "Ind ad døren", "Til film"],
  },
  {
    type: "section",
    template: "seoDo",
    variant: "lilla",
    title: "Det får I ud af dronen",
    items: [
      { title: "Luftfoto", text: "Skarpe billeder fra luften til forsiden, Google og opslag." },
      { title: "Kort i touren", text: "Luftfotoet med punkter, man trykker sig ind fra." },
      { title: "Panorama fra luften", text: "Et billede fra luften, man selv kan dreje rundt i." },
      { title: "Korte film", text: "Klip af området til annoncer, opslag og hjemmesiden." },
      { title: "Beliggenheden", text: "Vis vandet, skoven, byen og parkeringen omkring jer." },
      { title: "Efter reglerne", text: "Vi tjekker området og søger tilladelse, hvor det kræves." },
    ],
  },
  {
    type: "section",
    template: "teamIntro",
    images: [
      { src: "/site/img/gustav.webp", alt: "Gustav Enström" },
      { src: "/site/img/victor.webp", alt: "Victor Emil Rasmussen" },
      { src: "/site/img/lasse.webp", alt: "Lasse Sander Larsen" },
    ],
    note: "Gustav, Victor og Lasse er klar til at hjælpe dig.",
    title: "I taler med dem, der laver arbejdet",
    lead: "Det er os tre, der går jeres side igennem, laver arbejdet og følger op bagefter. Ingen mellemled og ingen ventekø.",
    body: "Ring eller skriv, så svarer en af os, og vi stopper ikke, før I er stolte af resultatet.",
    actions: [
      { label: "Book en uforpligtende snak", href: "/kontakt" },
      { label: "Mød holdet", href: "/om-os" },
    ],
  },
  {
    type: "section",
    template: "drSyn",
    variant: "fersken",
    eyebrow: "Det hænger sammen",
    title: "Én optagelse. Vist frem på hjemmesiden og i touren.",
    lead: "Dronen fanger hele jeres verden: stedet, området og det, der ligger rundt om. Optagelserne bliver toppen af jeres hjemmeside og kortet, man går ind fra i jeres Nextview360 tour.",
    list: [
      "På hjemmesiden: luftfoto og film, der viser stedet fra første sekund",
      "I touren: luftfotoet som kort, man trykker sig ind fra",
      "Det samme udtryk overalt, fordi det er de samme optagelser",
    ],
    actions: [
      { label: "Få et uforpligtende tilbud", href: "/kontakt" },
      { label: "Se Nextview360 tour", href: "/" },
    ],
  },
  {
    type: "faq",
    tone: "soft",
    title: "Spørgsmål om droneoptagelser",
    items: [
      { q: "Hvad koster droneoptagelser?", a: "Det afhænger af stedet, og hvad I skal bruge optagelserne til. Skriv eller ring, så giver vi jer et uforpligtende tilbud." },
      { q: "Hvad kan vi bruge optagelserne til?", a: "Til touren, hjemmesiden, Google-profilen, opslag og annoncer." },
      { q: "Må I flyve over alle områder?", a: "Vi flyver efter de danske droneregler og tjekker altid området på forhånd. Enkelte zoner kræver tilladelse, som vi søger om." },
    ],
  },
];

/**
 * The shorter Droneoptagelser page (14 Dec 2026, Lasse's brief): six sections, the drone first and the tour only from the
 * demo on - the texts are his, word for word. Laid on by the own patch "drone-2026-12b". Title and description as before.
 */
export const DRONE_BLOCKS_B: Record<string, unknown>[] = [
  {
    type: "section",
    template: "drTop",
    eyebrow: "Droneoptagelser",
    title: "Vis hele stedet, før de går ind.",
    lead: "Skarpe luftfotos og korte film, der viser jeres sted og alt det, der ligger rundt om. Til hjemmesiden, Google og jeres opslag.",
    image: { src: "/site/img/hals-luft.webp", alt: "Luftfoto af Hals Strand Camping" },
    actions: [
      { label: "Få et uforpligtende tilbud", href: "/kontakt" },
      { label: "Se eksempler ↓", href: "#eksempler" },
    ],
    list: ["Vi søger tilladelser", "Billeder og film fra samme flyvning", "Lokalt hold i Aalborg"],
  },
  {
    type: "section",
    template: "drGet",
    eyebrow: "Det får I",
    title: "Én flyvning. Materiale til det hele.",
    lead: "Vi flyver én gang og leverer billeder og film, I kan bruge alle steder.",
    items: [
      { title: "Luftfotos", text: "Skarpe billeder til forsiden, Google-profilen og opslag.", image: { src: "/site/img/hals-luft.webp", alt: "Luftfoto af en campingplads med pool" } },
      { title: "Korte film", text: "Klip af stedet og området til annoncer, reels og hjemmesiden.", image: { src: "/site/img/drone.webp", alt: "Dronebillede af et oplevelsessted" } },
      { title: "Panorama fra luften", text: "Et 360° billede fra luften, man selv kan dreje rundt i.", image: { src: "/site/img/ft-luften.webp", alt: "Panorama fra luften med punkter" } },
      { title: "Kort i jeres tour", text: "Luftfotoet med punkter, man trykker sig ind ad døren fra.", image: { src: "/site/img/st-drone.webp", alt: "Luftfoto med punkter i en tour" } },
    ],
  },
  {
    type: "section",
    template: "drDemo",
    anchor: "sadan",
    eyebrow: "Med en Nextview360 tour",
    title: "Fra luften og ind ad døren.",
    lead: "Luftfotoet bliver forsiden af jeres tour. Man trykker på et sted og står indenfor.",
    items: [
      { title: "Overblikket fra luften", text: "Hele området på ét billede" },
      { title: "Ind ad døren", text: "Tryk på et punkt og gå rundt i 360°" },
      { title: "Op i luften igen", text: "Vælg et nyt sted når som helst" },
    ],
  },
  {
    type: "section",
    template: "drCases",
    anchor: "eksempler",
    eyebrow: "Eksempler",
    title: "Set fra luften",
    items: [
      { title: "Hals Strand Camping", image: { src: "/site/img/hals-luft.webp", alt: "Hals Strand Camping set fra luften" } },
      { title: "Fun Art Blokhus", image: { src: "/site/img/drone.webp", alt: "Fun Art Blokhus set fra luften" } },
      { title: "Stidsholt Efterskole", image: { src: "/site/img/st-drone.webp", alt: "Stidsholt Efterskole set fra luften" } },
    ],
  },
  {
    type: "section",
    template: "drTeam",
    variant: "lilla",
    images: [
      { src: "/site/img/gustav.webp", alt: "Gustav Enström" },
      { src: "/site/img/victor.webp", alt: "Victor Emil Rasmussen" },
      { src: "/site/img/lasse.webp", alt: "Lasse Sander Larsen" },
    ],
    title: "I taler med dem, der flyver.",
    lead: "Gustav, Victor og Lasse planlægger, flyver og følger op. Ingen mellemled og ingen ventekø.",
    actions: [{ label: "Få et uforpligtende tilbud", href: "/kontakt" }],
    note: "+45 20 91 02 94",
  },
  {
    type: "faq",
    tone: "soft",
    title: "Spørgsmål om droneoptagelser",
    items: [
      { q: "Hvad koster droneoptagelser?", a: "Det afhænger af stedet, og hvad I skal bruge optagelserne til. Skriv eller ring, så giver vi jer et uforpligtende tilbud." },
      { q: "Hvad kan vi bruge optagelserne til?", a: "Til touren, hjemmesiden, Google-profilen, opslag og annoncer." },
      { q: "Må I flyve over alle områder?", a: "Vi tjekker området på forhånd og søger tilladelse der, hvor det kræves. I skal ikke selv gøre noget." },
      { q: "Kan vi få droneoptagelser uden en tour?", a: "Ja. Dronen kan bestilles alene, og I får luftfotos og film, I kan bruge overalt. Vil I senere have en tour, kan de samme optagelser bruges som kort i den." },
    ],
  },
];
