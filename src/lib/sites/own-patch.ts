/*
 * Changes to nextview360.dk's content made in development, offered in the Website-builder as a new version laid on
 * top of the content as it is now (the draft, if there is one) - so what the team has written in Arpo stays. Each has
 * a tag; a version saved from it carries the tag in its note, so it is offered once. Plain functions on the content
 * (no database), so the engine's own file can be brought along the same way.
 */

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);

export type OwnPatch = { tag: string; title: string; changes: string[]; apply: (content: Json) => Json };

/** A heading without the full stop at the end (not "..." and not "?"/"!"), with any *emphasis* kept. */
const noStop = (t: unknown) => (typeof t === "string" ? t.replace(/(?<!\.)\.(\*?)\s*$/, "$1").trimEnd() : t);
const PRICES = /^\/priser\/?$/;

/** The approved front page (December 2026): the logo band, the bands, no small lines, no price page. */
const frontPage2026: OwnPatch = {
  tag: "forside-2026-12",
  title: "Den nye forside",
  changes: [
    "Overskrifterne uden punktum (sloganet øverst beholder sit)",
    "Teksten under overskriften i toppen og under filmen fjernes, og de små linjer og indledninger under overskrifterne",
    "Kundebåndet bliver logobåndet, som I vælger logoerne til i blokken",
    "Holdet kommer før spørgsmålene",
    "\"Skal vi tage en uforpligtende snak?\" og kontaktformularen fjernes fra forsiden",
    "Siden Priser slettes, linket i bunden fjernes, og /priser sender videre til forsiden",
  ],
  apply(input) {
    const c = structuredClone(input) as Json;
    const pages = Array.isArray(c.pages) ? (c.pages as Json[]) : [];
    const home = pages.find((p) => p.slug === "");
    if (home && Array.isArray(home.blocks)) {
      let blocks = (home.blocks as Json[]).filter((b) => b.type !== "cta" && b.type !== "contact");
      blocks = blocks.map((b) => {
        const out: Json = { ...b };
        delete out.eyebrow;
        if (b.type === "hero") {
          delete out.lead;
          if (b.variant === "showcase") delete out.note;
          return out;
        }
        if (b.type === "section" && b.template === "customers") {
          delete out.title;
          out.variant = "logos";
          return out;
        }
        if (b.type === "section" && b.template === "teamIntro") return { ...out, title: noStop(b.title) };
        delete out.lead;
        out.title = noStop(b.title);
        if (b.type === "section" && b.template === "branchTabs" && typeof out.title === "string") out.title = out.title.replace(/^(Én tour)[.,]\s*Bygget til jeres hverdag$/i, "$1 *bygget til jeres hverdag*");
        return out;
      });
      // The team before the questions.
      const team = blocks.findIndex((b) => b.type === "section" && b.template === "teamIntro");
      const faq = blocks.findIndex((b) => b.type === "faq");
      if (team > faq && faq >= 0) blocks.splice(faq, 0, ...blocks.splice(team, 1));
      home.blocks = blocks;
    }
    // No price page: gone, its links gone, and the old address leads to the front page.
    c.pages = pages.filter((p) => !(typeof p.slug === "string" && PRICES.test(`/${p.slug}`)));
    const strip = (v: unknown): unknown => {
      if (Array.isArray(v))
        return v
          .filter((x) => !(isObj(x) && typeof x.href === "string" && PRICES.test(x.href)) && !(typeof x === "string" && /^\/priser\s*\|/.test(x)))
          .map(strip);
      if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)]));
      return v;
    };
    const stripped = strip(c) as Json;
    const redirects = (Array.isArray(stripped.redirects) ? (stripped.redirects as Json[]) : []).map((r) => (typeof r.to === "string" && PRICES.test(r.to) ? { ...r, to: "/" } : r));
    if (!redirects.some((r) => typeof r.from === "string" && PRICES.test(r.from))) redirects.push({ from: "/priser", to: "/" });
    stripped.redirects = redirects;
    return stripped;
  },
};

/** Newest last. */
export const OWN_PATCHES: OwnPatch[] = [frontPage2026];

/** The note a version made from a patch gets (with the tag, so it isn't offered again). */
export const ownPatchNote = (tag: string) => `Indholdsrettelse fra udviklingen (${tag})`;
