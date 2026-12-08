import "server-only";

/*
 * Cloudflare Turnstile: the quiet human check on the forms of the sites we host (and nextview360.dk). The public site
 * key goes into the published pages (TURNSTILE_SITE_KEY); the secret (TURNSTILE_SECRET_KEY) only lives in Vercel and is
 * only sent to Cloudflare's own check. Nothing here is on until both are set.
 *
 * Sites published before the check existed send no answer. So a missing answer is let through (the other guards -
 * the hidden field, the limits per address and per site - still apply) until TURNSTILE_ENFORCE=1, which is meant to be
 * set once every site has been published again. A wrong or reused answer is always turned away.
 */

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** The public site key for the pages, or undefined while the check isn't set up. */
export function turnstileSiteKey(): string | undefined {
  const key = process.env.TURNSTILE_SITE_KEY?.trim();
  return key && process.env.TURNSTILE_SECRET_KEY ? key : undefined;
}

export type HumanCheck = "ok" | "off" | "missing" | "failed";

/** Checks a form's Turnstile answer with Cloudflare. "missing" and "failed" mean the message should not be taken. */
export async function checkHuman(answer: unknown, ip: string): Promise<HumanCheck> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return "off";
  const token = typeof answer === "string" ? answer.trim().slice(0, 2048) : "";
  if (!token) return process.env.TURNSTILE_ENFORCE === "1" ? "missing" : "ok";
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip && ip !== "ukendt") body.set("remoteip", ip);
    const res = await fetch(VERIFY, { method: "POST", body, signal: AbortSignal.timeout(6000) });
    const json = (await res.json().catch(() => ({}))) as { success?: boolean };
    return json.success === true ? "ok" : "failed";
  } catch {
    // Cloudflare can't be reached: the message is still taken (the other guards apply) rather than lost.
    return "ok";
  }
}

/** The visitor's words when the check stops a message. */
export const HUMAN_CHECK_ERROR = "Vi kunne ikke bekræfte, at du ikke er en robot. Prøv igen, eller ring eller skriv i stedet.";
