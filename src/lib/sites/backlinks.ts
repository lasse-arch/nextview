/*
 * Backlinks for a customer's site (Website-builderen, Google og måling): nextviewAI searches the web for places that
 * could link to the customer - directories, the branch's associations, local sites, partners and suppliers, local
 * press - and writes, for each, why it is worth it, how to get the link and a short message to ask with. Every
 * suggestion's address is one it found on the web in that run (never made up); without one it says what to search
 * for instead. The team marks each as idé, kontaktet, har link or droppet, and "Tjek" looks at the page to see if the
 * link is there. Shared by the server (lib/actions/site-backlinks.ts) and the panel (hjemmesider/[id]/backlinks.tsx).
 */

export const BACKLINK_KINDS = ["Katalog", "Branche", "Lokalt", "Partner", "Presse", "Indhold"] as const;
export type BacklinkKind = (typeof BACKLINK_KINDS)[number];
export const BACKLINK_STATES = ["ide", "kontaktet", "har", "droppet"] as const;
export type BacklinkState = (typeof BACKLINK_STATES)[number];
export const STATE_LABEL: Record<BacklinkState, string> = { ide: "Idé", kontaktet: "Kontaktet", har: "Har link", droppet: "Droppet" };

export type Backlink = {
  id: string;
  /** The site that could link (its name). */
  name: string;
  /** Its page, as found on the web in the run that suggested it - or none, then `search` says what to look for. */
  url?: string;
  search?: string;
  kind: BacklinkKind;
  /** 1 = an afternoon's work, 2 = takes a mail or two, 3 = takes a relationship or content. */
  effort: 1 | 2 | 3;
  why: string;
  how: string;
  /** A short message to ask with (the team reads and adjusts it before sending). */
  ask?: string;
  state: BacklinkState;
  /** The last "Tjek": when, and whether a link to the customer's domain was on the page. */
  checkedAt?: string;
  found?: boolean;
};

export type BacklinkPlan = { at: string; domain: string; tips: string[]; items: Backlink[] };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function isBacklinkPlan(v: unknown): v is BacklinkPlan {
  return !!v && typeof v === "object" && Array.isArray((v as BacklinkPlan).items) && Array.isArray((v as BacklinkPlan).tips);
}

/**
 * nextviewAI's answer (a JSON object, maybe in a code fence) to suggestions - only addresses in `found` (the pages it
 * searched or fetched) are kept as links; any other address becomes a search. Bad entries are dropped.
 */
export function parseBacklinks(text: string, found: Set<string>): { tips: string[]; items: Omit<Backlink, "id" | "state">[] } | null {
  const raw = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;
  const o = j as { tips?: unknown; links?: unknown };
  const tips = Array.isArray(o.tips) ? o.tips.map((t) => str(t, 300)).filter(Boolean).slice(0, 8) : [];
  const norm = (u: string) => u.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
  const known = new Set([...found].map(norm));
  const items = (Array.isArray(o.links) ? o.links : []).slice(0, 25).flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const l = x as Record<string, unknown>;
    const name = str(l.name, 120);
    const why = str(l.why, 400);
    const how = str(l.how, 500);
    if (!name || !why || !how) return [];
    const kind = (BACKLINK_KINDS as readonly string[]).includes(l.kind as string) ? (l.kind as BacklinkKind) : "Lokalt";
    const effort: 1 | 2 | 3 = l.effort === 1 || l.effort === 2 || l.effort === 3 ? l.effort : 2;
    const url = str(l.url, 400);
    const real = /^https?:\/\//i.test(url) && known.has(norm(url)) ? url : undefined;
    const search = str(l.search, 160) || (real ? undefined : name);
    const ask = str(l.ask, 1200) || undefined;
    return [{ name, ...(real ? { url: real } : { search }), kind, effort, why, how, ...(ask ? { ask } : {}) }];
  });
  return { tips, items };
}

/** Whether a page's HTML has a link to the domain (or a subdomain of it). */
export function linksTo(html: string, domain: string): boolean {
  const d = domain.toLowerCase().replace(/^www\./, "").replace(/\./g, "\\.");
  return new RegExp(`href\\s*=\\s*["']?(?:https?:)?//(?:[a-z0-9-]+\\.)*${d}(?:[/:"'?#\\s>]|$)`, "i").test(html);
}
