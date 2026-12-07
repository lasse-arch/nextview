/*
 * Where a visit came from, where it was seen from and on what - counted
 * without cookies (api/sites/[id]/tael). Only the first page view of a visit
 * is counted here (the page before was not on the site), and only as totals
 * per page and day: a channel, the other site's name, the kind of device and
 * the country. Nothing is kept that could recognise a visitor again.
 */

export const CHANNELS = ["google", "bing", "ai", "social", "mail", "annonce", "henvisning", "direkte"] as const;
export type Channel = (typeof CHANNELS)[number];

const AI = /(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com|meta\.ai|grok\.com|deepseek\.com|mistral\.ai)$/;
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|linkedin\.com|lnkd\.in|tiktok\.com|x\.com|twitter\.com|t\.co|pinterest\.[a-z.]+|youtube\.com|snapchat\.com|threads\.net|reddit\.com)$/;
const MAIL = /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com|webmail\.[a-z.]+)$/;
const GOOGLE = /(^|\.)google\.[a-z.]+$/;
const BING = /(^|\.)(bing\.com|duckduckgo\.com|ecosia\.org|yahoo\.com|search\.brave\.com)$/;

/** The channel of a visit: campaign tags first (they say what the link was), then the site it came from. */
export function channelOf(a: { from: string; source?: string; medium?: string; ad?: boolean }): Channel {
  const m = (a.medium ?? "").toLowerCase();
  const s = (a.source ?? "").toLowerCase();
  const host = a.from.toLowerCase().replace(/^www\./, "");
  if (a.ad || /^(cpc|ppc|paid|paidsearch|paid_social|paidsocial|display|cpm|ads?)$/.test(m)) return "annonce";
  if (/^(e-?mail|newsletter|nyhedsbrev)$/.test(m) || /^(e-?mail|newsletter|nyhedsbrev|mailchimp|klaviyo)$/.test(s)) return "mail";
  if (/^(social|social-?media|some)$/.test(m) || /^(facebook|fb|instagram|ig|linkedin|tiktok|twitter|x|pinterest|youtube)$/.test(s)) return "social";
  if (/^(chatgpt\.com|chatgpt|openai|perplexity|claude|gemini|copilot)$/.test(s)) return "ai";
  if (!host) return s ? "henvisning" : "direkte";
  if (AI.test(host)) return "ai";
  if (GOOGLE.test(host)) return "google";
  if (BING.test(host)) return "bing";
  if (SOCIAL.test(host)) return "social";
  if (MAIL.test(host)) return "mail";
  return "henvisning";
}

export const DEVICES = ["mobil", "tablet", "computer"] as const;
export type Device = (typeof DEVICES)[number];

/** Phone, tablet or computer, from the browser's own description (not kept). */
export function deviceOf(ua: string): Device {
  if (/iPad|Tablet|PlayBook|Silk|Kindle|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android|Windows Phone|Opera Mini/i.test(ua)) return "mobil";
  return "computer";
}

/** A country code as Vercel gives it ("DK"), or "andet". */
export function countryOf(code: string | null): string {
  return code && /^[A-Z]{2}$/.test(code) ? code : "andet";
}

/** The other site's name as it is kept: lower case without www., or "" when there was none. */
export function refHost(from: string): string {
  const h = from.toLowerCase().replace(/^www\./, "");
  return /^[a-z0-9.-]{1,100}$/.test(h) ? h : "";
}
