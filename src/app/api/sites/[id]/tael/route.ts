import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { allowedOrigin, siteOrigins, type KnownPage } from "@/lib/sites/origins";

export const runtime = "nodejs";

/*
 * Cookieless counting from a published site (site-engine/src/scripts/site.ts):
 * a page view, a link or button used, a form sent, and on leaving how far down
 * the page got and which blocks were on the screen. Only totals per page, day
 * and thing are kept - no cookie, no address, no id, no time of day, nothing
 * that points to a person. Public by necessity, so nothing is taken on trust:
 * only from the site's own addresses, only its own pages, only block numbers
 * the page has and button texts that are on it (anything else counts as
 * "andet"), and a limit per address.
 */

type Hit = { kind: string; key: string };

/** What a beacon may count, checked against the live version of the page. */
function hitsOf(body: Record<string, unknown>, page: KnownPage, shared: Set<string>): Hit[] | null {
  const block = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < page.blocks.length ? String(v) : null);
  switch (body.e) {
    case undefined:
      return [];
    case "k": {
      const where = block(body.b) ?? (["top", "bund", "fast"].includes(body.b as string) ? (body.b as string) : null);
      if (!where || typeof body.k !== "string") return null;
      const k = body.k.slice(0, 60);
      const known = k === "tel" || k === "mail" ? `:${k}` : page.labels.has(k) || shared.has(k) ? `:${k}` : ":andet";
      return [{ kind: "klik", key: `${where}${known}` }];
    }
    case "f": {
      const b = block(body.b);
      return b && ["contact", "signup"].includes(page.blocks[Number(b)]) ? [{ kind: "form", key: b }] : null;
    }
    case "s": {
      const seen = Array.isArray(body.b) ? [...new Set(body.b.map(block).filter((x): x is string => x !== null))].slice(0, 30) : [];
      const depth = [25, 50, 75, 100].includes(body.d as number) ? [{ kind: "dybde", key: String(body.d) }] : [];
      return [...seen.map((key) => ({ kind: "set", key })), ...depth];
    }
    default:
      return null;
  }
}

async function add<T>(upsert: () => Promise<T>, update: () => Promise<T>) {
  // Two first counts of the day at the same moment: the other made the row - add to it.
  await upsert().catch(async (err: unknown) => {
    if ((err as { code?: string }).code !== "P2002") throw err;
    await update();
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await siteOrigins((await params).id);
  // A beacon is a "simple" request (no preflight), so the browser sends Origin - checked here instead of by CORS.
  if (!site || !allowedOrigin(request.headers.get("origin"), site.origins)) return new Response(null, { status: 403 });
  if (tooManyFrom(request, "site-count", 90)) return new Response(null, { status: 429 });
  const raw = await request.text();
  if (raw.length > 800) return new Response(null, { status: 413 });
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return new Response(null, { status: 400 });
  }
  const path = typeof body.p === "string" ? body.p.replace(/\/+$/, "") || "/" : "";
  const day = new Date(new Date().toISOString().slice(0, 10));

  // The not-found page: which address was asked for (the 30-day watch after a move). Kept under the path "404",
  // one row per address and day - only an address that looks like one and isn't a page, and at most 300 a day.
  if (body.e === "404") {
    if (site.pages.has(path) || !/^\/[A-Za-z0-9\-._~%/]{0,199}$/.test(path)) return new Response(null, { status: 204 });
    const known = await prisma.siteDailyEvent.count({ where: { siteId: site.id, day, path: "404", kind: "mangler" } });
    const key = path.toLowerCase();
    const exists = known >= 300 ? await prisma.siteDailyEvent.findUnique({ where: { siteId_day_path_kind_key: { siteId: site.id, day, path: "404", kind: "mangler", key } }, select: { count: true } }) : true;
    const k = exists ? key : "andet";
    const where = { siteId_day_path_kind_key: { siteId: site.id, day, path: "404", kind: "mangler", key: k } };
    await add(
      () => prisma.siteDailyEvent.upsert({ where, create: { siteId: site.id, day, path: "404", kind: "mangler", key: k, count: 1 }, update: { count: { increment: 1 } } }),
      () => prisma.siteDailyEvent.update({ where, data: { count: { increment: 1 } } })
    );
    return new Response(null, { status: 204 });
  }

  const page = site.pages.get(path);
  if (!page) return new Response(null, { status: 204 });
  const hits = hitsOf(body, page, site.shared);
  if (!hits) return new Response(null, { status: 400 });

  if (body.e === undefined) {
    const where = { siteId_day_path: { siteId: site.id, day, path } };
    await add(
      () => prisma.siteDailyStat.upsert({ where, create: { siteId: site.id, day, path, views: 1 }, update: { views: { increment: 1 } } }),
      () => prisma.siteDailyStat.update({ where, data: { views: { increment: 1 } } })
    );
  }
  for (const { kind, key } of hits) {
    const where = { siteId_day_path_kind_key: { siteId: site.id, day, path, kind, key } };
    await add(
      () => prisma.siteDailyEvent.upsert({ where, create: { siteId: site.id, day, path, kind, key, count: 1 }, update: { count: { increment: 1 } } }),
      () => prisma.siteDailyEvent.update({ where, data: { count: { increment: 1 } } })
    );
  }
  return new Response(null, { status: 204 });
}
