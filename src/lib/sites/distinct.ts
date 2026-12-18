import { mixIsCopy } from "./inspiration";
import { altGaps } from "./alt-gaps";
import { imagesOf, linksOf, textsOf, type SiteBlock, type SiteContent, type SitePage } from "./content";
import { distance, hsl, isUnchangedPreset } from "./design-presets";
import { MANUAL_CHECKS, strategyGaps, type Strategy } from "./strategy";

/*
 * The særpræg check: rules that keep a site from looking like every other
 * AI-made site. Each rule is something a reader notices (a stock phrase, a
 * stock photo, the template layout, the default font and the AI violet) or
 * something the strategy promised that isn't there. Red stops publishing -
 * the publish route runs the same check on the server - yellow is a warning
 * the team decides on. The rules are also the team's playbook: the
 * Website-builder's Drejebog page lists them from RULES, and
 * site-engine/DESIGN-PLAYBOOK.md explains the thinking behind them.
 * Pure code, so the editor runs it on every change.
 */

export type Level = "red" | "yellow";
export type Stage = "strategi" | "struktur" | "design" | "indhold";
export type Rule = { id: string; level: Level; area: "Sprog" | "Billeder" | "Design" | "Opbygning" | "Virksomhed" | "Strategi"; title: string; why: string; stage: Stage };
export type Finding = { rule: Rule; detail: string; page?: string; block?: number };

/** A finding's lasting name, for "Det er fint": the rule, the page and what was found ("velkommen til" på /cases/...). */
export const findingKey = (f: Finding) => `${f.rule.id}|${f.page ?? ""}|${f.detail}`.slice(0, 400);
/** The rule, page and detail back out of a key (for the list of warnings the team kept). */
export function fromFindingKey(key: string): { rule: Rule | undefined; page: string; detail: string } {
  const [id, page = "", ...rest] = key.split("|");
  return { rule: (RULES as readonly Rule[]).find((r) => r.id === id), page, detail: rest.join("|") };
}

export const RULES = [
  { id: "floskler", level: "red", area: "Sprog", stage: "indhold", title: "Ingen AI-floskler", why: "Ord som \"skræddersyede løsninger\", \"vi brænder for\" og \"næste niveau\" står på tusindvis af sider og siger intet. Skriv i stedet, hvad kunden konkret gør." },
  { id: "pladsholder", level: "red", area: "Sprog", stage: "indhold", title: "Ingen pladsholdertekst", why: "Lorem ipsum, \"indsæt tekst\", TODO og tomme overskrifter må aldrig gå live." },
  { id: "om", level: "red", area: "Virksomhed", stage: "indhold", title: "En rigtig om-tekst", why: "Om-teksten bruges af Google, AI-svar og sidefoden. Den skal sige, hvad de gør, for hvem og hvor - ikke bare navnet." },
  { id: "stock", level: "red", area: "Billeder", stage: "indhold", title: "Ingen stockfotos", why: "Billeder fra Unsplash, Pexels, Shutterstock osv. ses på konkurrenternes sider også. Brug kundens egne - Nextview kan filme og fotografere." },
  { id: "ai-billede", level: "red", area: "Billeder", stage: "indhold", title: "Ingen AI-genererede billeder", why: "Genererede billeder af steder og mennesker, der ikke findes, er utroværdige og afslører siden med det samme." },
  { id: "mix-kopi", level: "red", area: "Design", stage: "design", title: "Et mix, ikke en kopi", why: "Opbygning og design fra den samme side er en kopi af den. Lån opbygningen fra én side og designet fra en anden, og brug kundens egen farve." },
  { id: "start-design", level: "red", area: "Design", stage: "design", title: "Designet skal være lavet", why: "Startdesignet er neutralt gråt med Inter - det er ikke et design, kun et udgangspunkt." },
  { id: "undgaa", level: "red", area: "Strategi", stage: "indhold", title: "Ikke de ord, kunden har fravalgt", why: "Står ordet på kundens liste over ting, de ikke vil have, er det et løfte, vi har givet." },
  { id: "tankestreg", level: "yellow", area: "Sprog", stage: "indhold", title: "Ingen lange tankestreger (—)", why: "Den lange tankestreg er et af de mest kendte tegn på AI-tekst. På dansk bruges kort tankestreg med mellemrum - og helst sjældent." },
  { id: "svage-ord", level: "yellow", area: "Sprog", stage: "indhold", title: "Undgå tomme vendinger", why: "\"Velkommen til\", \"høj kvalitet\" og \"vi tilbyder\" fylder uden at sige noget. Byt dem for noget, kun denne kunde kan sige." },
  { id: "knapper", level: "yellow", area: "Sprog", stage: "indhold", title: "Knapper siger, hvad der sker", why: "\"Læs mere\" og \"Kom i gang\" er standard. \"Book en fremvisning\" eller \"Ring til Lise\" virker bedre og lyder som kunden." },
  { id: "emoji", level: "yellow", area: "Sprog", stage: "indhold", title: "Ingen emojis i overskrifter og knapper", why: "Emojis som pynt i overskrifter er et typisk AI-træk og gør siden billig." },
  { id: "tre-ord", level: "yellow", area: "Sprog", stage: "indhold", title: "Ikke \"Hurtigt, nemt og sikkert\"", why: "Overskrifter med tre tillægsord i rytme er AI's yndlingsform. Skriv én konkret påstand." },
  { id: "velkommen", level: "yellow", area: "Sprog", stage: "indhold", title: "Forsiden åbner ikke med navnet eller \"Velkommen\"", why: "Den første overskrift er sidens vigtigste sætning. Den skal sige, hvad den besøgende får - navnet står allerede i logoet." },
  { id: "konkret", level: "yellow", area: "Sprog", stage: "indhold", title: "Forsiden har noget, kun de har", why: "Byttetesten: uden tal, steder, navne eller fakta kunne forsiden tilhøre hvem som helst i branchen." },
  { id: "alt", level: "yellow", area: "Billeder", stage: "indhold", title: "Billeder har en beskrivelse", why: "Alt-teksten læses op for blinde og bruges af Google. Beskriv, hvad billedet viser." },
  { id: "egne-billeder", level: "yellow", area: "Billeder", stage: "indhold", title: "Kundens egne billeder", why: "En side helt uden egne billeder ligner en skabelon. Ét rigtigt billede af stedet eller folkene slår ti flotte stockfotos." },
  { id: "inter", level: "yellow", area: "Design", stage: "design", title: "Ikke Inter overalt", why: "Inter til både overskrifter og brødtekst er standard i næsten alle AI-byggede sider. Giv overskrifterne en skrift med karakter." },
  { id: "ai-farve", level: "yellow", area: "Design", stage: "design", title: "Ikke standard-AI-lilla/blå", why: "Indigo, violet og \"knap-blå\" er AI-værktøjernes standardfarver. Brug kundens egen farve." },
  { id: "kundens-farve", level: "yellow", area: "Design", stage: "design", title: "Accentfarven er kundens", why: "Har kunden en farve (i strategien), skal den bære designet." },
  { id: "skabelon", level: "yellow", area: "Design", stage: "design", title: "Udgangspunktet er gjort til kundens", why: "Et udgangspunkt, der står uændret, er en skabelon - ret mindst farverne til kunden." },
  { id: "retninger", level: "yellow", area: "Design", stage: "design", title: "Mindst to designretninger", why: "Når der er noget at vælge imellem, bliver valget bevidst - og kunden kan se, hvorfor det blev det." },
  { id: "gentagelse", level: "yellow", area: "Opbygning", stage: "indhold", title: "Ikke den samme blok to gange i træk", why: "Ens sektioner efter hinanden gør siden monoton og ligner autogenereret indhold." },
  { id: "ikon-gitter", level: "yellow", area: "Opbygning", stage: "indhold", title: "Højst ét ikon-gitter pr. side", why: "Tre kort med et ikon, en overskrift og to linjer er det mest brugte AI-mønster. Brug billeder, tal eller en liste." },
  { id: "ai-skabelon", level: "yellow", area: "Opbygning", stage: "indhold", title: "Forsiden følger ikke AI-skabelonen", why: "Hero, ikon-kort, tal og en mørk knap-sektion - uden ét rigtigt billede - er den side, alle AI-værktøjer laver." },
  { id: "kun-tekst", level: "yellow", area: "Opbygning", stage: "indhold", title: "Forsiden åbner med mere end tekst", why: "En centreret overskrift på hvid baggrund er standard. Vis stedet, folkene eller arbejdet." },
  { id: "runde-tal", level: "yellow", area: "Opbygning", stage: "indhold", title: "Tal er sande og konkrete", why: "\"100%\" og \"24/7\" er løfter, ingen tror på. Brug rigtige tal, der kan dokumenteres." },
  { id: "tynd", level: "yellow", area: "Opbygning", stage: "struktur", title: "Ingen tynde sider", why: "En side med én blok har ikke nok at give - slå den sammen med en anden, eller fyld den ud." },
  { id: "rytme", level: "yellow", area: "Opbygning", stage: "indhold", title: "Sektionerne har rytme", why: "Skift mellem lys, blød og mørk baggrund, så siden ikke er én lang ensfarvet strøm." },
  { id: "fakta", level: "yellow", area: "Virksomhed", stage: "indhold", title: "Fakta AI-svar kan citere", why: "Sande fakta (antal kunder, priser, adresse, årstal) gør, at Google og AI kan anbefale netop dem." },
  { id: "dataansvarlig", level: "red", area: "Virksomhed", stage: "indhold", title: "Privatlivspolitikken kan sige, hvem man skriver til", why: "Loven kræver, at politikken siger, hvem der har oplysningerne, og hvordan man kontakter dem. Det kommer fra virksomhedens e-mail og adresse - mangler de, mangler politikken noget." },
  { id: "kontakt", level: "yellow", area: "Virksomhed", stage: "indhold", title: "Telefon eller e-mail", why: "En besøgende, der er klar, skal kunne komme i kontakt uden at lede." },
  { id: "hovedknap", level: "yellow", area: "Virksomhed", stage: "struktur", title: "En hovedknap i toppen", why: "Knappen i toppen er sidens vigtigste handling - den skal passe til strategien." },
  { id: "strategi", level: "yellow", area: "Strategi", stage: "strategi", title: "Strategien er udfyldt", why: "Uden mål, målgruppe, hovedhandling og det, der gør dem særlige, er der intet at bygge en særegen side på." },
  { id: "handling", level: "yellow", area: "Strategi", stage: "struktur", title: "Det, den besøgende skal gøre, findes på siden", why: "Skal folk ringe, skrive eller tilmelde sig, skal det kunne lade sig gøre på siden. Resten vurderer et menneske under de menneskelige tjek." },
  { id: "saerpraeg", level: "yellow", area: "Strategi", stage: "indhold", title: "Det særlige står på forsiden", why: "Det, der gør kunden anderledes (fra strategien), skal stå, hvor alle ser det." },
  { id: "soegeord", level: "yellow", area: "Strategi", stage: "struktur", title: "Søgeordene står i titler og overskrifter", why: "Det, kunderne søger på, skal stå i sidetitler og overskrifter - ellers finder Google og AI dem ikke." },
  { id: "manuelt", level: "yellow", area: "Strategi", stage: "strategi", title: "De menneskelige tjek er gjort", why: "Byttetesten og de andre tjek kan kun et menneske lave - og de fanger det, maskinen ikke kan." },
] as const satisfies readonly Rule[];
type RuleId = (typeof RULES)[number]["id"];
const rule = (id: RuleId): Rule => RULES.find((r) => r.id === id)!;

/** Phrases that say nothing and are everywhere (Danish and the English ones that leak in). */
export const RED_PHRASES = [
  "skræddersyede løsninger", "skræddersyet løsning", "skræddersyede", "vi brænder for", "brænder for at", "næste niveau", "i en verden hvor", "i en verden, hvor",
  "i dagens digitale", "i nutidens", "sømløs", "holistisk", "one-stop", "banebrydende", "state-of-the-art", "i verdensklasse", "innovative løsninger",
  "lås op for", "løft din", "dyk ned i", "uforglemmelig oplevelse", "unik oplevelse", "din rejse mod", "i højsædet", "passion for", "passioneret",
  "dedikeret team", "dedikerede team", "kunden i centrum", "fremtidssikr", "game changer", "gamechanger", "elevate", "seamless", "cutting-edge", "unlock",
  "empower", "tailored solutions", "in today's", "look no further", "tag din virksomhed", "vi går den ekstra mil", "den ekstra mil",
];
export const WEAK_PHRASES = [
  "velkommen til", "kvalitet og service", "høj kvalitet", "vi tilbyder", "alt hvad du har brug for", "alt, hvad du har brug for", "ingen opgave er for stor",
  "mere end blot", "en verden af", "vi står klar", "står klar til at hjælpe", "vi glæder os til at høre fra dig", "kontakt os i dag", "tøv ikke med",
];
const GENERIC_BUTTONS = ["læs mere", "kom i gang", "klik her", "se mere", "få mere at vide", "lær mere", "start nu", "kontakt os", "kontakt", "send", "læs videre"];
const STOCK_HOSTS = ["unsplash.com", "pexels.com", "pixabay.com", "shutterstock.com", "istockphoto.com", "gettyimages.", "stock.adobe.com", "freepik.com", "depositphotos.com", "dreamstime.com", "123rf.com", "canva.com"];
const AI_IMAGE = /midjourney|dall-?e|stable-?diffusion|ai-generated|ai_generated|firefly|leonardo\.ai|ideogram/i;
const PLACEHOLDER = /lorem ipsum|\btodo\b|\bxxx\b|\[indsæt|\[navn|indsæt tekst|tekst her|overskrift her|placeholder/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const TRIAD = /^[^,.!?]{2,25}, [^,.!?]{2,25} og [^,.!?]{2,25}[.!]?$/i;

const low = (s: string) => s.toLowerCase();
const has = (text: string, phrase: string) => low(text).includes(phrase);
const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** True when a direction's accent is the violet/indigo/"button blue" AI tools reach for. */
export function isAiColour(hex: string) {
  const { h, s, l } = hsl(hex);
  return h >= 220 && h <= 290 && s >= 0.55 && l >= 0.35 && l <= 0.72;
}

/** What kind of action the strategy's words ask for, when the machine can tell: phoning, writing or signing up. */
function actionKind(words: string): "ring" | "formular" | "tilmeld" | "" {
  const w = words.toLowerCase();
  if (/\bring(e|er)?\b|\bopkald/.test(w)) return "ring";
  if (/\bskriv(e|er)?\b|formular|\bmail(e)?\b/.test(w)) return "formular";
  if (/tilmeld|melde sig/.test(w)) return "tilmeld";
  return "";
}

/** Every finding for a site and its strategy, red first. */
export function distinctCheck(site: SiteContent, strategy: Strategy): Finding[] {
  const out: Finding[] = [];
  const add = (id: RuleId, detail: string, at: { page?: string; block?: number } = {}) => out.push({ rule: rule(id), detail, ...at });
  const pages = Array.isArray(site.pages) ? site.pages : [];
  const front = pages.find((p) => p.slug === "");
  const allText = (p: SitePage) => p.blocks.flatMap((b) => textsOf(b));
  const where = (p: SitePage) => (p.slug ? `/${p.slug}` : "forsiden");

  // Language
  const seenPhrase = new Set<string>();
  let longDashes = 0;
  const textScan = (texts: string[], at: { page?: string; block?: number }, place: string) => {
    for (const t of texts) {
      const once = (id: RuleId, key: string, detail: string) => {
        if (seenPhrase.has(key)) return;
        seenPhrase.add(key);
        add(id, detail, at);
      };
      for (const ph of RED_PHRASES) if (has(t, ph)) once("floskler", `r${ph}${place}`, `"${ph}" på ${place}`);
      for (const ph of WEAK_PHRASES) if (has(t, ph)) once("svage-ord", `w${ph}${place}`, `"${ph}" på ${place}`);
      for (const ph of strategy.avoid) if (ph.trim().length > 1 && has(t, low(ph.trim()))) once("undgaa", `a${ph}${place}`, `"${ph.trim()}" på ${place}`);
      if (PLACEHOLDER.test(t)) add("pladsholder", `"${short(t, 50)}" på ${place}`, at);
      longDashes += (t.match(/—/g) ?? []).length;
    }
  };
  textScan(textsOf(site.business), { page: undefined }, "virksomhedens tekster");
  for (const p of pages) {
    p.blocks.forEach((b, i) => {
      const at = { page: p.slug, block: i };
      textScan(textsOf(b), at, where(p));
      if (typeof b.title === "string" && !b.title.trim() && b.type !== "text" && b.type !== "facts" && b.type !== "pricing") add("pladsholder", `En ${blockName(b.type)}-blok uden overskrift på ${where(p)}`, at);
      for (const key of ["items", "people", "plans"]) {
        const items = b[key];
        if (Array.isArray(items) && items.some((x) => x && typeof x === "object" && ((x as Record<string, unknown>).title === "" || (x as Record<string, unknown>).name === "" || (x as Record<string, unknown>).q === ""))) add("pladsholder", `Et tomt punkt i ${blockName(b.type)} på ${where(p)}`, at);
      }
      const headings = [b.title, b.eyebrow].filter((x): x is string => typeof x === "string");
      const labels = linksOf(b).map((l) => l.label);
      if ([...headings, ...labels].some((t) => EMOJI.test(t))) add("emoji", `${blockName(b.type)} på ${where(p)}`, at);
      if (typeof b.title === "string" && TRIAD.test(b.title.trim().replace(/\*/g, ""))) add("tre-ord", `"${short(b.title)}" på ${where(p)}`, at);
      for (const l of labels) if (GENERIC_BUTTONS.includes(low(l.trim().replace(/[.!→›>]+$/, "").trim()))) add("knapper", `"${l}" på ${where(p)}`, at);
    });
    if (p.blocks.length === 1 && p.blocks[0].type !== "contact") add("tynd", `${where(p)} har kun én blok`, { page: p.slug });
  }
  if (site.header?.cta && GENERIC_BUTTONS.includes(low(site.header.cta.label.trim()))) add("knapper", `"${site.header.cta.label}" i toppen`, {});
  if (longDashes > 0) add("tankestreg", `${longDashes} lange tankestreger på siden`);

  // The front page's own sentence and the swap test
  if (front) {
    const hero = front.blocks.find((b) => b.type === "hero");
    const heroTitle = typeof hero?.title === "string" ? hero.title.replace(/\*/g, "").trim() : "";
    const name = low(site.business?.name ?? "");
    if (hero && heroTitle && (/^velkommen/i.test(heroTitle) || low(heroTitle) === name || low(heroTitle) === low(site.business?.shortName ?? "-"))) add("velkommen", `"${short(heroTitle)}"`, { page: "", block: front.blocks.indexOf(hero) });
    const text = low(allText(front).join(" "));
    const specifics = [
      ...(site.business?.address?.city ? [site.business.address.city] : []),
      ...strategy.special.flatMap((s) => s.split(/\s+/).filter((w) => w.length >= 6)),
      ...front.blocks.flatMap((b) => (Array.isArray(b.people) ? (b.people as { name?: string }[]).map((x) => x.name ?? "") : [])).filter(Boolean),
    ].map(low);
    if (!/\d/.test(text) && !specifics.some((s) => text.includes(s))) add("konkret", "Ingen tal, steder, navne eller fakta på forsiden", { page: "" });
    if (strategy.special.some((s) => s.trim())) {
      const missing = strategy.special.filter((s) => s.trim() && !s.split(/\s+/).filter((w) => w.length >= 5).some((w) => text.includes(low(w.replace(/[.,!?]/g, "")))));
      if (missing.length) add("saerpraeg", `Står ikke på forsiden: ${missing.map((m) => `"${short(m, 50)}"`).join(", ")}`, { page: "" });
    }
    if (hero && (hero.variant === "minimal" || (!hero.image && hero.variant !== "tiles" && hero.variant !== "band"))) add("kun-tekst", "Forsidens første blok har intet billede", { page: "", block: front.blocks.indexOf(hero) });
  }

  // Pictures
  const images = [...imagesOf(site.business), ...pages.flatMap((p) => p.blocks.flatMap((b) => imagesOf(b).map((img) => ({ ...img, page: p.slug }))))] as (ReturnType<typeof imagesOf>[number] & { page?: string })[];
  for (const img of images) {
    const src = low(img.src ?? "");
    if (STOCK_HOSTS.some((h) => src.includes(h))) add("stock", short(img.src, 80), { page: img.page });
    if (AI_IMAGE.test(src)) add("ai-billede", short(img.src, 80), { page: img.page });
  }
  const blockImages = images.filter((i) => i.page !== undefined && i.src);
  // The same pictures the warning lets the team describe on the spot (films have no description).
  const noAlt = altGaps({ ...site, pages }).length;
  if (noAlt) add("alt", `${noAlt} ${noAlt === 1 ? "billede" : "billeder"} uden beskrivelse`);
  const domain = low(site.domain ?? "-");
  const own = blockImages.filter((i) => i.src.startsWith("/site/") || low(i.src).includes(domain));
  if (!own.length) add("egne-billeder", blockImages.length ? "Ingen af billederne er kundens egne filer" : "Siden har ingen billeder");

  // Design
  const themes = site.themes && typeof site.themes === "object" ? site.themes : {};
  const theme = themes[site.theme];
  if (mixIsCopy(strategy.mix)) add("mix-kopi", `Opbygning og design er begge fra ${strategy.mix.design}`);
  if (theme) {
    if (site.theme === "start" || low(theme.name) === "start") add("start-design", "Siden bruger stadig startdesignet");
    else {
      if (theme.fonts?.heading === "Inter" && theme.fonts?.body === "Inter") add("inter", "Inter til både overskrifter og tekst");
      const accent = theme.colors?.accent ?? "";
      const brandMatch = strategy.brandColors.some((c) => distance(c, accent) < 60);
      if (/^#[0-9a-f]{6}$/i.test(accent) && isAiColour(accent) && !brandMatch) add("ai-farve", `Accentfarven ${accent}`);
      if (strategy.brandColors.length && !brandMatch && !strategy.brandColors.some((c) => Object.values(theme.colors ?? {}).some((x) => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) && distance(c, x) < 60))) add("kundens-farve", `Ingen af kundens farver (${strategy.brandColors.join(", ")}) er i designet`);
      if (isUnchangedPreset(theme)) add("skabelon", `"${theme.name}" er et uændret udgangspunkt`);
    }
  }
  if (Object.keys(themes).length < 2) add("retninger", "Der er kun én retning");

  // Structure
  for (const p of pages) {
    p.blocks.forEach((b, i) => {
      const prev = p.blocks[i - 1];
      if (prev && prev.type === b.type && (prev.variant ?? "") === (b.variant ?? "") && prev.template === b.template) add("gentagelse", `To ${blockLabel(b)}-blokke i træk på ${where(p)}`, { page: p.slug, block: i });
    });
    const grids = p.blocks.filter(isIconGrid).length;
    if (grids > 1) add("ikon-gitter", `${grids} ikon-gitre på ${where(p)}`, { page: p.slug });
    for (const b of p.blocks) {
      if (b.type !== "facts" || !Array.isArray(b.items)) continue;
      const round = (b.items as { value?: string }[]).map((x) => x.value?.trim() ?? "").filter((v) => /^(100\s?%|24\/7|24-7|∞)$/.test(v));
      if (round.length) add("runde-tal", `${round.join(", ")} på ${where(p)}`, { page: p.slug, block: p.blocks.indexOf(b) });
    }
    if (p.blocks.length >= 4 && new Set(p.blocks.map((b) => b.tone ?? "plain")).size === 1) add("rytme", `Alle sektioner på ${where(p)} har samme baggrund`, { page: p.slug });
  }
  if (front) {
    const types = new Set(front.blocks.map((b) => b.type));
    const ownOnFront = front.blocks.some((b) => imagesOf(b).some((i) => i.src.startsWith("/site/") || low(i.src).includes(domain)));
    if (front.blocks.some(isIconGrid) && types.has("facts") && types.has("cta") && !ownOnFront) add("ai-skabelon", "Hero, ikon-kort, tal og knap-sektion uden egne billeder", { page: "" });
  }

  // The business
  const about = (site.business?.about ?? "").trim();
  if (about.length < 40 || low(about) === low(site.business?.name ?? "")) add("om", about ? `"${short(about)}"` : "Om-teksten er tom");
  if (!(site.business?.facts ?? []).some((f) => f.trim())) add("fakta", "Ingen fakta under virksomheden");
  const missing = [!site.business?.email && "e-mail", !site.business?.address && "adresse"].filter(Boolean);
  if (missing.length) add("dataansvarlig", `Virksomheden mangler ${missing.join(" og ")}`);
  if (!site.business?.phone && !site.business?.email) add("kontakt", "Hverken telefon eller e-mail");
  if (!site.header?.cta) add("hovedknap", "Ingen knap i toppen");

  // The strategy
  const gaps = strategyGaps(strategy);
  if (gaps.length) add("strategi", `Mangler ${gaps.join(", ")}`);
  // What the visitor should do: looked for only when the machine can tell what to look for (a phone, a form, a
  // sign-up) - from the quick choice, else from the words. Anything else (book, buy, come by, see the tour…) is for a
  // person to judge (MANUAL_CHECKS "handling"), so nothing is reported.
  const want = strategy.mainAction || actionKind(strategy.visitorAction);
  if (want === "ring" || want === "formular" || want === "tilmeld") {
    const blocks = pages.flatMap((p) => p.blocks);
    const ok =
      want === "ring"
        ? Boolean(site.business?.phone) && site.callButton !== false
        : want === "formular"
          ? blocks.some((b) => b.type === "contact" && b.variant !== "info")
          : blocks.some((b) => b.type === "signup" || b.type === "visit");
    if (!ok) add("handling", want === "ring" ? "Ingen telefon eller ring-knap" : want === "formular" ? "Ingen kontaktformular" : "Ingen tilmelding");
  }
  if (strategy.keywords.length) {
    const headings = low(pages.flatMap((p) => [p.title, p.description, ...p.blocks.map((b) => (typeof b.title === "string" ? b.title : ""))]).join(" "));
    const missing = strategy.keywords.filter((k) => k.trim() && !headings.includes(low(k.trim())));
    if (missing.length) add("soegeord", missing.map((m) => `"${m}"`).join(", "));
  }
  const notDone = MANUAL_CHECKS.filter(([k]) => !strategy.review[k]).length;
  if (notDone) add("manuelt", `${notDone} af ${MANUAL_CHECKS.length} er ikke krydset af`);

  return out.sort((a, b) => (a.rule.level === b.rule.level ? 0 : a.rule.level === "red" ? -1 : 1));
}

const isIconGrid = (b: SiteBlock) => b.type === "services" && (b.variant ?? "grid") === "grid" && Array.isArray(b.items) && (b.items as { icon?: string }[]).some((x) => x.icon);

export const BLOCK_NAMES: Record<string, string> = {
  hero: "Åbning",
  facts: "Tal og fakta",
  services: "Ydelser",
  textImage: "Tekst og billede",
  team: "Medarbejdere",
  news: "Nyheder",
  faq: "Spørgsmål og svar",
  contact: "Kontakt",
  visit: "Ønsk et besøg",
  quiz: "Quiz",
  support: "Hvad koster det?",
  files: "Materiale til fagfolk",
  privacy: "Privatlivspolitik",
  signup: "Tilmelding",
  cta: "Opfordring",
  steps: "Trin",
  pricing: "Priser",
  text: "Tekst",
  gallery: "Galleri",
  reviews: "Udtalelser",
  hours: "Åbningstider",
  map: "Kort",
  video: "Video",
  tour: "360° rundvisning",
  tours: "Tours på skærme",
  logos: "Logoer",
  jobs: "Jobopslag",
  booking: "Booking",
  section: "Sektion",
};
export const blockName = (type: string) => BLOCK_NAMES[type] ?? type;

/** nextview360.dk's own sections (site-engine/src/skins/nextview360), by template. */
export const SECTION_NAMES: Record<string, string> = {
  customers: "Kundebånd (logoer)", why: "Hvorfor (kort med billede og flueben)", solution: "Løsning (tre kolonner)", orbit: "Sådan virker det (cirklen)",
  branchTabs: "Brancher (faner)", features: "Funktioner (med tegninger)", portal: "Kundeportalen", teamIntro: "Holdet (tre ansigter)",
  split: "To kolonner", caseCards: "Case-kort", links: "Links (andre brancher/områder)", solutions: "Løsninger (med animation)",
  feat: "Alt er inkluderet", sell: "Nummererede grunde", shots: "Skærmbilleder", portalPhones: "Kundeportal (telefoner)",
  loop: "Mørkt bånd med trin", marquee: "Rundvisninger (glidende bånd)", branchGrid: "Branchefliser", values: "Værdier",
  numbers: "Tal", cards: "Små kort", facts: "Case: intro og fakta", showcase: "Case: touren indefra", process: "Nummererede trin ved siden af",
  closing: "Case: afslutning", workGrid: "Cases (gitter)", branchSearch: "Brancher (søgbare fliser)", journey: "Kunderejsen (faner)",
  callers: "Vores numre", sitemap: "Sitemap", text: "Tekst",
  seoHero: "SEO: toppen", seoThree: "SEO: tre ting", seoRank: "SEO: hvor ligger I", seoAi: "SEO: AI-svar", seoScore: "SEO: scorer",
  seoDo: "SEO: det tager vi os af", seoTour: "SEO og touren",
  hjHero: "Hjemmeside: toppen", hjSay: "Hjemmeside: stor sætning", hjTwo: "Hjemmeside: to slags", hjProc: "Hjemmeside: processer", hjGrid: "Hjemmeside: det gør forskellen", hjSteps: "Hjemmeside: sådan bliver den til", hjSeo: "Hjemmeside og SEO", hjSys: "Hjemmeside: fra side til system", omHero: "Om os: toppen med vores sted",
  caseTour: "Case: touren kapitel for kapitel", reels: "Case: film fra touren (telefoner)",
  drHero: "Drone: toppen", drThree: "Drone: fra luften og ind ad døren", drSplit: "Drone: sådan hænger det sammen", drSyn: "Drone: hjemmeside og tour",
};
/** A block's name in the editor - a section by its template. */
export const blockLabel = (b: { type: string; template?: unknown }) => (b.type === "section" && typeof b.template === "string" ? SECTION_NAMES[b.template] ?? "Sektion" : blockName(b.type));
