import type { SiteBlock, SiteContent, SitePage } from "./content";
import type { Campaign } from "./strategy";

/*
 * Landingssidetjekket i Annoncer: the page a campaign sends to, held up against the ad playbook's landing page rules
 * (lib/sites/ad-playbook.ts) - the ad's promise repeated at the top, the action visible at once and again further
 * down, a short form ("Bliv ringet op"), proof, no menu, nothing heavy first. Plain rules on the content, no AI, so it runs
 * as the team edits. "warn" is a thing to fix before money goes on the ads; "ok" is in place.
 */

export type LandingFinding = { ok: boolean; text: string };

const STOP = new Set(["og", "i", "på", "til", "med", "for", "af", "en", "et", "den", "det", "de", "du", "der", "som", "er", "at", "om", "din", "dit", "dine", "vores", "jeres", "fra", "nu", "her", "kan", "vi", "har", "så"]);
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-zæøå0-9]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));

const str = (v: unknown) => (typeof v === "string" ? v : "");
const ACTION_BLOCKS = new Set(["contact", "visit", "booking", "cta", "signup"]);
const PROOF_BLOCKS = new Set(["facts", "reviews", "logos"]);

export const pagePath = (p: SitePage) => (p.slug ? `/${p.slug}` : "/");

export function checkLanding(content: SiteContent, c: Campaign): LandingFinding[] {
  const page = content.pages.find((p) => pagePath(p) === c.page);
  if (!page) return [{ ok: false, text: `Siden ${c.page} findes ikke længere. Vælg en anden, eller byg landingssiden.` }];
  const out: LandingFinding[] = [];
  const blocks = page.blocks as (SiteBlock & Record<string, unknown>)[];
  const first = blocks[0];

  if (c.page === "/") out.push({ ok: false, text: "Annoncen sender til forsiden. En side skrevet til kampagnen fortsætter annoncens løfte og giver flere henvendelser." });

  // The ad's promise at the top: the opening's heading and lead share words with the ad's headlines.
  const top = new Set(words(`${str(first?.title)} ${str(first?.lead)} ${str(first?.intro)} ${str(first?.eyebrow)}`));
  const heads = c.headlines.filter(Boolean);
  if (heads.length) {
    const shared = [...new Set(heads.flatMap(words))].filter((w) => top.has(w));
    out.push(shared.length ? { ok: true, text: `Toppen gentager annoncens ord (${shared.slice(0, 3).join(", ")}).` } : { ok: false, text: "Toppen af siden bruger ikke annoncens ord. Overskriften skal gentage løftet fra annoncen." });
  }

  const firstActions = Array.isArray(first?.actions) ? (first.actions as { label?: string; href?: string }[]).filter((a) => a?.label && a?.href) : [];
  // "Bliv ringet op" in the opening (variant lead) is the action itself.
  const firstForm = Boolean(first?.callback);
  out.push(first?.type === "hero" && (firstActions.length || firstForm) ? { ok: true, text: firstForm ? "\"Bliv ringet op\" kan ses med det samme." : "Handlingen kan ses med det samme." } : { ok: false, text: "Der er ingen knap i toppen af siden. Hovedhandlingen skal kunne ses uden at scrolle på mobil." });

  const later = blocks.slice(1).some((b) => ACTION_BLOCKS.has(b.type));
  out.push(later ? { ok: true, text: "Handlingen kommer igen længere nede." } : { ok: false, text: "Handlingen kommer ikke igen længere nede (formular, booking eller en opfordring)." });

  const form = blocks.find((b) => b.type === "contact");
  if (form) {
    const n = form.variant === "callback" ? 2 : 2 + (Array.isArray(form.fields) ? form.fields.length : 0) + (form.askRole ? 1 : 0) + (Array.isArray(form.interests) && form.interests.length ? 1 : 0);
    out.push(n <= 4 ? { ok: true, text: `Formularen er kort (${n} felter).` } : { ok: false, text: `Formularen beder om ${n} ting. Kun det nødvendige: navn, telefon eller e-mail og højst ét spørgsmål.` });
  }

  out.push(blocks.some((b) => PROOF_BLOCKS.has(b.type)) ? { ok: true, text: "Der er bevis på siden (tal, udtalelser eller kunder)." } : { ok: false, text: "Der er intet bevis på siden: tal, udtalelser eller kendte kunder (kun rigtige)." });

  if (first?.type === "video") out.push({ ok: false, text: "Siden starter med en video. Det gør den tung på mobil. Start med løftet og knappen." });
  if (blocks.length > 10) out.push({ ok: false, text: `Siden har ${blocks.length} afsnit. En landingsside virker bedst kort og fokuseret.` });
  if (c.page !== "/" && page.noindex && !page.bare) out.push({ ok: false, text: "Kampagnesiden har menuen øverst. Slå \"Landingsside uden menu\" til under Struktur, så de bliver på siden." });
  if (c.page !== "/" && page.noindex && page.nav) out.push({ ok: false, text: "Kampagnesiden står i menuen. Tag den ud, så den kan skrives præcist til annoncen." });
  return out;
}

/** Words that say where or how an ad runs, never what the page is about: they don't belong in the page's address. */
const NOT_IN_ADDRESS = new Set(["meta", "facebook", "fb", "instagram", "ig", "google", "linkedin", "tiktok", "youtube", "ads", "annonce", "annoncer", "kampagne", "video", "herovideo", "film", "reel", "reels", "story", "karrusel", "billede", "nye", "folk", "varme", "retargeting", "genmoed", "kold", "kolde", "trin", "test"]);

/**
 * A short address for a campaign's landing page from its name, when nextviewAI hasn't given one: the words a visitor
 * would recognise, without the channel, the stage or the format ("Efterskoler meta nye folk herovideo" -> "efterskoler").
 */
export function addressOf(name: string): string {
  const parts = name
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !NOT_IN_ADDRESS.has(w));
  return parts.slice(0, 4).join("-").slice(0, 50);
}
