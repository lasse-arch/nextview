import { channelOf, refHost, type Channel } from "./arrivals";

/*
 * Mini-CRM - the pure part: a message from a site's form is a lead with a
 * status, notes and where it came from. Shared by the form's endpoint
 * (api/sites/[id]/kontakt), the customer's page (/kunde, "Henvendelser") and
 * the Website-builder. The database side is leads-db.ts; the actions are
 * actions/site-leads.ts (team) and actions/site-leads-customer.ts (customer).
 */

export const LEAD_STATUSES = ["NEW", "CONTACTED", "OFFER", "WON", "LOST"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const isLeadStatus = (v: unknown): v is LeadStatus => typeof v === "string" && (LEAD_STATUSES as readonly string[]).includes(v);

export const LEAD_STATUS_NAMES: Record<"da" | "en", Record<LeadStatus, string>> = {
  da: { NEW: "Ny", CONTACTED: "Kontaktet", OFFER: "Tilbud sendt", WON: "Vundet", LOST: "Tabt" },
  en: { NEW: "New", CONTACTED: "Contacted", OFFER: "Offer sent", WON: "Won", LOST: "Lost" },
};

export type LeadSource = { channel: Channel | null; referrer: string | null; utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; utmTerm: string | null; adClick: boolean; landing: string | null };

const tag = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().replace(/[\u0000-\u001f]/g, "").slice(0, max) || null : null);
const path = (v: unknown) => {
  const p = tag(v, 300);
  return p && p.startsWith("/") && !p.startsWith("//") ? p : null;
};

/**
 * Where the visit came from, as the form sent it (`kilde` - see the engine's site.ts): untrusted, so every part is
 * cut to size and checked; the channel is worked out here, never taken from the browser.
 */
export function leadSourceOf(raw: unknown): LeadSource {
  const k = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const referrer = refHost(tag(k.r, 100) ?? "") || null;
  const s: LeadSource = {
    channel: null,
    referrer,
    utmSource: tag(k.us),
    utmMedium: tag(k.um),
    utmCampaign: tag(k.uc),
    utmTerm: tag(k.ut),
    adClick: k.ad === 1 || k.ad === true,
    landing: path(k.lp),
  };
  // Nothing at all known (an old page without `kilde`): no channel rather than a wrong "Direkte".
  if (raw && typeof raw === "object") s.channel = channelOf({ from: referrer ?? "", source: s.utmSource ?? undefined, medium: s.utmMedium ?? undefined, ad: s.adClick });
  return s;
}

export type LeadNoteView = { id: string; kind: "note" | "status"; text: string; byName: string | null; byTeam: boolean; at: string };
export type LeadView = {
  id: string;
  siteId: string;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  interest: string | null;
  message: string | null;
  page: string | null;
  status: LeadStatus;
  statusAt: string | null;
  source: LeadSource;
  notes: LeadNoteView[];
  at: string;
};

const CHANNEL_NAMES: Record<"da" | "en", Record<Channel, string>> = {
  da: { google: "Google-søgning", bing: "Bing og andre søgemaskiner", ai: "AI-assistent", social: "Sociale medier", mail: "E-mail og nyhedsbreve", annonce: "Annonce", henvisning: "En anden hjemmeside", direkte: "Direkte" },
  en: { google: "Google search", bing: "Bing and other search engines", ai: "AI assistant", social: "Social media", mail: "E-mail and newsletters", annonce: "Ad", henvisning: "Another website", direkte: "Direct" },
};

/** The source in a few words for the list, e.g. "Annonce: sommerkampagne" or "Google-søgning". */
export function sourceLine(s: LeadSource, lang: "da" | "en" = "da"): string | null {
  if (!s.channel) return null;
  const tour = s.utmSource === "nextview360";
  const name = tour ? (lang === "en" ? "The 360° tour" : "360°-touren") : CHANNEL_NAMES[lang][s.channel];
  const extra = s.utmCampaign ?? (!tour && (s.channel === "henvisning" || s.channel === "social" || s.channel === "ai") ? s.referrer : null);
  return extra ? `${name}: ${extra}` : name;
}

/** The source's details, label - value, for the open lead. */
export function sourceDetails(s: LeadSource, lang: "da" | "en" = "da"): [string, string][] {
  const da = lang === "da";
  const out: [string, string][] = [];
  if (s.channel) out.push([da ? "Kanal" : "Channel", s.utmSource === "nextview360" ? (da ? "360°-touren" : "The 360° tour") : CHANNEL_NAMES[lang][s.channel]]);
  if (s.referrer) out.push([da ? "Kom fra" : "Came from", s.referrer]);
  if (s.utmCampaign) out.push([da ? "Kampagne" : "Campaign", s.utmCampaign]);
  if (s.utmTerm) out.push([da ? "Søgeord" : "Keyword", s.utmTerm]);
  if (s.utmSource && s.utmSource !== "nextview360") out.push([da ? "Kilde" : "Source", [s.utmSource, s.utmMedium].filter(Boolean).join(" / ")]);
  if (s.landing) out.push([da ? "Første side" : "First page", s.landing]);
  return out;
}
