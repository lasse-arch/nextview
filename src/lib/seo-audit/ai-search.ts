import type { PageFacts, SiteFacts } from "@/lib/seo-audit/checks";
import type { AuditResult } from "@/lib/seo-audit/run";
import type { PromptCheck } from "@/lib/seo-audit/ai";

/*
 * The AI Search report: the analysis's facts (result) read as "can AI services
 * find, read, trust and quote this site?" - a score per area, the counts of
 * what passed, what should be better and what is critical, the three most
 * important things, and one card per check. Only numbers measured in the
 * crawl and nextviewAI's searches; a fact an older analysis didn't measure is
 * shown as "ikke målt", never guessed. No server imports (tests, the PDF and
 * the page all use it).
 */

export type Tone = "good" | "warn" | "bad" | "info";
export type Row = { label: string; value: string; tone?: Tone };
export type Stat = { value: string; label: string; tone?: Tone };
export type Card = {
  key: string;
  title: string;
  badge: { text: string; tone: Tone };
  rows?: Row[];
  stats?: Stat[];
  /** Small bars, one per page (words, response time). */
  bars?: { label: string; value: number; tone?: Tone }[];
  barsTitle?: string;
  chips?: string[];
  lines?: string[];
  note?: string;
};
export type Area = { key: string; name: string; score: number | null };
export type AiSearchReport = {
  host: string;
  pagesRead: number;
  total: number;
  areas: Area[];
  counts: { good: number; warn: number; bad: number };
  priorities: { text: string; tone: Tone }[];
  cards: Card[];
  /** How often the site came up in nextviewAI's searches against the sites that did. */
  voice: { own: number; searches: number; rivals: { host: string; count: number }[] } | null;
  /** The customers' questions to AI and whether the site answers them (null in older analyses). */
  prompts: PromptCheck[] | null;
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const pathOf = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname === "/" ? "/" : decodeURIComponent(x.pathname).replace(/\/$/, "");
  } catch {
    return u;
  }
};
const n = (x: number) => x.toLocaleString("da-DK");
const has = <K extends keyof PageFacts>(pages: PageFacts[], k: K) => pages.some((p) => p[k] !== undefined);
const day = (iso: string | null | undefined) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "ingen");

/** The report, from a finished analysis. */
export function aiSearchReport(result: AuditResult): AiSearchReport {
  const site: SiteFacts = result.site;
  const all = result.pages;
  const ok = all.filter((p) => p.status >= 200 && p.status < 300);
  const pages = ok.length ? ok : all;
  const N = pages.length;
  const cards: Card[] = [];
  const counted: Tone[] = [];
  const rowTone = (t: Tone) => (counted.push(t), t);

  // 1 Bots
  const bots = [{ bot: "Googlebot", who: "Google-søgning", allowed: !site.robots.blockedAll }, ...site.aiBots];
  const shut = bots.filter((b) => !b.allowed);
  cards.push({
    key: "bots",
    title: "Robots.txt og AI-bots",
    badge: shut.length ? { text: `${shut.length} bot${shut.length > 1 ? "s" : ""} lukket ude`, tone: rowTone(shut.length > 3 ? "bad" : "warn") } : { text: "Alle bots har adgang", tone: rowTone("good") },
    rows: bots.map((b) => ({ label: `${b.bot}, ${b.who.charAt(0).toLowerCase()}${b.who.slice(1)}`, value: b.allowed ? "Tilladt" : "Lukket ude", tone: b.allowed ? "good" : "bad" })),
    note: site.robots.found ? "Tilladt adgang betyder kun, at botten må hente siderne, ikke at de bliver vist i AI-svar." : "Siden har ingen robots.txt, så alle bots må hente den. Det er i orden.",
  });
  const botsScore = site.robots.blockedAll ? 0 : pct(bots.length - shut.length, bots.length);

  // 2 Sitemap
  const files = site.sitemapFiles ?? [];
  const read = Math.min(N, site.sitemap.urls);
  cards.push({
    key: "sitemap",
    title: "Sitemap",
    badge: site.sitemap.found ? { text: files.length > 1 ? "Sitemap-indeks fundet" : "Sitemap fundet", tone: rowTone("good") } : { text: "Ingen sitemap", tone: rowTone("bad") },
    lines: files.map((f) => `${f.url.replace(/^https?:\/\/[^/]+\//, "")}: ${n(f.urls)} adresser`),
    stats: [
      { value: n(site.sitemap.urls), label: "Fundne adresser" },
      { value: n(N), label: "Undersøgt", tone: "good" },
      { value: n(Math.max(0, site.sitemap.urls - read)), label: "Ikke undersøgt" },
    ],
    note: site.sitemap.found ? `Vi undersøger et udsnit af siderne. ${site.robots.sitemaps.length ? "Sitemappet er nævnt i robots.txt." : "Sitemappet er ikke nævnt i robots.txt. Det hjælper bots at finde det."}` : "Uden sitemap skal Google og AI-tjenester selv finde siderne via links.",
  });

  // 3 llms.txt
  cards.push({
    key: "llms",
    title: "llms.txt",
    badge: site.llms.found ? { text: "Fundet", tone: "good" } : { text: "Ikke fundet, valgfri", tone: "info" },
    note: site.llms.found ? `Filen er ${n(site.llms.bytes)} byte og giver AI-værktøjer et kort overblik over siden.` : "Filen kan give AI-værktøjer et kort overblik over de vigtigste sider. Den er valgfri, og der er intet belæg for, at en manglende fil skader.",
  });

  // 4 Status
  const s2 = all.filter((p) => p.status >= 200 && p.status < 300).length;
  const s3 = all.filter((p) => p.status >= 300 && p.status < 400).length;
  const s4 = all.filter((p) => p.status >= 400 && p.status < 500).length;
  const s5 = all.filter((p) => p.status >= 500 || p.status === 0).length;
  cards.push({
    key: "status",
    title: "Tilgængelighed",
    badge: s4 + s5 ? { text: `${s4 + s5} side${s4 + s5 > 1 ? "r" : ""} svarer ikke`, tone: rowTone("bad") } : { text: "Alle sider svarer", tone: rowTone("good") },
    bars: [
      { label: "200 OK", value: s2, tone: "good" },
      { label: "Omdirigering", value: s3, tone: "warn" },
      { label: "4xx ikke fundet", value: s4, tone: "bad" },
      { label: "5xx eller intet svar", value: s5, tone: "bad" },
    ],
  });

  // 5 Indexing
  const host = site.host;
  const canonOf = (p: PageFacts) => (p.canonical ? pathOf(new URL(p.canonical, p.url).href) : null);
  const selfCanon = pages.filter((p) => canonOf(p) === pathOf(p.url)).length;
  const otherCanon = pages.filter((p) => p.canonical && canonOf(p) !== pathOf(p.url)).length;
  const noCanon = pages.filter((p) => !p.canonical).length;
  const noindexMeta = pages.filter((p) => /noindex/.test(p.robots)).length;
  const noindexHead = has(pages, "xRobots") || has(pages, "snippet") ? pages.filter((p) => /noindex/i.test(p.xRobots ?? "")).length : null;
  const idxBad = noindexMeta + (noindexHead ?? 0);
  cards.push({
    key: "index",
    title: "Indekseringssignaler",
    badge: idxBad ? { text: `${idxBad} side${idxBad > 1 ? "r" : ""} med noindex`, tone: rowTone("bad") } : noCanon ? { text: "Canonical mangler", tone: rowTone("warn") } : { text: "Ingen problemer", tone: rowTone("good") },
    rows: [
      { label: "Canonical til sig selv", value: n(selfCanon) },
      { label: "Canonical til anden adresse", value: n(otherCanon), tone: otherCanon ? "info" : undefined },
      { label: "Mangler canonical", value: n(noCanon), tone: noCanon ? "warn" : "good" },
      { label: "noindex i robots-meta", value: noindexMeta ? n(noindexMeta) : "ingen", tone: noindexMeta ? "bad" : "good" },
      { label: "noindex i X-Robots-Tag-header", value: noindexHead == null ? "ikke målt" : noindexHead ? n(noindexHead) : "ingen", tone: noindexHead ? "bad" : noindexHead === 0 ? "good" : "info" },
    ],
    note: "Canonical til en anden adresse er ikke en fejl i sig selv, men den skal pege på den side, I vil have vist.",
  });
  const indexScore = clamp(pct(s2, all.length) - (idxBad / Math.max(1, N)) * 100 - (noCanon / Math.max(1, N)) * 20 - (site.sitemap.found ? 0 : 15));

  // 6 Titles and structure
  const noTitle = pages.filter((p) => !p.title).length;
  const titles = pages.map((p) => p.title.trim().toLowerCase()).filter(Boolean);
  const dupTitles = titles.length - new Set(titles).size;
  const noDesc = pages.filter((p) => !p.description).length;
  const noH1 = pages.filter((p) => !p.h1.length).length;
  const manyH1 = pages.filter((p) => p.h1.length > 1).length;
  const withLang = pages.filter((p) => p.lang).length;
  const structWarn = noDesc + dupTitles;
  const structBad = noTitle + noH1;
  cards.push({
    key: "structure",
    title: "Titler og sidestruktur",
    badge: structBad ? { text: "Mangler titler eller H1", tone: rowTone("bad") } : structWarn ? { text: "Bør forbedres", tone: rowTone("warn") } : { text: "I orden", tone: rowTone("good") },
    rows: [
      { label: "Sidetitel mangler", value: n(noTitle), tone: noTitle ? "bad" : "good" },
      { label: "Dublerede titler", value: n(dupTitles), tone: dupTitles ? "warn" : "good" },
      { label: "Metabeskrivelse mangler", value: n(noDesc), tone: noDesc ? "warn" : "good" },
      { label: "Sider uden H1", value: n(noH1), tone: noH1 ? "bad" : "good" },
      { label: "Sider med flere H1'er", value: n(manyH1), tone: "info" },
      { label: "Sprog angivet", value: `${withLang}/${N}`, tone: withLang === N ? "good" : "warn" },
    ],
    note: "Flere H1'er er ikke automatisk en fejl. Det vigtigste er, at overskrifterne beskriver indholdet klart.",
  });
  const structScore = clamp(100 - ((noTitle + noH1) / Math.max(1, N)) * 60 - ((noDesc + dupTitles) / Math.max(1, N)) * 30 - ((N - withLang) / Math.max(1, N)) * 10);

  // 7 Readable text
  const avgWords = N ? Math.round(pages.reduce((a, p) => a + p.words, 0) / N) : 0;
  const thin = pages.filter((p) => p.words < 150).length;
  const js = pages.filter((p) => p.clientRendered).length;
  cards.push({
    key: "text",
    title: "Læsbar tekst",
    badge: js ? { text: "Bygges med JavaScript", tone: rowTone("bad") } : thin > N / 3 ? { text: "Lidt tekst", tone: rowTone("warn") } : { text: "Læsbar tekst", tone: rowTone("good") },
    barsTitle: "Ord pr. side, læst uden JavaScript",
    bars: pages.map((p) => ({ label: pathOf(p.url), value: p.words, tone: p.words < 150 ? "warn" : undefined })),
    stats: [
      { value: n(avgWords), label: "Ord i snit pr. side" },
      { value: n(thin), label: "Sider under 150 ord", tone: thin ? "warn" : "good" },
      ...(js ? [{ value: n(js), label: "Sider kun med JavaScript", tone: "bad" as Tone }] : []),
    ],
    note: "AI-bots kører som regel ikke JavaScript. Tekst, der først kommer frem med JavaScript, kan de ikke læse.",
  });
  const textScore = clamp(100 - (js / Math.max(1, N)) * 100 - (thin / Math.max(1, N)) * 40);

  // 8 Images
  const imgs = pages.reduce((a, p) => a + p.images, 0);
  const noAlt = pages.reduce((a, p) => a + p.imagesNoAlt, 0);
  const emptyAlt = has(pages, "imagesEmptyAlt") ? pages.reduce((a, p) => a + (p.imagesEmptyAlt ?? 0), 0) : null;
  cards.push({
    key: "images",
    title: "Billeder",
    badge: noAlt > imgs * 0.2 ? { text: "Alt-tekst mangler", tone: rowTone("warn") } : { text: "Alt-attributter i orden", tone: rowTone("good") },
    rows: [
      { label: "Med alt-tekst", value: n(Math.max(0, imgs - noAlt - (emptyAlt ?? 0))), tone: "good" },
      { label: 'Tom alt-tekst (alt="")', value: emptyAlt == null ? "ikke målt" : n(emptyAlt), tone: "info" },
      { label: "Mangler alt-attribut", value: n(noAlt), tone: noAlt ? "warn" : "good" },
    ],
    note: 'Tom alt-tekst (alt="") er korrekt til pyntebilleder. Det er billeder helt uden alt-attribut, der bør rettes.',
  });

  // 9 Structured data
  const typeCount = new Map<string, number>();
  for (const p of pages) for (const t of p.schema) typeCount.set(t, (typeCount.get(t) ?? 0) + 1);
  const withLd = pages.filter((p) => p.schema.length).length;
  const org = pages.find((p) => p.org)?.org ?? null;
  cards.push({
    key: "schema",
    title: "Strukturerede data",
    badge: !withLd ? { text: "Ingen JSON-LD", tone: rowTone("bad") } : !org ? { text: "Virksomheden mangler", tone: rowTone("warn") } : { text: "JSON-LD fundet", tone: rowTone("good") },
    chips: [...typeCount].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t, c]) => `${t} ${c}`),
    rows: [{ label: "Sider med JSON-LD", value: `${withLd}/${N}`, tone: withLd === N ? "good" : withLd ? "warn" : "bad" }, { label: "Virksomhedsdata (navn, telefon, adresse)", value: org ? [org.name, org.phone && "telefon", org.address && "adresse"].filter(Boolean).join(", ") : "mangler", tone: org ? "good" : "warn" }],
    note: "Strukturerede data garanterer ikke AI-synlighed, men gør det lettere for maskiner at forstå, hvem I er, og hvad siden handler om.",
  });
  const schemaScore = clamp(pct(withLd, N) * 0.7 + (org ? 30 : 0));

  // 10 Links and sender
  const inl = has(pages, "inlinks") ? pages.slice(1).filter((p) => (p.inlinks ?? 0) < 3).length : null;
  const sender = has(pages, "sender")
    ? {
        cvr: pages.some((p) => p.sender?.cvr),
        email: pages.some((p) => p.sender?.email),
        about: pages.some((p) => p.sender?.about),
        contact: pages.some((p) => p.sender?.contact),
      }
    : null;
  const checks: [string, boolean | null][] = [
    ["Virksomhedsnavn", Boolean(org?.name)],
    ["CVR-nummer", sender ? sender.cvr : null],
    ["Adresse", Boolean(org?.address)],
    ["Telefon", Boolean(org?.phone)],
    ["E-mail", sender ? sender.email : null],
    ["Kontaktside", sender ? sender.contact : null],
    ["Om os-side", sender ? sender.about : null],
    ["Organization-data", Boolean(org)],
  ];
  const known = checks.filter(([, v]) => v != null);
  const senderOk = known.filter(([, v]) => v).length;
  const avgLinks = N ? Math.round(pages.reduce((a, p) => a + p.internalLinks, 0) / N) : 0;
  cards.push({
    key: "sender",
    title: "Interne links og afsender",
    badge: senderOk >= known.length - 1 ? { text: "Tydelig afsender", tone: rowTone("good") } : { text: "Afsender er utydelig", tone: rowTone("warn") },
    stats: [{ value: n(avgLinks), label: "Interne links pr. side i snit" }, ...(inl != null ? [{ value: n(inl), label: "Sider med under 3 links fra de andre", tone: (inl ? "warn" : "good") as Tone }] : [])],
    lines: checks.map(([l, v]) => `${v == null ? "?" : v ? "✓" : "–"} ${l}`),
    note: "Når det er tydeligt, hvem der står bag siden, er det lettere for AI-tjenester at stole på den som kilde.",
  });
  const senderScore = clamp(pct(senderOk, known.length) - (inl != null ? (inl / Math.max(1, N - 1)) * 20 : 0));

  // 11 Snippets
  const snip = has(pages, "snippet");
  const nosnippet = snip ? pages.filter((p) => p.snippet?.nosnippet || p.snippet?.maxSnippet === 0).length : pages.filter((p) => /nosnippet|max-snippet:\s*0/.test(p.robots)).length;
  const shortSnip = snip ? pages.filter((p) => p.snippet?.maxSnippet != null && p.snippet.maxSnippet > 0 && p.snippet.maxSnippet < 50).length : null;
  const dataNo = snip ? pages.reduce((a, p) => a + (p.snippet?.dataNosnippet ?? 0), 0) : null;
  cards.push({
    key: "snippet",
    title: "Adgang til AI-svar",
    badge: nosnippet ? { text: "Må ikke citeres", tone: rowTone("bad") } : shortSnip ? { text: "Korte citater", tone: rowTone("warn") } : { text: "Må citeres", tone: rowTone("good") },
    rows: [
      { label: "nosnippet eller max-snippet:0", value: nosnippet ? n(nosnippet) : "ingen", tone: nosnippet ? "bad" : "good" },
      { label: "max-snippet under 50 tegn", value: shortSnip == null ? "ikke målt" : shortSnip ? n(shortSnip) : "ingen", tone: shortSnip ? "warn" : shortSnip === 0 ? "good" : "info" },
      { label: "Afsnit markeret med data-nosnippet", value: dataNo == null ? "ikke målt" : n(dataNo), tone: "info" },
    ],
    note: "nosnippet forhindrer Google i at vise tekst fra siden i søgeresultater og AI Overviews. data-nosnippet skjuler kun udvalgte afsnit og kan være et bevidst valg.",
  });

  // 12 Answer-friendly
  const q = pages.reduce((a, p) => a + p.questions, 0);
  const faq = pages.filter((p) => p.schema.includes("FAQPage")).length;
  const lists = has(pages, "lists") ? pages.filter((p) => (p.lists ?? 0) > 0).length : null;
  const tables = has(pages, "tables") ? pages.filter((p) => (p.tables ?? 0) > 0).length : null;
  cards.push({
    key: "answers",
    title: "Svarvenligt indhold",
    badge: q || faq ? { text: "Svar på spørgsmål", tone: rowTone("good") } : { text: "Ingen spørgsmål", tone: rowTone("warn") },
    stats: [
      { value: n(q), label: "Overskrifter formuleret som spørgsmål", tone: q ? "good" : "warn" },
      { value: n(faq), label: "Sider med FAQ-data" },
      { value: lists == null ? "?" : n(lists), label: "Sider med punktlister" },
      { value: tables == null ? "?" : n(tables), label: "Sider med tabeller" },
    ],
    note: "AI-tjenester citerer oftest korte, direkte svar under en tydelig overskrift. Lister og tabeller gør svarene lettere at hente ud.",
  });

  // 13 Fresh
  const dated = has(pages, "dated") ? pages.filter((p) => p.dated).length : null;
  const newestPage = has(pages, "dated") ? pages.map((p) => p.dated).filter((d): d is string => Boolean(d)).sort().pop() ?? null : undefined;
  const lm = site.lastmod;
  const freshDays = newestPage ? (Date.now() - new Date(newestPage).getTime()) / 86_400_000 : null;
  cards.push({
    key: "fresh",
    title: "Opdateret indhold",
    badge: dated == null ? { text: "Ikke målt", tone: "info" } : freshDays != null && freshDays < 365 ? { text: "Opdateret", tone: rowTone("good") } : { text: "Ingen nye datoer", tone: rowTone("warn") },
    rows: [
      { label: "Adresser i sitemap med lastmod", value: lm ? `${n(lm.with)} af ${n(lm.of)}` : "ikke målt" },
      { label: "Nyeste lastmod i sitemap", value: lm ? day(lm.newest) : "ikke målt" },
      { label: "Sider med dato i koden", value: dated == null ? "ikke målt" : `${dated}/${N}` },
      { label: "Nyeste dato på siderne", value: newestPage === undefined ? "ikke målt" : day(newestPage) },
    ],
    note: "Datoer i sitemap kan være sat automatisk, så de viser ikke nødvendigvis, at teksten er ændret.",
  });

  // 14 Author
  const authors = has(pages, "author") ? pages.filter((p) => p.author).length : null;
  const reviews = pages.some((p) => p.schema.includes("Review") || p.schema.includes("AggregateRating"));
  const person = pages.some((p) => p.schema.includes("Person"));
  cards.push({
    key: "author",
    title: "Forfatter og troværdighed",
    badge: authors == null ? { text: "Ikke målt", tone: "info" } : authors ? { text: "Forfatter angivet", tone: rowTone("good") } : { text: "Ingen forfatter", tone: rowTone("warn") },
    rows: [
      { label: "Sider med forfatteroplysninger", value: authors == null ? "ikke målt" : `${authors}/${N}`, tone: authors ? "good" : "warn" },
      { label: "Person-data (JSON-LD)", value: person ? "ja" : "nej", tone: person ? "good" : "warn" },
      { label: "Anmeldelser i strukturerede data", value: reviews ? "ja" : "nej", tone: reviews ? "good" : "warn" },
    ],
    note: "Når det er tydeligt, hvem der står bag indholdet, er det lettere for AI-tjenester at vurdere kilden.",
  });
  const contentScore = clamp((q || faq ? 30 : 0) + (lists ? 15 : lists == null ? 8 : 0) + (tables ? 10 : tables == null ? 5 : 0) + (authors ? 15 : authors == null ? 8 : 0) + (freshDays != null && freshDays < 365 ? 15 : dated == null ? 8 : 0) + (nosnippet ? 0 : 15));

  // 15 Mobile and speed
  const vp = pages.filter((p) => p.viewport).length;
  const ms = pages.map((p) => p.ms).filter((x) => x > 0);
  const avgMs = ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0;
  const slow = pages.reduce((a, p) => (p.ms > a.ms ? p : a), pages[0] ?? { ms: 0, url: "" });
  const avgKb = N ? Math.round(pages.reduce((a, p) => a + p.bytes, 0) / N / 1024) : 0;
  const ps = result.pagespeed;
  cards.push({
    key: "speed",
    title: "Mobil og svartid",
    badge: vp < N ? { text: "Ikke sat op til mobil", tone: rowTone("bad") } : avgMs > 1500 || (ps && ps.score < 50) ? { text: "Langsom", tone: rowTone("warn") } : { text: "Hurtig nok", tone: rowTone("good") },
    rows: [{ label: "Sider sat op til mobil (viewport)", value: `${vp}/${N}`, tone: vp === N ? "good" : "bad" }, ...(ps ? [{ label: "Googles mobilscore for forsiden", value: `${ps.score}/100`, tone: (ps.score >= 80 ? "good" : ps.score >= 50 ? "warn" : "bad") as Tone }] : [])],
    stats: [
      { value: `${n(avgMs)} ms`, label: "Svartid i snit", tone: avgMs < 1000 ? "good" : avgMs < 2000 ? "warn" : "bad" },
      { value: `${n(slow.ms)} ms`, label: `Langsomste side (${pathOf(slow.url)})` },
      { value: `${n(avgKb)} KB`, label: "HTML pr. side i snit" },
    ],
    barsTitle: "Svartid pr. side",
    bars: pages.map((p) => ({ label: pathOf(p.url), value: p.ms, tone: p.ms > 2000 ? "warn" : undefined })),
    note: "Svartiden er målt fra vores server og er ikke en fuld hastighedstest.",
  });
  const og = { t: pages.filter((p) => p.og.title).length, d: pages.filter((p) => p.og.description).length, i: pages.filter((p) => p.og.image).length };
  const techScore = clamp(pct(vp, N) * 0.4 + (avgMs < 1000 ? 30 : avgMs < 2000 ? 20 : 5) + (site.https ? 15 : 0) + (pct(og.t + og.d + og.i, N * 3) * 0.15) - (ps && ps.score < 50 ? 10 : 0));

  // 16 Open Graph
  const ogMiss = N * 3 - og.t - og.d - og.i;
  cards.push({
    key: "og",
    title: "Delingsdata (Open Graph)",
    badge: ogMiss ? { text: "Mangler på nogle sider", tone: rowTone("warn") } : { text: "I orden", tone: rowTone("good") },
    rows: [
      { label: "Delingstitel (og:title)", value: `${og.t}/${N}`, tone: og.t === N ? "good" : "warn" },
      { label: "Delingstekst (og:description)", value: `${og.d}/${N}`, tone: og.d === N ? "good" : "warn" },
      { label: "Delingsbillede (og:image)", value: `${og.i}/${N}`, tone: og.i === N ? "good" : "warn" },
    ],
    note: "Open Graph styrer titel, tekst og billede, når siden deles på LinkedIn, Facebook og i beskeder.",
  });

  // AI share of voice, from nextviewAI's searches (the hosts in each search's top results).
  const searches = result.ai?.searches ?? [];
  let voice: AiSearchReport["voice"] = null;
  if (searches.length) {
    const own = searches.filter((s) => s.position != null || s.mentioned).length;
    const tally = new Map<string, number>();
    for (const s of searches) for (const h of new Set(s.top.map((t) => t.host.replace(/^www\./, "")))) if (h && h !== host) tally.set(h, (tally.get(h) ?? 0) + 1);
    voice = { own, searches: searches.length, rivals: [...tally].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([h, c]) => ({ host: h, count: c })) };
  }
  const voiceScore = voice ? pct(voice.own, voice.searches) : null;
  const asked = result.ai?.prompts ?? [];
  const promptsScore = asked.length ? Math.round(((asked.filter((p) => p.covered === "ja").length + asked.filter((p) => p.covered === "delvist").length / 2) / asked.length) * 100) : null;

  const areas: Area[] = [
    { key: "bots", name: "Adgang for bots", score: botsScore },
    { key: "index", name: "Indeksering", score: indexScore },
    { key: "structure", name: "Sidestruktur", score: structScore },
    { key: "text", name: "Læsbar tekst", score: textScore },
    { key: "schema", name: "Strukturerede data", score: schemaScore },
    { key: "sender", name: "Afsender og links", score: senderScore },
    { key: "content", name: "Indhold til AI-svar", score: contentScore },
    { key: "tech", name: "Mobil og teknik", score: techScore },
    { key: "voice", name: "Nævnt i AI-søgninger", score: voiceScore },
    { key: "prompts", name: "Svar på kundernes spørgsmål", score: promptsScore },
  ];
  const scored = areas.filter((a) => a.score != null);
  const total = scored.length ? Math.round(scored.reduce((a, x) => a + x.score!, 0) / scored.length) : 0;

  // The three most important: critical cards first, then the ones to improve, in the report's order.
  const priorities = [...cards.filter((c) => c.badge.tone === "bad"), ...cards.filter((c) => c.badge.tone === "warn")].slice(0, 3).map((c) => ({ text: `${c.title}: ${c.badge.text.toLowerCase()}`, tone: c.badge.tone }));
  return {
    host,
    pagesRead: N,
    total,
    areas,
    counts: { good: counted.filter((t) => t === "good").length, warn: counted.filter((t) => t === "warn").length, bad: counted.filter((t) => t === "bad").length },
    priorities,
    cards,
    voice,
    prompts: result.ai?.prompts?.length ? result.ai.prompts : null,
  };
}
