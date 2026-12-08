/*
 * Kundens egen kode-mappe: sites/<site>/kode/<Navn>.astro is code only that
 * one site has - a block of its own the engine doesn't have (a quiz with the
 * school's lines, a price calculator for one shop...). The page uses it with
 * the "kode" block ({ type: "kode", name: "Navn", data: {...} }), and the
 * engine only ever draws the site's own folder (src/components/Block.astro),
 * so it can't reach anyone else's pages.
 *
 * The code is written by a person or by the kode-agent in Arpo and always
 * comes in as a pull request one of us approves. These rules are checked on
 * every build (scripts/prepare.mjs) and by the agent before it opens the pull
 * request, so a mistake can't slip through: the code stays on the page, with
 * no way out to other sites, no secrets and nothing that bypasses the page's
 * security policy.
 */

/** A component's name: the file name, e.g. "LinjeQuiz". */
export const KODE_NAME = /^[A-Z][A-Za-z0-9]{1,40}$/;
export const KODE_MAX_BYTES = 40_000;

/** What the code may import: the engine's context (the site, its words, links) and its icons. Nothing else. */
const ALLOWED_IMPORTS = new Set(["../../../src/site", "../../../src/site.ts", "../../../src/components/Icon.astro"]);

const FORBIDDEN: [RegExp, string][] = [
  [/set:html/, "set:html (tekst skal escapes - brug {…})"],
  [/is:inline/, "is:inline (scripts skal bundtes, så sidens sikkerhedspolitik dækker dem)"],
  [/<script[^>]*\ssrc\s*=/i, "script med src (ingen kode udefra)"],
  [/<iframe|<object|<embed/i, "iframe/object/embed (brug motorens video- og tour-blokke)"],
  [/<form/i, "formular (brug motorens formularblokke, så henvendelser kommer sikkert ind)"],
  [/<link[^>]*rel\s*=\s*["']?stylesheet/i, "stylesheet udefra"],
  [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/, "netværkskald (koden må ikke sende eller hente noget)"],
  [/\beval\s*\(|new\s+Function\s*\(|\bimport\s*\(/, "eval, new Function eller dynamisk import"],
  [/process\.env|import\.meta\.env|Astro\.locals|Astro\.request|Astro\.cookies/, "miljø, locals, request eller cookies (ingen hemmeligheder eller besøgsdata)"],
  [/document\.cookie|localStorage|sessionStorage|indexedDB/, "cookies eller lagring i browseren"],
  [/innerHTML|outerHTML|insertAdjacentHTML|document\.write/, "HTML sat ind som tekst (brug textContent)"],
  [/window\.open|location\s*=|location\.(href|assign|replace)/, "at sende den besøgende videre fra kode"],
  [/\bhttps?:\/\//i, "adresser udefra (de skal komme ind som data i blokken)"],
  [/\bon[a-z]+\s*=\s*["'{]/i, "on…-attributter (brug addEventListener i et script)"],
];

/** The problems with a component's source - empty when it may be used. */
export function checkKode(name: string, source: string): string[] {
  const out: string[] = [];
  if (!KODE_NAME.test(name)) out.push(`Navnet "${name}" skal starte med stort bogstav og kun have bogstaver og tal.`);
  if (new TextEncoder().encode(source).length > KODE_MAX_BYTES) out.push(`Filen er større end ${KODE_MAX_BYTES / 1000} kB.`);
  for (const [re, why] of FORBIDDEN) if (re.test(source)) out.push(`Ikke tilladt: ${why}.`);
  for (const m of source.matchAll(/\bimport\s[^;'"]*?["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g)) {
    const spec = m[1] ?? m[2];
    if (!ALLOWED_IMPORTS.has(spec)) out.push(`Import ikke tilladt: "${spec}" (kun ../../../src/site og ../../../src/components/Icon.astro).`);
  }
  return out;
}

/** For the kode-agent's instructions (and people writing by hand): the rules in plain words. */
export const KODE_GUIDE = `Kundens egen kode er én Astro-komponent: site-engine/sites/<side>/kode/<Navn>.astro.
- Den får props: { block: { name: string; title?: string; eyebrow?: string; tone: "plain" | "soft" | "dark"; data: Record<string, string | number | boolean> } }. Alt kundespecifikt (tekster, tal, links) kommer i block.data, så det kan rettes i Arpo uden ny kode.
- Må importere: ctx fra "../../../src/site" (const { site, t, ext } = ctx(Astro)) og Icon fra "../../../src/components/Icon.astro". Intet andet.
- Tekst skrives med {…} (escapes af sig selv). Aldrig set:html, innerHTML eller lignende.
- Styling i en <style>-blok i filen (scoped). Brug motorens CSS-variabler: var(--accent) (knapper og fremhævning) med var(--accent-ink) som tekst på den, var(--ink), var(--text), var(--muted), var(--line), var(--bg), var(--surface), var(--soft), var(--dark), var(--r-card) (hjørner), var(--font-b) og var(--font-h).
- Interaktion i en almindelig <script>-blok (den bundtes, så sidens sikkerhedspolitik dækker den), med addEventListener. Ingen on…-attributter.
- Må ikke: hente eller sende noget over nettet, bruge cookies eller lagring, læse miljø eller hemmeligheder, have formularer (brug motorens), indlejre andre sider, have adresser udefra i koden (de kommer ind via data), eller sende den besøgende videre fra kode.
- Mobil først: virker fra 360 px bredde, knapper mindst 44 px høje, brødtekst mindst 16 px, intet bredere end skærmen.
- Tilgængelig: rigtige knapper (<button>), labels, synligt fokus, god kontrast.`;
