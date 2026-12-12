import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { channelOf, countryOf, deviceOf, refHost } from "@/lib/sites/arrivals";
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
 * "andet"), and a limit per address. The first view of a visit also counts
 * its channel, the other site's name, the kind of device and the country -
 * as totals, never anything that could know the visitor again. Times (on the
 * page, in a tour, of a film) are kept only as rough steps (0-10 s, 10-30 s ...),
 * and pages per visit come from the totals: views against first views.
 */

type Hit = { kind: string; key: string };

/** Seconds as a rough step - all that is kept of a time. */
const step = (s: number) => (s < 10 ? "0-10" : s < 30 ? "10-30" : s < 60 ? "30-60" : s < 180 ? "60-180" : s < 600 ? "180-600" : "600+");
const seconds = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 86_400 ? v : null);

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
      // The landing page's "Bliv ringet op" in the opening and in the tour layer are forms too.
      return b && ["contact", "signup", "hero", "tours"].includes(page.blocks[Number(b)]) ? [{ kind: "form", key: b }] : null;
    }
    case "q": {
      // A quiz answered (a quiz landing page): counted per block, like a form.
      const b = block(body.b);
      return b && page.blocks[Number(b)] === "quiz" ? [{ kind: "quiz", key: b }] : null;
    }
    case "t": {
      // A tour opened in a layer (which one, by its place in the list), or closed after about how long - in rough
      // steps only. The landing page's laptops (block "tours", the time as one total) and "Vores arbejde" (section
      // workAll, the time per place, so it shows which customers' tours are looked at the longest).
      const b = block(body.b);
      const i = body.i;
      if (!b || !Number.isInteger(i) || (i as number) < 0) return null;
      const type = page.blocks[Number(b)];
      const work = type === "section:workAll";
      if (!(type === "tours" && (i as number) <= 9) && !(work && (i as number) < page.items[Number(b)])) return null;
      if (body.a === "o") return [{ kind: "tour", key: `${b}:${i}` }];
      // "Vores arbejde": a talk-to-us button under the tour (Bliv ringet op, Ring, Skriv), for which customer's tour.
      if (body.a === "k") return work && ["ringop", "ring", "skriv"].includes(body.k as string) ? [{ kind: "tourkontakt", key: `${b}:${i}:${body.k}` }] : null;
      const s = body.a === "x" ? seconds(body.s) : null;
      if (s === null) return null;
      if (work) return [{ kind: "tourtid", key: `${b}:${i}:${step(s)}` }];
      return [{ kind: "tourtid", key: s < 10 ? "0-10" : s < 30 ? "10-30" : s < 60 ? "30-60" : s < 180 ? "60-180" : "180+" }];
    }
    case "fl": {
      // A kind picked on "Vores arbejde" (section workAll): its number in the block's list, -1 = all.
      const b = block(body.b);
      const k = body.k;
      if (!b || page.blocks[Number(b)] !== "section:workAll" || !Number.isInteger(k) || (k as number) < -1 || (k as number) >= page.lists[Number(b)]) return null;
      return [{ kind: "filter", key: `${b}:${k}` }];
    }
    case "v": {
      // A film watched with sound, for about how long (rough steps), and in which block (or "x" outside one).
      const s = seconds(body.s);
      if (s === null) return null;
      const where = body.b === undefined ? "x" : block(body.b);
      return where ? [{ kind: "film", key: `${where}:${step(s)}` }] : null;
    }
    case "c": {
      // "Ring selv op" or "Bliv ringet op" opened (the landing page's card and the tour layer).
      const where = block(body.b) ?? (body.b === "top" ? "top" : null);
      return where && (body.k === "ring" || body.k === "ringop") ? [{ kind: "aabn", key: `${where}:${body.k}` }] : null;
    }
    case "s": {
      const seen = Array.isArray(body.b) ? [...new Set(body.b.map(block).filter((x): x is string => x !== null))].slice(0, 30) : [];
      const depth = [25, 50, 75, 100].includes(body.d as number) ? [{ kind: "dybde", key: String(body.d) }] : [];
      // Where the visit was on the page when it left (the block in the middle of the screen), sent once.
      const left = block(body.u);
      // How long the page was on the screen before the visitor went on (sent with the first leave), as a rough step.
      const t = seconds(body.t);
      return [...seen.map((key) => ({ kind: "set", key })), ...depth, ...(left ? [{ kind: "ud", key: left }] : []), ...(t !== null ? [{ kind: "tid", key: step(t) }] : [])];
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
  // The first page view of a visit: where it came from, on what and from which country (lib/sites/arrivals.ts).
  if (body.e === undefined && body.n === 1) {
    const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 100) : "");
    const from = refHost(str(body.r));
    hits.push(
      { kind: "kilde", key: channelOf({ from, source: str(body.us), medium: str(body.um), ad: body.ad === 1 }) },
      { kind: "enhed", key: deviceOf(request.headers.get("user-agent") ?? "") },
      { kind: "land", key: countryOf(request.headers.get("x-vercel-ip-country")) },
    );
    // The other site by name, at most 200 different ones a day per site (the rest as "andet").
    if (from) {
      const known = await prisma.siteDailyEvent.count({ where: { siteId: site.id, day, kind: "fra" } });
      const exists = known >= 200 ? await prisma.siteDailyEvent.findFirst({ where: { siteId: site.id, day, kind: "fra", key: from }, select: { count: true } }) : true;
      hits.push({ kind: "fra", key: exists ? from : "andet" });
    }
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
