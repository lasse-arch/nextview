import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { allowedOrigin, siteOrigins } from "@/lib/sites/origins";

export const runtime = "nodejs";

/*
 * The consent log from a published site (site-engine/src/scripts/site.ts): each "Ja tak" or "Nej tak" in the cookie
 * banner, with the random id the visitor's browser made and keeps with the choice. Kept as the proof of what the
 * visitor agreed to and when (the services of the live version, and its number). Nothing about the visitor: no IP
 * address, no browser, no page. Public by necessity, so only from the site's own addresses, only a well-formed answer,
 * only when the site has a banner, and a limit per address.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await siteOrigins((await params).id);
  // A beacon is a "simple" request (no preflight), so the browser sends Origin - checked here instead of by CORS.
  if (!site || !allowedOrigin(request.headers.get("origin"), site.origins)) return new Response(null, { status: 403 });
  if (tooManyFrom(request, "site-consent", 20)) return new Response(null, { status: 429 });
  const raw = await request.text();
  if (raw.length > 300) return new Response(null, { status: 413 });
  let body: { c?: unknown; id?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!["ja", "nej", "statistik", "marketing"].includes(String(body?.c)) || typeof body.id !== "string" || !UUID.test(body.id)) return new Response(null, { status: 400 });
  // No banner on the live version (no services): nothing was asked, so nothing to log.
  if (!site.services.length) return new Response(null, { status: 204 });
  await prisma.siteConsent.create({ data: { siteId: site.id, consentId: body.id, choice: String(body.c), services: site.services, siteVersion: site.version } });
  return new Response(null, { status: 204 });
}
