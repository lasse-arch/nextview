import { KOMMUNER, POSTCODES } from "./dk-postcodes";

/*
 * Places a Danish address at its town: the postal code in the address (else the town's name) looked up in our own
 * table of postal codes (lib/dk-postcodes.ts, also used for the leads). Nothing is sent anywhere. DAWA, which this used to ask, closed its
 * open service (it answers 401 without a key), so every address added after that got no position at all. The town
 * is all the maps need: the website's map rounds to about 5 km, and the team's map shows the customer's town.
 * Returns null when the address has neither a known postal code nor a known town.
 */

type Spot = { lat: number; lon: number };
let byTown: Map<string, Spot> | null = null;

const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();

/** A kommune's name -> the middle of its postal codes (for an address with a town but no postal code). */
function towns(): Map<string, Spot> {
  if (!byTown) {
    const sum = new Map<number, { lat: number; lon: number; n: number }>();
    for (const [lat, lon, , k] of Object.values(POSTCODES)) {
      const s = sum.get(k) ?? { lat: 0, lon: 0, n: 0 };
      s.lat += lat;
      s.lon += lon;
      s.n++;
      sum.set(k, s);
    }
    byTown = new Map([...sum].map(([k, s]) => [norm(KOMMUNER[k] ?? ""), { lat: s.lat / s.n, lon: s.lon / s.n }]));
  }
  return byTown;
}

/** Where an address is, by its town - synchronous; null if it can't be told. */
export function placeAddress(address: string): Spot | null {
  const text = address.trim();
  if (!text) return null;
  // "6100 Haderslev", "DK-6100 Haderslev": a postal code followed by the town is the surest.
  const withTown = [...text.matchAll(/(?:^|[^\d])(\d{4})\s+\p{L}/gu)].map((m) => m[1]).reverse();
  // Any four digits that are a postal code (a bare "6100").
  const bare = [...text.matchAll(/(?:^|[^\d])(\d{4})(?!\d)/g)].map((m) => m[1]).reverse();
  for (const zip of [...withTown, ...bare]) {
    const at = POSTCODES[zip];
    if (at) return { lat: at[0], lon: at[1] };
  }
  // No postal code: the town's name, from the last part of the address back (the kommune of that name).
  const parts = text.split(/[,\n]/).map((p) => norm(p.replace(/\b(danmark|denmark|dk)\b/gi, ""))).filter(Boolean).reverse();
  for (const p of parts) {
    const at = towns().get(p) ?? towns().get(p.replace(/^\d+\s*/, ""));
    if (at) return at;
  }
  return null;
}

/** Kept async for the callers that awaited DAWA. */
export async function geocodeAddress(address: string): Promise<Spot | null> {
  return placeAddress(address);
}
