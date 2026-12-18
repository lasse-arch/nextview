"use client";

import { shopifyProducts } from "@/lib/actions/site-shop";
import { useContext, useState } from "react";
import type { SiteBlock, SiteImage } from "@/lib/sites/content";
import { TEMPLATES } from "@/lib/sites/block-templates";
import { LogoBandEditor } from "./logo-band";
import { FileField, HeroFilmField, ImageField, TourLinkContext, tourLinkOf, VideoField } from "./media";
import { Area, Fold, IconBtn, ICONS, input, label, Lines, smallBtn } from "./ui";
import { markKey } from "./text-leaves";
import { BrokenMark, brokenPath, ButtonPicker, isButton, LinkField, SiteLinksContext } from "./link-field";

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
export { TEMPLATES };

/** The shape of a new item in a list, where the block's own template has none. */
const ITEM_SHAPES: Record<string, unknown> = {
  "hero.tiles": { title: "", image: image(), href: "" },
  "cta.people": image(),
  "team.people": { name: "", role: "", phone: "", email: "", photo: image(), areas: [], linkedin: "" },
  "textImage.steps": { title: "", text: "" },
  "gallery.images": image(),
  "reviews.items": { quote: "", name: "", role: "", source: "", rating: "", photo: image() },
  "hours.rows": { label: "", time: "" },
  "logos.items": { image: image(), href: "" },
  "tours.items": { name: "", url: "", image: image() },
  "hero.ticks": "",
  "hero.proof": { value: "", text: "" },
  "hero.matches": { words: [], title: "", lead: "" },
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
  hero: [["split", "Delt"], ["image", "Stort billede"], ["tiles", "Fliser"], ["band", "Bånd"], ["minimal", "Kun tekst"], ["showcase", "Nextview360: forsiden"], ["page", "Nextview360: underside"], ["pageCenter", "Nextview360: centreret"], ["work", "Nextview360: cases"], ["branches", "Nextview360: brancher med søgning"], ["case", "Nextview360: case med film"], ["callers", "Nextview360: ringet op"], ["lead", "Landingsside: bliv ringet op"]],
  facts: [["row", "Række"], ["cards", "Kort"]],
  services: [["list", "Liste"], ["numbered", "Nummereret"], ["grid", "Kort (gitter)"]],
  textImage: [["imageLeft", "Billede til venstre"], ["imageRight", "Billede til højre"]],
  team: [["cards", "Kort"], ["compact", "Kompakt"], ["contact", "Kort med knapper (ring, mail, LinkedIn)"]],
  news: [["list", "Liste"], ["cards", "Kort"]],
  contact: [["form", "Formular"], ["info", "Kun oplysninger"], ["page", "Nextview360: kontaktsiden"], ["callback", "Bliv ringet op (navn og telefon)"]],
  cta: [["dark", "Mørk"], ["band", "Bånd"]],
  gallery: [["grid", "Gitter"], ["swipe", "Swipe (række)"]],
  reviews: [["cards", "Kort"], ["quote", "Ét stort citat"]],
};
const TONES: [string, string][] = [["plain", "Sidens egen"], ["soft", "Blød"], ["dark", "Mørk"]];
const ENGINE_ICONS = ["camera", "screen", "chart", "map", "star", "heart", "building", "school", "tent", "sun", "phone", "mail", "check", "clock", "people", "globe", "key", "leaf", "shield", "cart", "burst", "plus"];
const EMPLOYMENT: [string, string][] = [["fuldtid", "Fuldtid"], ["deltid", "Deltid"], ["elev", "Elev eller lærling"], ["praktik", "Praktik"], ["fritid", "Fritidsjob"], ["vikar", "Vikariat"]];
const CONTACT_FIELDS: [string, string][] = [["phone", "Telefon"], ["company", "Firma"], ["message", "Besked"]];

const LABELS: Record<string, string> = {
  variant: "Udgave", tone: "Baggrund", eyebrow: "Lille linje over overskriften", title: "Overskrift", lead: "Underrubrik", intro: "Indledning", body: "Tekst", text: "Tekst",
  actions: "Knapper", action: "Knap", image: "Billede", photo: "Foto", tiles: "Fliser", items: "Punkter", people: "Personer", plans: "Pakker", steps: "Trin",
  label: "Tekst på knappen", href: "Link", src: "Billedets adresse", alt: "Beskrivelse af billedet", caption: "Billedtekst", value: "Tal", name: "Navn", role: "Rolle",
  phone: "Telefon", email: "E-mail", linkedin: "LinkedIn (https://www.linkedin.com/in/...)", areas: "Områder", more: "Link til mere", date: "Dato (åååå-mm-dd)", excerpt: "Uddrag", q: "Spørgsmål", a: "Svar",
  fields: "Felter i formularen", interests: "\"Hvad er du interesseret i?\" (ét valg pr. linje)", note: "Note", thanks: "Tak-besked", submitLabel: "Tekst på send-knappen",
  privacy: "Tekst om persondata", topic: "Emne (kort, små bogstaver)", badge: "Mærkat", price: "Pris", unit: "Enhed", features: "Indhold (én pr. linje)", featured: "Fremhævet",
  footnote: "Fodnote", linkLabel: "Tekst på linket", icon: "Ikon", anchor: "Anker (#)", id: "Id",
  images: "Billeder", quote: "Udtalelse (kundens egne ord)", rating: "Stjerner (1-5)", source: "Kilde (fx Google)", rows: "Rækker", time: "Tid", contact: "Vis adresse og telefon ved siden af",
  address: "Adresse (tom = virksomhedens egen)", url: "Link", poster: "Stillbillede",
  list: "Linjer (én pr. linje)", kicker: "Lille linje", heading: "Overskrift i panelet", meta: "Fakta", visual: "Tegning (fast)", tags: "Mærker", logoFree: "Logo direkte på billedet (hvidt, uden hvid plade)",
  lines: "Linjer at vælge imellem (efterskole, én pr. linje)", years: "Skoleår at vælge imellem (fx 2027/28)", askRole: "Spørg hvem der skriver (forælder, den unge, UU-vejleder, kommune)", times: "Tidspunkter at krydse af (fx Formiddag)", questions: "Spørgsmål", answers: "Svar", to: "Giver point til (resultaternes navne, ét pr. linje)", results: "Resultater", resultLabel: "Overskrift over resultatet", file: "Filen (PDF)", retention: "Hvor længe I gemmer henvendelser (fx Vi sletter henvendelser to år efter sidste kontakt)", extra: "Egne afsnit (fx om ansøgninger eller kunder)", updated: "Senest ændret (ÅÅÅÅ-MM-DD)", person: "Kontaktperson for fagfolk", pricePerWeek: "Skolens pris pr. uge før støtte (kr., 0 = vis ikke)", weeks: "Antal uger i skoleåret (0 = vis ikke helårsprisen)", alsoLabel: "Overskrift over de næste forslag", again: "Tekst på \"prøv igen\"", missing: "Besked hvis et spørgsmål mangler svar", days: "Hvor mange dage de kan foreslå (1-3)",
  employment: "Ansættelse", place: "Arbejdssted", start: "Start (fx 1. marts eller Snarest)", posted: "Slået op (ÅÅÅÅ-MM-DD, til Google Jobs)", deadline: "Ansøgningsfrist (ÅÅÅÅ-MM-DD)", apply: "Knap til at søge (mailto: eller link)", empty: "Tekst, når der ingen stillinger er", duration: "Varighed (fx 45 min.)", call: "Vis \"Eller ring\" med telefonnummeret",
  matches: "Overskrift pr. søgeord (annoncer)", words: "Når søgeordet indeholder (ét pr. linje)",
  callback: "Bliv ringet op (navn og telefon)", button: "Tekst på knappen", caller: "Eller ring selv til (en rigtig person)", chosenBy: "Valgt af (rigtige kunder)", names: "Kundernes navne (ét pr. linje)",
  proof: "Beviser under knapperne", video: "Film", videoHd: "Film i fuld kvalitet (.mp4)", answerTime: "Svartid",
};
const LONG = new Set(["empty", "body", "text", "lead", "intro", "a", "excerpt", "privacy", "note", "quote", "extra", "retention"]);
const HIDDEN = new Set(["type", "id", "template", "look"]);
const HINTS: Record<string, string> = {
  title: "*ord* i stjerner bliver fremhævet. Sig noget, kun denne kunde kan sige.",
  label: "Sig, hvad der sker: \"Book en fremvisning\", ikke \"Læs mere\".",
  src: "Kundens egne billeder (/site/...) eller https. Ingen stockfotos.",
  alt: "Hvad viser billedet? Læses op for blinde og bruges af Google.",
  value: "Kun sande tal, der kan dokumenteres.",
  matches: "Kommer man fra en Google-annonce, hvis søgeord indeholder et af ordene, vises denne overskrift i stedet. Google og alle andre ser den almindelige.",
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
  // A film's full version (videoHd) is made by the film field itself, so it is never a field of its own.
  const film = "video" in block || (template && "video" in template);
  const missing = template ? Object.keys(template).filter((k) => !(k in block) && !HIDDEN.has(k) && !(film && (k === "videoHd" || k === "videoStart"))) : [];
  // Om os' top takes a photo of our place, but section blocks have no template, so offer it here.
  const extra: Record<string, unknown> = block.type === "section" && block.template === "omHero" && !("image" in block) ? { image: image() } : {};
  const missingAll = [...missing, ...Object.keys(extra)];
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

  // The logo band (nextview360.dk's own customers section, variant "logos") has its own editor for its logos.
  const logoBand = block.type === "section" && block.template === "customers" && typeof block.variant === "string" && block.variant.split(/\s+/).includes("logos");
  return (
    <div className="space-y-3">
      {block.type === "shop" && <ShopFetch block={block} onChange={onChange} />}
      {logoBand && <LogoBandEditor block={block} onChange={onChange} />}
      {Object.entries(block)
        .filter(([k]) => !HIDDEN.has(k) && !(logoBand && (k === "items" || k === "images" || k === "list")) && !(film && (k === "videoHd" || k === "videoStart")))
        .sort(([a], [b]) => rank(a) - rank(b))
        .map(([k, v]) =>
          k === "video" && typeof v === "string" ? (
            <div key={k} className="space-y-1.5">
              <HeroFilmField title={<span className={label}>{nameOf(k)}</span>} block={block as { video?: string; videoHd?: string; image?: SiteImage; videoStart?: number }} onChange={(p) => { const next = { ...block, ...p } as Record<string, unknown>; if (!p.videoHd) delete next.videoHd; if (!p.image) delete next.image; onChange(next as SiteBlock); }} />
              <button type="button" className="text-[12px] text-[#8e8e93] hover:underline" onClick={() => onChange(Object.fromEntries(Object.entries(block).filter(([kk]) => kk !== "video" && kk !== "videoHd" && kk !== "videoStart")) as SiteBlock)}>
                Fjern filmen
              </button>
            </div>
          ) : (
          <Value key={k} name={k} value={v} type={block.type} template={template?.[k]} onChange={(x) => set(k, x)} onRemove={template && !["title", "variant", "tone", "items", "people", "plans", "body", "actions"].includes(k) ? () => onChange(Object.fromEntries(Object.entries(block).filter(([kk]) => kk !== k)) as SiteBlock) : undefined} />
        ))}
      <LookField block={block} onChange={onChange} />
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {missingAll.map((k) => (
          <button key={k} type="button" className={smallBtn} onClick={() => set(k, k in extra ? extra[k] : template![k])}>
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

/**
 * "Udseende": the block's look as fixed choices (schema blockBase.look) - room above and under, phones or computers
 * only, the heading's size and, on a hero with a film, where the play button sits. A choice back on the design's own
 * removes it, so the block carries only what the team chose.
 */
const LOOK: { key: "space" | "show" | "heading" | "button"; title: string; options: [string, string][]; when?: (b: SiteBlock) => boolean }[] = [
  { key: "space", title: "Luft over og under", options: [["normal", "Designets egen"], ["tight", "Mindre"], ["wide", "Mere"]] },
  { key: "show", title: "Vis på", options: [["all", "Mobil og computer"], ["mobile", "Kun mobil"], ["desktop", "Kun computer"]] },
  { key: "heading", title: "Overskriftens størrelse", options: [["m", "Designets egen"], ["s", "Mindre"], ["l", "Større"]] },
  { key: "button", title: "Afspilknappen på filmen", options: [["low", "Nederst (designets egen)"], ["middle", "Midt på"], ["high", "Øverst"]], when: (b) => b.type === "hero" && typeof (b as { video?: unknown }).video === "string" },
];
function LookField({ block, onChange }: { block: SiteBlock; onChange: (b: SiteBlock) => void }) {
  const look = ((block as { look?: Record<string, string> }).look ?? {}) as Record<string, string>;
  const set = (key: string, v: string, base: string) => {
    const next = { ...look };
    if (v === base) delete next[key];
    else next[key] = v;
    const b = { ...block } as Record<string, unknown>;
    if (Object.keys(next).length) b.look = next;
    else delete b.look;
    onChange(b as SiteBlock);
  };
  return (
    <Fold title={<span className={label}>Udseende</span>}>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {LOOK.filter((l) => !l.when || l.when(block)).map((l) => (
          <div key={l.key} className="space-y-1.5">
            <span className={label}>{l.title}</span>
            <select className={input} value={look[l.key] ?? l.options[0][0]} onChange={(e) => set(l.key, e.target.value, l.options[0][0])}>
              {l.options.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <p className="text-[12px] leading-snug text-[#8e8e93]">Gælder kun denne blok. Du ser det med det samme i forhåndsvisningen, og nextviewAI kan også sætte det.</p>
    </Fold>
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
  // Hooks before any early return: the site's pages and buttons, for the link fields.
  const links = useContext(SiteLinksContext);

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
  // Kundens egen kode's data (the "kode" block): each field as its own line, with the type it has.
  if (name === "data" && value && typeof value === "object" && !Array.isArray(value))
    return (
      <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-2.5">
        {title}
        {Object.keys(value).length === 0 && <p className="text-[12px] text-[#8e8e93]">Ingen felter. Kode-agenten lægger dem ind, når den bygger komponenten.</p>}
        {Object.entries(value as Record<string, unknown>).map(([k, v]) => (
          <Value key={k} name={k} value={v} type={type} onChange={(x) => onChange({ ...(value as object), [k]: x })} />
        ))}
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
  if ((name === "href" || name === "apply") && typeof value === "string") return <LinkField title={title} value={value} onChange={onChange} />;
  if (name === "file" && typeof value === "string") return <FileField title={title} value={value} onChange={onChange} />;
  if (typeof value === "string" && (name === "video" || name === "videoHd" || (type === "video" && name === "url"))) return <VideoField title={title} value={value} onChange={onChange} placeholder={name === "url" ? "Eller et link til YouTube, Vimeo eller en .mp4-fil" : undefined} size={name === "video" ? "web" : "hd"} />;
  if (typeof value === "string")
    return (
      <div className="space-y-1.5">
        {title}
        {LONG.has(name) ? <Area value={value} onChange={onChange} rows={name === "body" || name === "a" ? 5 : 2} /> : <input className={input} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { const v = markKey(e); if (v != null) onChange(v); }} />}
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
              open={isButton(item) && Boolean(brokenPath(item.href, links))}
              title={
                <span className="text-[#1d1d1f]">
                  {summary(item) || `${nameOf(name)} ${i + 1}`}
                  <BrokenMark item={item} />
                </span>
              }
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
                <TourLinkContext.Provider value={tourLinkOf(item)}>
                  {Object.entries(item as Record<string, unknown>).sort(([a], [b]) => rank(a) - rank(b)).map(([k, v]) => (
                    <Value key={k} name={k} value={v} type={type} template={shape && typeof shape === "object" ? (shape as Record<string, unknown>)[k] : undefined} onChange={(x) => onChange(value.map((it, j) => (j === i ? { ...(it as object), [k]: x } : it)))} />
                  ))}
                  {isButton(item) && <ButtonPicker label={item.label} href={item.href} onPick={(b) => onChange(value.map((it, j) => (j === i ? { ...(it as object), label: b.label, href: b.href } : it)))} />}
                </TourLinkContext.Provider>
              ) : (
                <input className={input} value={String(item ?? "")} onChange={(e) => onChange(value.map((it, j) => (j === i ? e.target.value : it)))} onKeyDown={(e) => { const v = markKey(e); if (v != null) onChange(value.map((it, j) => (j === i ? v : it))); }} />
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
        {isButton(value) && <ButtonPicker label={value.label} href={value.href} onPick={(b) => onChange({ ...(value as object), label: b.label, href: b.href })} />}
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

/** Webshop: fetch the products from the customer's Shopify shop (lib/actions/site-shop.ts) into the block. */
function ShopFetch({ block, onChange }: { block: SiteBlock; onChange: (b: SiteBlock) => void }) {
  const [store, setStore] = useState(typeof block.store === "string" ? block.store : "");
  const [n, setN] = useState(8);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setMsg("");
    const r = await shopifyProducts(store, n).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
    setBusy(false);
    if (!r.ok) return setMsg(r.error);
    if (Array.isArray(block.items) && block.items.some((x) => (x as { name?: string }).name) && !window.confirm(`Blokkens ${block.items.length} varer bliver erstattet af ${r.items.length} fra butikken. Fortsæt?`)) return;
    const more = block.more && typeof block.more === "object" ? (block.more as { label?: string }) : null;
    onChange({ ...block, store: r.store, items: r.items, more: { label: more?.label || "Se hele butikken", href: `https://${r.store}` } });
    setMsg(`${r.items.length} varer hentet. Tjek priser og billeder, før siden udgives.`);
  };
  return (
    <div className="space-y-1.5 rounded-xl bg-[#f9f9fb] p-2.5">
      <div className="flex flex-wrap gap-2">
        <input className={`${input} min-w-[180px] flex-1`} placeholder="Butikkens domæne, fx butik.dk" value={store} onChange={(e) => setStore(e.target.value)} aria-label="Butikkens domæne" />
        <select className={`${input} w-auto`} value={n} onChange={(e) => setN(Number(e.target.value))} aria-label="Antal varer">
          {[4, 8, 12, 24].map((x) => (
            <option key={x} value={x}>
              {x} varer
            </option>
          ))}
        </select>
        <button type="button" className={smallBtn} disabled={busy || store.trim().length < 4} onClick={run}>
          {busy ? "Henter…" : "Hent varer fra Shopify"}
        </button>
      </div>
      <p className="text-[12px] text-[#8e8e93]">{msg || "Henter de nyeste varer fra butikkens offentlige vareliste. Køb sker i butikken, så siden får hverken script eller cookies fra Shopify."}</p>
    </div>
  );
}
