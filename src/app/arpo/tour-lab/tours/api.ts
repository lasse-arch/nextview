/*
 * Where the tour reaches Arpo (measurement, live units, feedback). In Arpo and
 * on /t/<slug> that's the same address ("/api/…"). A tour published as plain
 * files (Cloudflare, tour.nextview360.dk) is told Arpo's address by its page
 * (window.__TOUR_API__) - and keeps running if Arpo doesn't answer.
 */
const base = () => (typeof window !== "undefined" && (window as { __TOUR_API__?: string }).__TOUR_API__) || "";

export const apiUrl = (path: string) => `${base()}${path}`;

/*
 * Kundegennemsyn (/p/<token>): the tour isn't published yet, so what it fetches from Arpo (ledige pladser, datoer, hold)
 * would be refused. The review link's token goes along as a header (never in an address, which ends up in logs), and
 * Arpo lets that one tour through (lib/review-tokens.ts reviewSeesTour).
 */
let reviewToken: string | undefined;
export function setReviewToken(token: string | undefined) {
  reviewToken = token;
}
/** The fetch options for Arpo's read-only tour endpoints: the review token when the tour is being reviewed. */
export const apiInit = (): RequestInit | undefined => (reviewToken ? { headers: { "x-review-token": reviewToken } } : undefined);
/** True for a tour published as plain files - one that must fetch what a server would otherwise have given it. */
export const isStaticTour = () => Boolean(base());
