import type { TourConfig } from "./types";

/**
 * A link to the customer's own pages (booking, order, contact form) carries
 * where the visitor came from - utm_source=nextview360 - so the customer's own
 * analytics and booking system can count the bookings the tour brought.
 * Maps, social media and our own links are left as they are.
 */
/**
 * The ad the visitor came in from (an ad campaign's link straight into the tour:
 * ?utm_source=google&utm_medium=cpc&utm_campaign=<the campaign's tag>). Kept in
 * memory only, for this page. The customer's links then carry the ad's own tags
 * instead of ours, so a lead or booking on the customer's site is counted under
 * the campaign that paid for the visit (Arpo's Annoncer) - not just "the tour".
 */
export const adVisit = { source: "", medium: "", campaign: "" };

const TAG = /^[a-z0-9][a-z0-9_.-]{0,59}$/;

/** Reads an ad's tags from the tour's address - only tidy values (letters, digits, - _ .), the rest is ignored. */
export function rememberAd(search: string): string {
  const q = new URLSearchParams(search);
  const v = (k: string) => (q.get(k) ?? "").trim().toLowerCase();
  const [source, medium, campaign] = [v("utm_source"), v("utm_medium"), v("utm_campaign")];
  if (!TAG.test(campaign) || !TAG.test(source) || source === "nextview360") return "";
  Object.assign(adVisit, { source, medium: TAG.test(medium) ? medium : "", campaign });
  return campaign;
}

export function tagged(T: TourConfig, href: string): string {
  if (T.utm === false || !/^https?:\/\//i.test(href)) return href;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  if (/(^|\.)(nextview360\.dk|google\.[a-z.]+|goo\.gl|instagram\.com|facebook\.com|youtube\.com|drive\.google\.com)$/.test(url.hostname) || url.searchParams.has("utm_source")) return href;
  if (adVisit.campaign) {
    url.searchParams.set("utm_source", adVisit.source);
    if (adVisit.medium) url.searchParams.set("utm_medium", adVisit.medium);
    url.searchParams.set("utm_campaign", adVisit.campaign);
    url.searchParams.set("utm_content", "virtuel-tour");
    return url.toString();
  }
  url.searchParams.set("utm_source", "nextview360");
  url.searchParams.set("utm_medium", "virtuel-tour");
  url.searchParams.set("utm_campaign", T.slug);
  return url.toString();
}
