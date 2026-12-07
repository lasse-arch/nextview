/*
 * Tilvalg: what a customer's website gets beyond the site itself - switched
 * on per site by the team in the Website-builder (actions/site-features.ts),
 * never by the customer. Not everyone needs them. Every place that offers a
 * tilvalg asks hasFeature on the server.
 */

export const FEATURES = [
  ["crm", "Mini-CRM", "Henvendelser fra formularerne med status, noter og hvor de kom fra. Kunden ser og retter dem i /kunde under Henvendelser."],
  ["besoeg", "Ønsk et besøg", "Kræver Mini-CRM. Blokken Ønsk et besøg på siden, en tid bekræftes med ét klik i Henvendelser, og familien får bekræftelse, påmindelse dagen før og tak med touren (når mails er slået til). Kunden retter selv teksterne i /kunde under Mails."],
  ["efterskole", "Efterskole-CRM", "Kræver Mini-CRM. Trinene Henvendelse, Besøg aftalt, Har været på besøg, Venteliste og Indskrevet, med linje, skoleår, hvem der skriver (forælder, den unge, UU-vejleder, kommune), opfølgning og venteliste pr. skoleår."],
  ["hjaelper", "Hjælper på siden", "En lille Spørg-knap nederst på siden. Besøgende får svar ud fra sidens egne sider (Claude hos Anthropic). Samtalen gemmes ikke, og privatlivspolitikken siger det. Højst 300 spørgsmål om dagen."],
] as const;
export type FeatureId = (typeof FEATURES)[number][0];

export const isFeature = (v: unknown): v is FeatureId => typeof v === "string" && FEATURES.some(([k]) => k === v);
export const hasFeature = (site: { features: string[] } | null | undefined, f: FeatureId) => Boolean(site?.features.includes(f));

/** The flow of a site's leads (lib/sites/leads.ts). */
export const leadFlowOf = (site: { features: string[] }) => (site.features.includes("efterskole") ? ("efterskole" as const) : ("standard" as const));
