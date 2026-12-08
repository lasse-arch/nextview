"use client";

import { useState } from "react";
import type { SiteBlock, SiteImage } from "@/lib/sites/content";
import { FileField, ImageField } from "./media";
import { Area, Fold, IconBtn, ICONS, input, label, Lines, smallBtn } from "./ui";

/*
 * Editing a block: a form drawn from the block itself - texts, lists,
 * pictures and links - so every block the engine has can be edited without
 * JSON. The templates hold every field a block can have; empty ones are left
 * out before the engine checks the content (lib/sites/preview.ts). The
 * choices (variants, backgrounds, icons) mirror the engine's contract
 * (site-engine/src/schema.ts), which stays the authority.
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
  logos: { name: "Logoer", about: "Kunder, samarbejdspartnere eller certificeringer, kun med deres tilladelse.", make: () => ({ type: "logos", eyebrow: "", title: "", intro: "", items: [{ image: image(), href: "" }, { image: image(), href: "" }], tone: "plain" }) },
};

/** The shape of a new item in a list, where the block's own template has none. */
const ITEM_SHAPES: Record<string, unknown> = {
  "hero.tiles": { title: "", image: image(), href: "" },
  "cta.people": image(),
  "team.people": { name: "", role: "", phone: "", email: "", photo: image(), areas: [] },
  "textImage.steps": { title: "", text: "" },
  "gallery.images": image(),
  "reviews.items": { quote: "", name: "", role: "", source: "", rating: "", photo: image() },
  "hours.rows": { label: "", time: "" },
  "logos.items": { image: image(), href: "" },
  "hero.proof": { value: "", text: "" },
  "section.items": { title: "", text: "", label: "", href: "", linkLabel: "", image: image(), list: [], actions: [] },
  "section.images": image(),
  meta: { label: "", value: "" },
  actions: link(),
  social: link(),
};
/** Fields in the order a person reads a block; the rest after, the background last. */
const ORDER = ["variant", "eyebrow", "title", "lead", "intro", "body", "text", "q", "a", "image", "actions", "items", "people", "plans", "tiles", "steps"];
const rank = (k: string) => (k === "tone" ? 999 : ORDER.includes(k) ? ORDER.indexOf(k) : 100);

const VARIANTS: Record<string, [string, string][]> = {
  hero: [["split", "Delt"], ["image", "Stort billede"], ["tiles", "Fliser"], ["band", "Bånd"], ["minimal", "Kun tekst"], ["showcase", "Nextview360: forsiden"], ["page", "Nextview360: underside"], ["pageCenter", "Nextview360: centreret"], ["work", "Nextview360: cases"], ["branches", "Nextview360: brancher med søgning"], ["case", "Nextview360: case med film"], ["callers", "Nextview360: ringet op"]],
  facts: [["row", "Række"], ["cards", "Kort"]],
  services: [["list", "Liste"], ["numbered", "Nummereret"], ["grid", "Kort (gitter)"]],
  textImage: [["imageLeft", "Billede til venstre"], ["imageRight", "Billede til højre"]],
  team: [["cards", "Kort"], ["compact", "Kompakt"]],
  news: [["list", "Liste"], ["cards", "Kort"]],
  contact: [["form", "Formular"], ["info", "Kun oplysninger"], ["page", "Nextview360: kontaktsiden"]],
  cta: [["dark", "Mørk"], ["band", "Bånd"]],
  gallery: [["grid", "Gitter"], ["swipe", "Swipe (række)"]],
  reviews: [["cards", "Kort"], ["quote", "Ét stort citat"]],
};
const TONES: [string, string][] = [["plain", "Sidens egen"], ["soft", "Blød"], ["dark", "Mørk"]];
const ENGINE_ICONS = ["camera", "screen", "chart", "map", "star", "heart", "building", "school", "tent", "sun", "phone", "mail", "check", "clock", "people", "globe", "key", "leaf", "shield", "cart", "burst"];
const EMPLOYMENT: [string, string][] = [["fuldtid", "Fuldtid"], ["deltid", "Deltid"], ["elev", "Elev eller lærling"], ["praktik", "Praktik"], ["fritid", "Fritidsjob"], ["vikar", "Vikariat"]];
const CONTACT_FIELDS: [string, string][] = [["phone", "Telefon"], ["company", "Firma"], ["message", "Besked"]];

const LABELS: Record<string, string> = {
  variant: "Udgave", tone: "Baggrund", eyebrow: "Lille linje over overskriften", title: "Overskrift", lead: "Underrubrik", intro: "Indledning", body: "Tekst", text: "Tekst",
  actions: "Knapper", action: "Knap", image: "Billede", photo: "Foto", tiles: "Fliser", items: "Punkter", people: "Personer", plans: "Pakker", steps: "Trin",
  label: "Tekst på knappen", href: "Link", src: "Billedets adresse", alt: "Beskrivelse af billedet", caption: "Billedtekst", value: "Tal", name: "Navn", role: "Rolle",
  phone: "Telefon", email: "E-mail", areas: "Områder", more: "Link til mere", date: "Dato (åååå-mm-dd)", excerpt: "Uddrag", q: "Spørgsmål", a: "Svar",
  fields: "Felter i formularen", interests: "\"Hvad er du interesseret i?\" (ét valg pr. linje)", note: "Note", thanks: "Tak-besked", submitLabel: "Tekst på send-knappen",
  privacy: "Tekst om persondata", topic: "Emne (kort, små bogstaver)", badge: "Mærkat", price: "Pris", unit: "Enhed", features: "Indhold (én pr. linje)", featured: "Fremhævet",
  footnote: "Fodnote", linkLabel: "Tekst på linket", icon: "Ikon", anchor: "Anker (#)", id: "Id",
  images: "Billeder", quote: "Udtalelse (kundens egne ord)", rating: "Stjerner (1-5)", source: "Kilde (fx Google)", rows: "Rækker", time: "Tid", contact: "Vis adresse og telefon ved siden af",
  address: "Adresse (tom = virksomhedens egen)", url: "Link", poster: "Stillbillede",
  list: "Linjer (én pr. linje)", kicker: "Lille linje", heading: "Overskrift i panelet", meta: "Fakta", visual: "Tegning (fast)", tags: "Mærker",
  lines: "Linjer at vælge imellem (efterskole, én pr. linje)", years: "Skoleår at vælge imellem (fx 2027/28)", askRole: "Spørg hvem der skriver (forælder, den unge, UU-vejleder, kommune)", times: "Tidspunkter at krydse af (fx Formiddag)", questions: "Spørgsmål", answers: "Svar", to: "Giver point til (resultaternes navne, ét pr. linje)", results: "Resultater", resultLabel: "Overskrift over resultatet", file: "Filen (PDF)", retention: "Hvor længe I gemmer henvendelser (fx Vi sletter henvendelser to år efter sidste kontakt)", extra: "Egne afsnit (fx om ansøgninger eller kunder)", updated: "Senest ændret (ÅÅÅÅ-MM-DD)", person: "Kontaktperson for fagfolk", pricePerWeek: "Skolens pris pr. uge før støtte (kr., 0 = vis ikke)", weeks: "Antal uger i skoleåret (0 = vis ikke helårsprisen)", alsoLabel: "Overskrift over de næste forslag", again: "Tekst på \"prøv igen\"", missing: "Besked hvis et spørgsmål mangler svar", days: "Hvor mange dage de kan foreslå (1-3)",
  employment: "Ansættelse", place: "Arbejdssted", start: "Start (fx 1. marts eller Snarest)", posted: "Slået op (ÅÅÅÅ-MM-DD, til Google Jobs)", deadline: "Ansøgningsfrist (ÅÅÅÅ-MM-DD)", apply: "Knap til at søge (mailto: eller link)", empty: "Tekst, når der ingen stillinger er", duration: "Varighed (fx 45 min.)", call: "Vis \"Eller ring\" med telefonnummeret",
  proof: "Beviser under knapperne", video: "Film (.mp4)", videoHd: "Film i fuld kvalitet (.mp4)", answerTime: "Svartid",
};
const LONG = new Set(["empty", "body", "text", "lead", "intro", "a", "excerpt", "privacy", "note", "quote", "extra", "retention"]);
const HIDDEN = new Set(["type", "id", "template"]);
const HINTS: Record<string, string> = {
  title: "*ord* i stjerner bliver fremhævet. Sig noget, kun denne kunde kan sige.",
  label: "Sig, hvad der sker: \"Book en fremvisning\", ikke \"Læs mere\".",
  src: "Kundens egne billeder (/site/...) eller https. Ingen stockfotos.",
  alt: "Hvad viser billedet? Læses op for blinde og bruges af Google.",
  value: "Kun sande tal, der kan dokumenteres.",
  body: "Afsnit, - lister, **fed**, *kursiv* og [links](https://...).",
  quote: "Kun rigtige udtalelser, med tilladelse fra den, der har sagt det.",
  url: "Video: YouTube, Vimeo eller /site/...mp4. Rundvisning: tour.nextview360.dk/... eller my.matterport.com.",
};

const emptyLike = (v: unknown): unknown =>
  typeof v === "string" ? "" : typeof v === "boolean" ? false : typeof v === "number" ? 0 : Array.isArray(v) ? [] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, emptyLike(x)])) : v;
const nameOf = (key: string) => LABELS[key] ?? key;

/** The form for one block; `onChange` gets the whole new block. */
export function BlockForm({ block, onChange }: { block: SiteBlock; onChange: (b: SiteBlock) => void }) {
  const [json, setJson] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState("");
  const template = TEMPLATES[block.type]?.make() as Record<string, unknown> | undefined;
  const missing = template ? Object.keys(template).filter((k) => !(k in block) && !HIDDEN.has(k)) : [];
  const set = (key: string, v: unknown) => onChange({ ...block, [key]: v });

  if (json !== null)
    return (
      <div className="space-y-2">
        <textarea className={`${input} h-72 font-mono text-[12px]`} spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} />
        {jsonError && <p className="text-[12px] text-[#ff3b30]">{jsonError}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            className={smallBtn}
            onClick={() => {
              try {
                const parsed = JSON.parse(json) as SiteBlock;
                if (!parsed || typeof parsed !== "object" || typeof parsed.type !== "string") throw new Error("En blok skal have en type.");
                onChange(parsed);
                setJson(null);
                setJsonError("");
              } catch (err) {
                setJsonError(err instanceof Error ? err.message : "Ikke gyldig JSON.");
              }
            }}
          >
            Brug JSON
          </button>
          <button type="button" className={smallBtn} onClick={() => setJson(null)}>
            Tilbage til formularen
          </button>
        </div>
      </div>
    );

  return (
    <div className="space-y-3">
      {Object.entries(block)
        .filter(([k]) => !HIDDEN.has(k))
        .sort(([a], [b]) => rank(a) - rank(b))
        .map(([k, v]) => (
          <Value key={k} name={k} value={v} type={block.type} template={template?.[k]} onChange={(x) => set(k, x)} onRemove={template && !["title", "variant", "tone", "items", "people", "plans", "body", "actions"].includes(k) ? () => onChange(Object.fromEntries(Object.entries(block).filter(([kk]) => kk !== k)) as SiteBlock) : undefined} />
        ))}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {missing.map((k) => (
          <button key={k} type="button" className={smallBtn} onClick={() => set(k, template![k])}>
            + {nameOf(k)}
          </button>
        ))}
        <button type="button" className="ml-auto text-[12px] text-[#0071e3] hover:underline" onClick={() => setJson(JSON.stringify(block, null, 2))}>
          JSON
        </button>
      </div>
    </div>
  );
}

function Value({ name, value, type, template, onChange, onRemove }: { name: string; value: unknown; type: string; template?: unknown; onChange: (v: unknown) => void; onRemove?: () => void }) {
  const title = (
    <span className="flex items-center justify-between gap-2">
      <span className={label}>{nameOf(name)}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} className="text-[12px] text-[#8e8e93] hover:text-[#ff3b30]">
          Fjern
        </button>
      )}
    </span>
  );
  const hint = HINTS[name] && <p className="text-[12px] leading-snug text-[#8e8e93]">{HINTS[name]}</p>;

  if (name === "variant" && VARIANTS[type])
    return (
      <div className="space-y-1.5">
        {title}
        <select className={input} value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {VARIANTS[type].map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
    );
  if (name === "employment")
    return (
      <div className="space-y-1.5">
        {title}
        <select className={input} value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {EMPLOYMENT.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
    );
  if (name === "tone")
    return (
      <div className="space-y-1.5">
        {title}
        <select className={input} value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {TONES.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
    );
  if (name === "icon")
    return (
      <div className="space-y-1.5">
        {title}
        <select className={input} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          <option value="">Intet ikon</option>
          {ENGINE_ICONS.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <p className="text-[12px] leading-snug text-[#8e8e93]">Ikoner i kort er det mest typiske AI-mønster. Brug hellere et billede.</p>
      </div>
    );
  if (name === "fields" && Array.isArray(value))
    return (
      <div className="space-y-1.5">
        {title}
        <div className="flex flex-wrap gap-3">
          {CONTACT_FIELDS.map(([v, t]) => (
            <label key={v} className="flex items-center gap-1.5 text-[14px]">
              <input type="checkbox" checked={value.includes(v)} onChange={(e) => onChange(e.target.checked ? [...value, v] : value.filter((x) => x !== v))} />
              {t}
            </label>
          ))}
        </div>
      </div>
    );
  if (name === "rating")
    return (
      <div className="space-y-1.5">
        {title}
        <select className={input} value={String(value ?? "")} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : "")}>
          <option value="">Ingen stjerner</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {"★".repeat(n)}
            </option>
          ))}
        </select>
        <p className="text-[12px] leading-snug text-[#8e8e93]">Kun det antal, personen selv gav (fx på Google).</p>
      </div>
    );
  if (typeof value === "boolean")
    return (
      <label className="flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        {nameOf(name)}
      </label>
    );
  if (typeof value === "number")
    return (
      <div className="space-y-1.5">
        {title}
        <input type="number" className={input} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
    );
  if (name === "file" && typeof value === "string") return <FileField title={title} value={value} onChange={onChange} />;
  if (typeof value === "string")
    return (
      <div className="space-y-1.5">
        {title}
        {LONG.has(name) ? <Area value={value} onChange={onChange} rows={name === "body" || name === "a" ? 5 : 2} /> : <input className={input} value={value} onChange={(e) => onChange(e.target.value)} />}
        {hint}
      </div>
    );
  if (Array.isArray(value)) {
    const shape = (Array.isArray(template) && template.length ? template[0] : value[0]) ?? ITEM_SHAPES[`${type}.${name}`] ?? ITEM_SHAPES[name];
    if (value.every((x) => typeof x === "string") && (typeof shape === "string" || shape === undefined))
      return (
        <div className="space-y-1.5">
          {title}
          <Lines value={value as string[]} onChange={onChange} />
        </div>
      );
    const blank = shape !== undefined ? emptyLike(shape) : {};
    const move = (i: number, d: number) => {
      const next = [...value];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      onChange(next);
    };
    return (
      <div className="space-y-1.5">
        {title}
        <div className="space-y-1.5">
          {value.map((item, i) => (
            <Fold
              key={i}
              title={<span className="text-[#1d1d1f]">{summary(item) || `${nameOf(name)} ${i + 1}`}</span>}
              aside={
                <span className="flex flex-none">
                  <IconBtn d={ICONS.up} title="Flyt op" disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconBtn d={ICONS.down} title="Flyt ned" disabled={i === value.length - 1} onClick={() => move(i, 1)} />
                  <IconBtn d={ICONS.trash} title="Slet" danger onClick={() => onChange(value.filter((_, j) => j !== i))} />
                </span>
              }
            >
              {isImage(item) ? (
                <ImageField title={nameOf(name)} value={item} onChange={(x) => onChange(value.map((it, j) => (j === i ? x : it)))} />
              ) : item && typeof item === "object" && !Array.isArray(item) ? (
                Object.entries(item as Record<string, unknown>).sort(([a], [b]) => rank(a) - rank(b)).map(([k, v]) => (
                  <Value key={k} name={k} value={v} type={type} template={shape && typeof shape === "object" ? (shape as Record<string, unknown>)[k] : undefined} onChange={(x) => onChange(value.map((it, j) => (j === i ? { ...(it as object), [k]: x } : it)))} />
                ))
              ) : (
                <input className={input} value={String(item ?? "")} onChange={(e) => onChange(value.map((it, j) => (j === i ? e.target.value : it)))} />
              )}
              {shape && typeof shape === "object" && item && typeof item === "object" && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(shape as object)
                    .filter((k) => !(k in (item as object)))
                    .map((k) => (
                      <button key={k} type="button" className={smallBtn} onClick={() => onChange(value.map((it, j) => (j === i ? { ...(it as object), [k]: emptyLike((shape as Record<string, unknown>)[k]) } : it)))}>
                        + {nameOf(k)}
                      </button>
                    ))}
                </div>
              )}
            </Fold>
          ))}
        </div>
        <button type="button" className={smallBtn} onClick={() => onChange([...value, blank])}>
          + Tilføj
        </button>
      </div>
    );
  }
  if (isImage(value)) return <ImageField title={nameOf(name)} value={value} onChange={onChange} onRemove={onRemove} />;
  if (value && typeof value === "object")
    return (
      <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3 ring-1 ring-black/[.04]">
        {title}
        {Object.entries(value as Record<string, unknown>).map(([k, v]) => (
          <Value key={k} name={k} value={v} type={type} onChange={(x) => onChange({ ...(value as object), [k]: x })} />
        ))}
      </div>
    );
  return null;
}

const isImage = (v: unknown): v is SiteImage => Boolean(v && typeof v === "object" && !Array.isArray(v) && typeof (v as Record<string, unknown>).src === "string");

/** A line that says what an item is: its title, name, question or label. */
function summary(item: unknown): string {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return "";
  const o = item as Record<string, unknown>;
  for (const k of ["title", "name", "q", "label", "alt", "date", "quote"]) if (typeof o[k] === "string" && o[k]) return o[k] as string;
  return "";
}
