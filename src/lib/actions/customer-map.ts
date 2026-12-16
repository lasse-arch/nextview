"use server";

import { requireUser } from "@/lib/auth";
import { placeAddress } from "@/lib/geocode";

/**
 * "Kunder tæt på": where an address, postal code or town is, for the team's customer map on Arpo's front page.
 * Looked up in our own postal-code table (lib/geocode.ts) - nothing is sent anywhere. Town-level, like the map's dots.
 */
export async function placeForCustomerMap(query: string): Promise<{ lat: number; lon: number } | null> {
  await requireUser();
  const text = String(query ?? "").slice(0, 200).trim();
  if (!text) return null;
  return placeAddress(text);
}
