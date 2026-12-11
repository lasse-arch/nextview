/*
 * Machines that open a tour without a person behind them: search engines, link previews (Facebook, WhatsApp, Slack
 * …), the ad networks' review of ads, uptime checks and automated browsers (ours included). They are left out of the
 * tours' numbers - both in the browser (the engine sends nothing) and when the events arrive.
 * Used in the browser and on the server - no imports.
 */

// Only names of fetchers, never of apps people browse in (LinkedIn's or Pinterest's own browser are people).
const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|statuscake|prerender|phantomjs|puppeteer|playwright|selenium|facebookexternalhit|facebookcatalog|meta-external|embedly|whatsapp\/|skypeuripreview|bingpreview|google-|googleother|adsbot|mediapartners|apis-google|feedfetcher|python|curl\/|wget|go-http|java\/|okhttp|axios|node-fetch|httpclient/i;

/** A user agent that belongs to a machine, not a person's browser. */
export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !ua || BOT_UA.test(ua);
}

/** In the browser: this page is being driven by a machine (an automated browser or a known bot). */
export function isAutomatedBrowser(): boolean {
  try {
    return Boolean(navigator.webdriver) || isBotUserAgent(navigator.userAgent);
  } catch {
    return false;
  }
}
