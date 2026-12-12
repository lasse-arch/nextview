import "server-only";
import { prisma } from "@/lib/db";

/*
 * The dots on "Her har vi været" (nextview360.dk/cases, site-engine skins/nextview360/sections/WorkMap.astro): one for
 * each place we have worked - customers who have signed or are online, not churned, whose contract lets us use them as
 * a reference (section 7), not taken off the website on request, and whose address Arpo has already geocoded (the
 * team's customer map does that, lib/customer-map-data.ts). No names, and never the address: each position is rounded
 * to about 5 km (the town), and places in the same rounded spot become one dot. Put into the page when it is
 * published or previewed - nothing is fetched by the visitor's browser.
 */

const STAGES = ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"] as const;
/** The same as lib/site-customers.ts: section 7 "Brug som reference" is on unless switched off. */
const mayRefer = (products: unknown) => !(products && typeof products === "object" && (products as { referenceUse?: unknown }).referenceUse === false);
/** Taken off the website on the owner's request (lib/site-customers.ts). */
const HIDDEN = ["jalsa", "is kompagniet"];
/** About 5 km - a town, never a street. */
const GRID = 0.05;
/** The projection the outline was drawn with (site-engine skins/nextview360/sections/dk-map.ts). */
const L0 = 7.9, L1 = 12.85, B0 = 54.52, B1 = 57.8, W = 1000, H = 1185;

const MARK = "<g data-kundekort></g>";

/** The rounded spots, as positions on the drawing (x, y). */
export async function customerMapDots(): Promise<{ x: number; y: number }[]> {
  const deals = await prisma.deal.findMany({
    where: { stage: { in: [...STAGES] }, churnedAt: null, latitude: { not: null }, longitude: { not: null } },
    select: { companyName: true, displayName: true, contractProducts: true, latitude: true, longitude: true },
  });
  const spots = new Map<string, { x: number; y: number }>();
  for (const d of deals) {
    const name = `${d.displayName ?? ""} ${d.companyName ?? ""}`.toLowerCase();
    if (!mayRefer(d.contractProducts) || HIDDEN.some((h) => name.includes(h))) continue;
    const lat = Math.round(d.latitude! / GRID) * GRID;
    const lon = Math.round(d.longitude! / GRID) * GRID;
    if (lat < B0 || lat > B1 || lon < L0 || lon > L1) continue;
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if (!spots.has(key)) spots.set(key, { x: ((lon - L0) / (L1 - L0)) * W, y: ((B1 - lat) / (B1 - B0)) * H });
  }
  return [...spots.values()];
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
