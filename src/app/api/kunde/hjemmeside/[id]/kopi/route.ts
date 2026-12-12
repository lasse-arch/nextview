import { getCurrentCustomer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dealsWith } from "@/lib/customer-roles";
import { tooManyFrom } from "@/lib/ip-limit";
import { exportSite } from "@/lib/sites/export";

export const runtime = "nodejs";
export const maxDuration = 120;

/** One copy per site at a time, per server instance. */
const running = new Set<string>();

/*
 * "Hent en kopi" in /kunde (the backup card): the customer's own published site as a ZIP - the finished files and the
 * content (lib/sites/export.ts, without the engine's source). Only a customer login with a role that sees the site's
 * numbers on the site's own deal; anything else gets the same "not found". Limited per address, as building it costs.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const customer = await getCurrentCustomer();
  if (!customer) return new Response("Log ind igen.", { status: 401 });
  if (tooManyFrom(request, "kunde-kopi", 3)) return new Response("Prøv igen om lidt.", { status: 429 });
  const id = String((await params).id);
  const site = await prisma.site.findFirst({ where: { id, dealId: { in: dealsWith(customer, "stats") }, liveVersion: { not: null } }, select: { id: true, liveVersion: true } });
  if (!site) return new Response("Findes ikke.", { status: 404 });
  if (running.has(site.id)) return new Response("Kopien laves allerede. Vent et øjeblik.", { status: 429 });
  running.add(site.id);
  try {
    const out = await exportSite(site.id, { version: site.liveVersion!, astro: false });
    return new Response(new Uint8Array(out.file), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${out.filename}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    });
  } catch {
    return new Response("Kopien kunne ikke laves lige nu. Prøv igen senere.", { status: 500 });
  } finally {
    running.delete(site.id);
  }
}
