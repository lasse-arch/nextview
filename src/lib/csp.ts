/*
 * Arpo's Content-Security-Policy: which scripts, frames and connections a
 * page may use - so if foreign code ever got onto a page, the browser refuses
 * to run it or send data anywhere it shouldn't.
 *
 * Two layers:
 *  - ENFORCED on every answer (next.config.ts): no plugins (<object>/<embed>)
 *    and no <base> pointing elsewhere. Nothing of ours uses either.
 *  - The full policy below on Arpo, /kunde and /login (src/proxy.ts), with a
 *    new nonce for every request: only Next's own scripts carry it. It runs
 *    as Report-Only first - nothing is blocked, the browsers report what
 *    would have been (/api/csp-report, shown on Health). When Health has been
 *    quiet for a while, ENFORCE is switched on and it blocks for real.
 *
 * A new outside service in Arpo (a script, an API called from the browser,
 * an embed) needs its address here.
 */

/** Switch to true once Health shows no reports from normal use - then the policy blocks instead of reporting. */
export const ENFORCE = false;

/** Paths that get the full policy. */
export const cspCovers = (pathname: string) => /^\/(arpo|kunde|login)(\/|$)/.test(pathname);

export function arpoCsp(nonce: string): string {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    // 'strict-dynamic': scripts loaded by a trusted (nonced) script are trusted too; nothing else runs.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "media-src 'self' blob: https:",
    `connect-src 'self' https://*.matterport.com https://*.vercel-storage.com https://vercel.com https://*.nextview360.dk${dev ? " ws:" : ""}`,
    // Tours in the editor show the customer's own pages, Matterport, YouTube and Vimeo.
    "frame-src 'self' https:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    "report-uri /api/csp-report",
    "report-to csp",
  ].join("; ");
}

// The part enforced everywhere already lives in next.config.ts: "object-src 'none'; base-uri 'self'".
