/*
 * Tilvalg: what a customer's website gets beyond the site itself - switched
 * on per site by the team in the Website-builder (actions/site-features.ts),
 * never by the customer. Not everyone needs them. Every place that offers a
 * tilvalg asks hasFeature on the server.
 */

export const FEATURES = [
  ["crm", "Mini-CRM", "Henvendelser fra formularerne med status, noter og hvor de kom fra. Kunden ser og retter dem i /kunde under Henvendelser."],
] as const;
export type FeatureId = (typeof FEATURES)[number][0];

export const isFeature = (v: unknown): v is FeatureId => typeof v === "string" && FEATURES.some(([k]) => k === v);
export const hasFeature = (site: { features: string[] } | null | undefined, f: FeatureId) => Boolean(site?.features.includes(f));
