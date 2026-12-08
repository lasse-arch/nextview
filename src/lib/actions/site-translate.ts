"use server";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { claudeCostUsd } from "@/lib/claude-cost";
import { guardSiteAdmin } from "@/lib/sites/access";
import { renderer } from "@/lib/sites/renderer";
import { strategyOf } from "@/lib/sites/strategy";
import { checkPruned } from "@/lib/sites/preview";
import { deeplReady, deeplTranslate, DeepLError } from "@/lib/deepl";

/*
 * Sprog in the Website-builder (site-engine/src/i18n.ts): what a translation must cover, and the translating -
 * the whole site, one page or single texts, by nextviewAI (Claude: knows the business, writes like a copywriter)
 * or DeepL (translation software: fast, cheap, literal). Nothing is saved here - the translations go into the
 * editor's content (the draft is saved as always), the preview shows them, and a person reads them before the
 * site is published.
 */

const EXTRA = ["en", "de", "sv", "no", "fr", "es", "it", "nl", "pl", "fi"] as const;
type Extra = (typeof EXTRA)[number];
const NAMES: Record<Extra, string> = { en: "engelsk (britisk)", de: "tysk", sv: "svensk", no: "norsk (bokmål)", fr: "fransk", es: "spansk", it: "italiensk", nl: "hollandsk", pl: "polsk", fi: "finsk" };
const isExtra = (v: unknown): v is Extra => typeof v === "string" && (EXTRA as readonly string[]).includes(v);
const SKIP_PAGES = new Set(["privatlivspolitik", "404"]);

export type LanguageInfo =
  | { ok: true; texts: string[]; ui: Record<string, string[]>; pages: { slug: string; title: string; texts: string[] }[]; deepl: boolean; ai: boolean }
  | { ok: false; error: string };

/**
 * The content as the engine sees it (src/lib/sites/preview.ts checkPruned). A block that doesn't pass the contract yet
 * (a draft being written) is left out here, so the rest can still be translated - its texts come along once it is fixed.
 */
async function checked(content: string) {
  if (typeof content !== "string" || content.length > 2_000_000) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return null;
  }
  const r = await renderer();
  const pruned = (await checkPruned(raw)).content as { pages?: { blocks?: unknown[] }[] };
  for (let round = 0; round < 30; round++) {
    const c = r.check(pruned);
    if (c.ok) return { r, site: c.site };
    const drop = new Set<string>();
    for (const i of c.issues) {
      const m = /^pages\.(\d+)\.blocks\.(\d+)(\.|$)/.exec(i.path);
      if (!m) return null;
      drop.add(`${m[1]}.${m[2]}`);
    }
    for (const key of [...drop].sort((a, b) => Number(b.split(".")[1]) - Number(a.split(".")[1]))) {
      const [pi, bi] = key.split(".").map(Number);
      pruned.pages?.[pi]?.blocks?.splice(bi, 1);
    }
    // A page left with no blocks would fail on its own: it gets an empty text block, which has no words to translate.
    for (const p of pruned.pages ?? []) if (p.blocks && !p.blocks.length) p.blocks.push({ type: "text", body: "" });
  }
  return null;
}

/** Every text on the site in its own language, per page, the engine's words each language still needs, and which translators are set up. */
export async function languageInfo(siteId: string, content: string): Promise<LanguageInfo> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  void siteId;
  const c = await checked(content);
  if (!c) return { ok: false, error: "Indholdet passer ikke til motorens regler endnu. Ret fejlene i forhåndsvisningen først." };
  const { languages } = c.r;
  return {
    ok: true,
    texts: languages.translatableTexts(c.site),
    ui: Object.fromEntries(EXTRA.map((l) => [l, languages.missingUiWords(l)])),
    pages: c.site.pages.filter((p) => !SKIP_PAGES.has(p.slug)).map((p) => ({ slug: p.slug, title: p.title, texts: languages.pageTexts(c.site, p.slug) })),
    deepl: deeplReady(),
    ai: Boolean(process.env.ANTHROPIC_API_KEY),
  };
}

const Translated = z.object({ items: z.array(z.object({ i: z.number().int(), text: z.string() })) });
const Slugs = z.object({ items: z.array(z.object({ i: z.number().int(), slug: z.string() })) });

export type TranslateSiteResult = { ok: true; texts: Record<string, string>; slugs: Record<string, string>; count: number; note?: string } | { ok: false; error: string };

/**
 * Translates into `lang`:
 * - what = "missing": every text (and page address) without a translation; "all": everything again;
 * - what = { page }: the texts of one page that are missing; what = { texts }: just these (they must be on the site).
 * by = "ai" (nextviewAI) or "deepl".
 */
export async function translateSite(siteId: string, content: string, lang: string, what: "missing" | "all" | { page: string } | { texts: string[] }, by: "ai" | "deepl" = "ai"): Promise<TranslateSiteResult> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (!isExtra(lang)) return { ok: false, error: "Det sprog kan siden ikke få." };
  const to: Extra = lang;
  const key = process.env.ANTHROPIC_API_KEY || null;
  if (by === "ai" && !key) return { ok: false, error: "nextviewAI er ikke sat op (mangler nøgle)." };
  if (by === "deepl" && !deeplReady()) return { ok: false, error: "DeepL er ikke sat op endnu (DEEPL_API_KEY i Vercel)." };
  const c = await checked(content);
  if (!c) return { ok: false, error: "Indholdet passer ikke til motorens regler endnu. Ret fejlene i forhåndsvisningen først." };
  const dbSite = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { slug: true, strategy: true } });
  if (!dbSite) return { ok: false, error: "Siden findes ikke." };

  const site = c.site as unknown as { language: string; business: { name: string; about: string }; translations?: Record<string, { texts?: Record<string, string>; slugs?: Record<string, string> }>; pages: { slug: string; title: string }[] };
  if (site.language === to) return { ok: false, error: "Det er sidens eget sprog." };
  const have = site.translations?.[to] ?? {};
  const all = [...c.r.languages.translatableTexts(c.site), ...c.r.languages.missingUiWords(to)];
  const known = new Set(all);
  const missing = (t: string) => !have.texts?.[t]?.trim();
  let todo: string[];
  let pages: { slug: string; title: string }[] = [];
  const addressable = site.pages.filter((p) => p.slug && !SKIP_PAGES.has(p.slug));
  if (what === "all") {
    todo = all;
    pages = addressable;
  } else if (what === "missing") {
    todo = all.filter(missing);
    pages = addressable.filter((p) => !have.slugs?.[p.slug]);
  } else if ("page" in what) {
    todo = c.r.languages.pageTexts(c.site, String(what.page)).filter(missing);
    pages = addressable.filter((p) => p.slug === what.page && !have.slugs?.[p.slug]);
  } else {
    // Single texts: only ones that are on the site (nothing else is sent anywhere).
    todo = [...new Set((Array.isArray(what.texts) ? what.texts : []).map(String))].filter((t) => known.has(t)).slice(0, 200);
  }
  if (!todo.length && !pages.length) return { ok: true, texts: {}, slugs: {}, count: 0 };

  const out: Record<string, string> = {};
  const slugs: Record<string, string> = {};
  const clean = (t: string) => t.trim().replace(/\s+·\s+/g, ", ").slice(0, 6000);

  if (by === "deepl") {
    try {
      const got = await deeplTranslate(todo, to);
      todo.forEach((t, i) => {
        const v = got[i] ? clean(got[i]) : "";
        if (v) out[t] = v;
      });
    } catch (err) {
      return { ok: false, error: err instanceof DeepLError ? err.message : "DeepL svarede ikke." };
    }
    // DeepL does no page addresses: those stay as they are (or are written by hand / nextviewAI).
    return { ok: true, texts: out, slugs, count: Object.keys(out).length, note: pages.length ? "DeepL laver ikke adresser. De står på dansk, indtil du retter dem eller lader nextviewAI gøre det." : undefined };
  }

  const s = strategyOf(dbSite.strategy);
  const client = new Anthropic({ apiKey: key! });
  const system =
    `Du oversætter en dansk virksomheds hjemmeside til ${NAMES[to]}. ` +
    "Teksterne er overskrifter, menupunkter, knapper, brødtekst, sidetitler og beskrivelser til Google samt faste ord i formularer. " +
    "Skriv dem, som en indfødt tekstforfatter ville skrive dem til en god hjemmeside i det land: naturligt og klart, med de ord folk faktisk søger på der. Knapper og menupunkter skal være lige så korte som på dansk. " +
    "Sidetitler højst ca. 60 tegn, beskrivelser til Google højst ca. 155 tegn. " +
    "Navne på virksomheden, personer, steder og produkter oversættes ikke. Tal, priser, telefonnumre, e-mails og adresser står uændret. " +
    "Bevar formatering præcis: **fed**, *kursiv*, linjer der starter med \"- \", tomme linjer mellem afsnit og links som [tekst](adresse), hvor kun teksten oversættes og adressen står uændret. " +
    "Pladsholdere i krøllede parenteser som {name} og {phone} skal stå uændret. " +
    "Ingen \"·\" mellem ord. Opfind ikke noget, der ikke står i den danske tekst. Svar med én oversættelse pr. nummer.";
  const context = [`Virksomheden: ${site.business.name}. ${site.business.about}`, s.audience ? `Målgruppe: ${s.audience}` : "", s.voice ? `Stemme: ${s.voice}` : ""].filter(Boolean).join("\n");

  const log = (u: Anthropic.Usage, kind: string) =>
    prisma.tourAiUsage
      .create({ data: { tourSlug: `site:${dbSite.slug}`, userName: user.name, kind, inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0, costUsd: claudeCostUsd(u) } })
      .catch(() => {});

  async function part(list: string[]) {
    const r = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: `${context}\n\nOversæt hver tekst (nummer: tekst):\n${list.map((t, i) => `${i}: ${JSON.stringify(t)}`).join("\n")}` }],
      output_config: { effort: "low", format: zodOutputFormat(Translated) },
    });
    await log(r.usage, `hjemmeside-oversæt ${to}`);
    for (const { i, text } of r.parsed_output?.items ?? []) {
      const t = clean(text);
      if (list[i] && t) out[list[i]] = t;
    }
  }

  async function addresses() {
    if (!pages.length) return;
    const r = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      system: `Du laver adresser (URL-stier) på ${NAMES[to]} til en hjemmesides sider ud fra den danske adresse og sidens titel. Kun små bogstaver a-z, tal og bindestreg; brug / kun hvor den danske adresse har det, med samme antal dele. Korte, med det ord folk søger på. Navne oversættes ikke.`,
      messages: [{ role: "user", content: pages.map((p, i) => `${i}: /${p.slug} (${p.title})`).join("\n") }],
      output_config: { effort: "low", format: zodOutputFormat(Slugs) },
    });
    await log(r.usage, `hjemmeside-adresser ${to}`);
    const used = new Set(Object.entries(have.slugs ?? {}).filter(([k]) => !pages.some((p) => p.slug === k)).map(([, v]) => v));
    for (const { i, slug } of r.parsed_output?.items ?? []) {
      const p = pages[i];
      const v = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
      if (!p || !/^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(v) || v.length > 200 || v.split("/").length !== p.slug.split("/").length || used.has(v)) continue;
      used.add(v);
      slugs[p.slug] = v;
    }
  }

  try {
    const parts: string[][] = [];
    for (let at = 0; at < todo.length; at += 60) parts.push(todo.slice(at, at + 60));
    // Three at a time, so a big site is done in a minute or two without flooding the API.
    for (let at = 0; at < parts.length; at += 3) await Promise.all([...parts.slice(at, at + 3).map(part), ...(at === 0 ? [addresses()] : [])]);
    if (!parts.length) await addresses();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return { ok: false, error: "nextviewAI-nøglen virker ikke længere." };
    if (!Object.keys(out).length) return { ok: false, error: `Kunne ikke få fat i nextviewAI (${String(err instanceof Error ? err.message : err).slice(0, 160)}).` };
  }
  return { ok: true, texts: out, slugs, count: Object.keys(out).length };
}
