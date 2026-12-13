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
