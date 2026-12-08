import type { SiteBlock } from "@/lib/sites/content";

/*
 * Every block the engine has, with every field, empty - and what it is good
 * for. Shared by the editor (block-form.tsx) and the server (the design
 * import fills these). The engine's contract (site-engine/src/schema.ts)
 * stays the authority.
 */

const link = () => ({ label: "", href: "" });
const image = () => ({ src: "", alt: "" });

/** Every block the engine has, with every field, empty - and what it is good for. */
export const TEMPLATES: Record<string, { name: string; about: string; make: () => SiteBlock }> = {
  hero: { name: "Åbning", about: "Sidens første sætning med billede og knapper. Vis stedet eller folkene, ikke bare tekst.", make: () => ({ type: "hero", variant: "split", eyebrow: "", title: "", lead: "", actions: [link()], image: image(), tone: "plain" }) },
  textImage: { name: "Tekst og billede", about: "Fortæl én ting ordentligt, med et rigtigt billede. Det stærkeste værn mod skabelon-look.", make: () => ({ type: "textImage", variant: "imageLeft", eyebrow: "", title: "", body: "", image: image(), steps: [], actions: [], tone: "plain" }) },
  services: { name: "Ydelser", about: "Det, de laver. Brug liste eller nummereret frem for ikon-kort, og gerne billeder.", make: () => ({ type: "services", variant: "list", eyebrow: "", title: "", intro: "", items: [{ title: "", text: "", href: "", linkLabel: "", image: image() }], actions: [], tone: "plain" }) },
  facts: { name: "Tal og fakta", about: "Op til fire sande tal. Ingen \"100%\" eller \"24/7\", medmindre det kan dokumenteres.", make: () => ({ type: "facts", variant: "row", title: "", intro: "", items: [{ value: "", title: "", text: "" }], tone: "soft" }) },
  team: { name: "Medarbejdere", about: "Rigtige mennesker med navn, rolle og foto. Gør siden menneskelig.", make: () => ({ type: "team", variant: "cards", title: "", intro: "", people: [{ name: "", role: "", phone: "", email: "", photo: image(), areas: [] }], tone: "plain" }) },
  steps: { name: "Trin", about: "Sådan foregår det, fra første kontakt til færdig.", make: () => ({ type: "steps", eyebrow: "", title: "", intro: "", items: [{ title: "", text: "" }, { title: "", text: "" }], tone: "plain" }) },
  pricing: { name: "Priser", about: "Pakker med pris og indhold. Ærlige priser skiller sig ud.", make: () => ({ type: "pricing", title: "", intro: "", plans: [{ name: "", badge: "", price: "", unit: "", note: "", features: [], action: link(), featured: false }], footnote: "", tone: "plain" }) },
  faq: { name: "Spørgsmål og svar", about: "De spørgsmål, kunderne faktisk stiller. Bruges også af Google og AI-svar.", make: () => ({ type: "faq", title: "", items: [{ q: "", a: "" }], tone: "plain" }) },
  news: { name: "Nyheder", about: "Det seneste, med dato.", make: () => ({ type: "news", variant: "list", title: "", items: [{ date: "", title: "", href: "", excerpt: "" }], tone: "plain" }) },
  contact: { name: "Kontakt", about: "Formular, der lander i Arpo under Henvendelser.", make: () => ({ type: "contact", variant: "form", title: "", lead: "", fields: ["phone", "message"], interests: [], lines: [], years: [], askRole: false, note: "", submitLabel: "", privacy: "", tone: "plain" }) },
  visit: { name: "Ønsk et besøg", about: "Familien skriver, hvilke dage og tidspunkter der passer. Lander under Henvendelser, hvor skolen bekræfter en tid.", make: () => ({ type: "visit", title: "Kom og besøg os", lead: "", lines: [], years: [], askRole: true, times: ["Formiddag", "Eftermiddag"], days: 3, note: "", thanks: "", submitLabel: "", privacy: "", tone: "soft" }) },
  jobs: { name: "Jobopslag", about: "Ledige stillinger, der foldes ud med hele teksten og en knap til at søge. Med en opslagsdato kan Google Jobs vise dem; efter fristen står de som lukkede.", make: () => ({ type: "jobs", eyebrow: "", title: "", intro: "", items: [{ title: "", employment: "fuldtid", place: "", start: "", posted: "", deadline: "", body: "", apply: link() }], empty: "", more: link(), tone: "plain" }) },
  booking: { name: "Booking", about: "Det, der kan bookes, med tid og pris, og en knap til kundens eget bookingsystem. Systemet åbner først ved klik, så det giver ingen cookies på siden.", make: () => ({ type: "booking", eyebrow: "", title: "", intro: "", items: [{ name: "", duration: "", price: "", href: "" }], action: link(), call: true, note: "", tone: "plain" }) },
  quiz: { name: "Quiz", about: "Fx \"Hvilken linje passer til dig?\" Hvert svar giver point til et eller flere resultater (skriv resultatets navn). Regnes ud i browseren; intet gemmes.", make: () => ({ type: "quiz", title: "", lead: "", questions: [{ q: "", answers: [{ label: "", to: [] }, { label: "", to: [] }] }], results: [{ name: "", text: "", action: link() }, { name: "", text: "", action: link() }], resultLabel: "", alsoLabel: "", submitLabel: "", again: "", missing: "", tone: "plain" }) },
  support: { name: "Hvad koster det? (elevstøtte)", about: "Efterskole: familien skriver husstandsindkomst og antal søskende og ser statens støtte pr. uge og hvad de selv betaler. Statens satser ligger i motoren. Regnes ud i browseren; intet sendes eller gemmes.", make: () => ({ type: "support", title: "", lead: "", pricePerWeek: 0, weeks: 0, note: "", tone: "plain" }) },
  files: { name: "Materiale til fagfolk", about: "PDF'er at hente, fx til UU-vejledere og kommuner: målgruppe, dagligdag, priser for kommuner. Med en fast kontaktperson for fagfolk.", make: () => ({ type: "files", title: "", lead: "", items: [{ label: "", about: "", file: "" }], person: { name: "", role: "", phone: "", email: "" }, tone: "plain" }) },
  privacy: { name: "Privatlivspolitik", about: "Skrives af sig selv ud fra det, siden bruger (formularer, måling, cookies, kort, video, tour, mails). Alle sider får den under /privatlivspolitik; brug blokken kun, hvis den skal stå et andet sted eller have egne afsnit.", make: () => ({ type: "privacy", title: "", intro: "", retention: "", extra: "", updated: "", tone: "plain" }) },
  signup: { name: "Tilmelding", about: "Venteliste eller nyhedsbrev om ét emne.", make: () => ({ type: "signup", title: "", lead: "", topic: "", submitLabel: "", tone: "soft" }) },
  cta: { name: "Opfordring", about: "Én tydelig handling, gerne med de personer, man kommer til at tale med.", make: () => ({ type: "cta", variant: "dark", title: "", text: "", actions: [link()], people: [], tone: "plain" }) },
  text: { name: "Tekst", about: "Ren tekst med overskrift (fx vilkår eller en længere historie).", make: () => ({ type: "text", title: "", body: "", tone: "plain" }) },
  gallery: { name: "Galleri", about: "Kundens egne billeder. Swipe-udgaven er god på mobil (linjer, værelser, retter).", make: () => ({ type: "gallery", variant: "grid", eyebrow: "", title: "", intro: "", images: [image()], tone: "plain" }) },
  reviews: { name: "Udtalelser", about: "Rigtige udtalelser fra kundens kunder, kun med tilladelse. Aldrig skrevet af os eller nextviewAI.", make: () => ({ type: "reviews", variant: "cards", eyebrow: "", title: "", intro: "", items: [{ quote: "", name: "", role: "", source: "", rating: "" }], tone: "plain" }) },
  hours: { name: "Åbningstider", about: "Åbnings- eller kontortider, med adresse og telefon ved siden af.", make: () => ({ type: "hours", eyebrow: "", title: "", intro: "", rows: [{ label: "", time: "" }], note: "", contact: true, tone: "plain" }) },
  map: { name: "Kort", about: "Kort over adressen med \"Find vej\". Hentes først fra Google, når den besøgende klikker.", make: () => ({ type: "map", eyebrow: "", title: "", intro: "", address: "", tone: "plain" }) },
  video: { name: "Video", about: "YouTube, Vimeo eller en .mp4-fil. Spiller først ved klik, med kundens eget stillbillede.", make: () => ({ type: "video", eyebrow: "", title: "", intro: "", url: "", poster: image(), tone: "plain" }) },
  tour: { name: "360° rundvisning", about: "Kundens Nextview360-tour direkte på siden. Hentes først ved klik, så siden er hurtig på mobil.", make: () => ({ type: "tour", eyebrow: "", title: "", intro: "", url: "", poster: image(), tone: "plain" }) },
  shop: { name: "Webshop (Shopify)", about: "Varer fra kundens Shopify-butik som kort med pris og en knap til varen i butikken. Hent dem med knappen i blokken.", make: () => ({ type: "shop", eyebrow: "", title: "", intro: "", store: "", buttonLabel: "Køb", items: [{ name: "", price: "", href: "" }], more: { label: "Se hele butikken", href: "" }, tone: "plain" }) },
  kode: { name: "Kundens egen kode", about: "En funktion, kun denne kunde har (fra kundens kode-mappe). Kode-agenten under Design bygger den og lægger blokken på.", make: () => ({ type: "kode", name: "", title: "", data: {}, tone: "plain" }) },
  logos: { name: "Logoer", about: "Kunder, samarbejdspartnere eller certificeringer, kun med deres tilladelse.", make: () => ({ type: "logos", eyebrow: "", title: "", intro: "", items: [{ image: image(), href: "" }, { image: image(), href: "" }], tone: "plain" }) },
};

