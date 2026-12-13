import "server-only";
import { prisma } from "@/lib/db";
import { geocodeAddress } from "@/lib/geocode";

/*
 * The dots on "Her har vi været" (nextview360.dk/cases, site-engine skins/nextview360/sections/WorkMap.astro): one for
 * each place we have worked - every customer who has signed a contract (also those who have stopped since), unless the
 * contract says we may not use them as a reference (section 7) (Jalsa and Is Kompagniet, hidden from the logo band, may be dots). An
 * address not yet geocoded is placed by its postal code here (lib/geocode.ts, our own table, nothing sent anywhere - as the team's customer map does) and
 * saved on the deal. No names, and never the address: each position is rounded to about 5 km (the town), and every
 * customer is a dot of its own - several in the same town lie in a small cluster around it (a sunflower spiral), so
 * the map shows how many we have worked for without showing where any of them is. Put into the page when it is
 * published or previewed - nothing is fetched by the visitor's browser.
 */

const STAGES = ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"] as const;
/** The same as lib/site-customers.ts: section 7 "Brug som reference" is on unless switched off. */
const mayRefer = (products: unknown) => !(products && typeof products === "object" && (products as { referenceUse?: unknown }).referenceUse === false);
/** Taken off the website on request - none for the map (Jalsa and Is Kompagniet may be dots, only not in the logo band). */
const HIDDEN: string[] = [];
/** About 5 km - a town, never a street. */
const GRID = 0.05;
/** The projection the outline was drawn with (site-engine skins/nextview360/sections/dk-map.ts). */
const L0 = 7.9, L1 = 12.85, B0 = 54.52, B1 = 57.8, W = 1000, H = 1185;

/** How far apart the dots of one town lie on the drawing (a dot is 8 wide in radius). */
const SPREAD = 17;

/** At most this many new positions saved per publish or preview; the rest follow at the next. */
const MAX_LOOKUPS = 300;

const MARK = "<g data-kundekort></g>";

/** The rounded spots, as positions on the drawing (x, y). */
export async function customerMapDots(): Promise<{ x: number; y: number }[]> {
  const deals = await prisma.deal.findMany({
    where: { OR: [{ stage: { in: [...STAGES] } }, { contractSignedAt: { not: null } }] },
    select: { id: true, companyName: true, displayName: true, contractProducts: true, address: true, latitude: true, longitude: true },
  });
  const shown = deals.filter((d) => {
    const name = `${d.displayName ?? ""} ${d.companyName ?? ""}`.toLowerCase();
    return mayRefer(d.contractProducts) && !HIDDEN.some((h) => name.includes(h));
  });
  // Addresses not yet placed: look them up now (a few at a time, so a publish never waits long) and keep the result.
  let looked = 0;
  for (const d of shown) {
    if (d.latitude != null && d.longitude != null) continue;
    if (!d.address || looked >= MAX_LOOKUPS) continue;
    looked++;
    const at = await geocodeAddress(d.address);
    if (!at) continue;
    d.latitude = at.lat;
    d.longitude = at.lon;
    await prisma.deal.update({ where: { id: d.id }, data: { latitude: at.lat, longitude: at.lon } });
  }
  // How many customers in each rounded spot (the town).
  const spots = new Map<string, { x: number; y: number; n: number }>();
  for (const d of shown) {
    if (d.latitude == null || d.longitude == null) continue;
    const lat = Math.round(d.latitude / GRID) * GRID;
    const lon = Math.round(d.longitude / GRID) * GRID;
    if (lat < B0 || lat > B1 || lon < L0 || lon > L1) continue;
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const at = spots.get(key);
    if (at) at.n++;
    else spots.set(key, { x: ((lon - L0) / (L1 - L0)) * W, y: ((B1 - lat) / (B1 - B0)) * H, n: 1 });
  }
  // One dot per customer: the first on the town, the rest around it in a sunflower spiral (golden angle).
  const dots: { x: number; y: number }[] = [];
  for (const s of spots.values()) {
    for (let k = 0; k < s.n; k++) {
      const r = SPREAD * Math.sqrt(k), a = k * 2.39996;
      dots.push({ x: s.x + r * Math.cos(a), y: s.y + r * Math.sin(a) });
    }
  }
  return dots;
}

/** The page with the map's dots put in (a page without the map is returned as it is). */
export async function fillCustomerMap(html: string): Promise<string> {
  if (!html.includes(MARK)) return html;
  const dots = await customerMapDots().catch(() => []);
  const at = (d: { x: number; y: number }) => `cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}"`;
  // A soft ring under every dot first, then the dots on top.
  const circles = dots.map((d) => `<circle class="h" ${at(d)} r="19"/>`).join("") + dots.map((d) => `<circle ${at(d)} r="8"/>`).join("");
  return html.replace(MARK, `<g>${circles}</g>`);
}
