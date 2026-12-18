import type { Area, Severity } from "@/lib/seo-audit/checks";

/** The words for the analysis - shared by the report page, the PDF and /kunde (no server imports, so client code can use it too). */
export const AREA_NAMES: Record<Area, string> = { seo: "SEO", geo: "AI-synlighed", tech: "Teknik", content: "Indhold", shop: "Webshop" };
/** Recommendations can also be about how the site is to use (navigation, mobile, the way to buy). */
export const REC_AREA_NAMES: Record<Area | "ux", string> = { ...AREA_NAMES, ux: "Brugervenlighed" };
export const SEVERITY_NAMES: Record<Severity, string> = { high: "Vigtigt", medium: "Bør rettes", low: "Lille ting" };
export const PRIORITY_NAMES: Record<1 | 2 | 3, string> = { 1: "Gør det nu", 2: "Snart", 3: "Når der er tid" };
export const scoreTone = (n: number) => (n >= 80 ? "good" : n >= 55 ? "ok" : "bad");

type Placed = { position: number | null; checked?: "google" | "estimate" | "failed"; depth?: number; labs?: number | null; above?: unknown[] };

/**
 * A live lookup that contradicts itself is not trusted: "not in the list" while Google's own data puts the site on
 * page 1, or while nobody at all came out as above it (the list didn't really come back), is never shown as "Ikke i
 * top N". The first shows Google's data as an estimate, the second "Kunne ikke tjekkes". Also mends analyses made
 * before this check.
 */
export function settled<W extends Placed>(w: W): W {
  if (w.checked !== undefined && w.checked !== "google") return w;
  if (w.position != null) return w;
  if (w.labs != null && w.labs <= 10) return { ...w, position: w.labs, checked: "estimate" };
  if (Array.isArray(w.above) && w.above.length === 0) return { ...w, checked: "failed" };
  return w;
}

/** A word's place on Google, as shown everywhere: measured, Google's own estimate, or not checked. */
export function wordPlace(word: Placed): { text: string; tone: "good" | "ok" | "bad" | "none" } {
  const w = settled(word);
  if (w.checked === "failed") return { text: "Kunne ikke tjekkes", tone: "none" };
  if (w.position == null) return { text: `Ikke i top ${w.depth ?? 20}`, tone: "bad" };
  const tone = w.position <= 3 ? "good" : w.position <= 10 ? "ok" : "bad";
  return { text: w.checked === "estimate" ? `Ca. nr. ${w.position} (skøn)` : `Nr. ${w.position}`, tone };
}
