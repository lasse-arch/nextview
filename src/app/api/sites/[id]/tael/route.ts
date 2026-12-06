import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { allowedOrigin, siteOrigins } from "@/lib/sites/origins";

export const runtime = "nodejs";

/*
 * Cookieless counting from a published site (the engine sends one beacon per
 * page view): only the page and the day are kept, added to a total - no
 * cookie, no address, no id, nothing that points to a person. Public by
 * necessity: only from the site's own addresses, only its own pages, and a
 * limit per address.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await siteOrigins((await params).id);
  // A beacon is a "simple" request (no preflight), so the browser sends Origin - checked here instead of by CORS.
  if (!site || !allowedOrigin(request.headers.get("origin"), site.origins)) return new Response(null, { status: 403 });
  if (tooManyFrom(request, "site-count", 60)) return new Response(null, { status: 429 });
  const raw = await request.text();
  if (raw.length > 500) return new Response(null, { status: 413 });
  let path = "";
  try {
    const p = (JSON.parse(raw) as { p?: unknown }).p;
    path = typeof p === "string" ? p.replace(/\/+$/, "") || "/" : "";
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!site.paths.has(path)) return new Response(null, { status: 204 });
  const day = new Date(new Date().toISOString().slice(0, 10));
  const where = { siteId_day_path: { siteId: site.id, day, path } };
  await prisma.siteDailyStat.upsert({ where, create: { siteId: site.id, day, path, views: 1 }, update: { views: { increment: 1 } } }).catch(async (err: unknown) => {
    // Two first views of the day at the same moment: the other made the row - add to it.
    if ((err as { code?: string }).code !== "P2002") throw err;
    await prisma.siteDailyStat.update({ where, data: { views: { increment: 1 } } });
  });
  return new Response(null, { status: 204 });
}
