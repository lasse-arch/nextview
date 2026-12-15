import "server-only";
import { randomUUID } from "node:crypto";
import { reverse } from "node:dns/promises";
import { isBotUserAgent } from "@/lib/bots";
import { prisma } from "@/lib/db";
import { isTeamNetwork, networkHash } from "@/lib/team-network";
import { ringBell } from "@/lib/team-notifications";

/*
 * "Linket er åbnet": a showcase link (/vis/<token>, sent on SMS or mail) was fetched - counted on the server, before the
 * tour has loaded, so a customer who closes it at once is seen too. The weaker of the two signs: the tour's own events
 * ("Har set touren", /api/tour-demo-events) say a person really had it open. Machines fetch links as well, so a fetch
 * is left out when:
 * - it came less than a minute after the link was made (mail security opens every link at once),
 * - it came from abroad or from a known data centre (by the address's own name, looked up - never stored),
 * - it says it's a machine (lib/bots.ts),
 * - it's us (logged in, or a computer on a team network).
 * Kept as a TourDemoEvent "link_hit" in a visit of its own ("srv:…"); lib/demo-visits.ts drops it again when the
 * browser's visit came right after. The bell rings only for what is clearly a phone in Denmark - and then not again
 * when the tour's own events arrive (label "klokke"). No IP is stored.
 */

export const LINK_HIT = "link_hit";
export const RANG = "klokke";

/** Names of the big clouds and mail-security services an address may be named after. */
const DATA_CENTRE =
  /amazonaws\.com$|compute\.internal$|googleusercontent\.com$|1e100\.net$|google\.com$|cloudapp\.(net|azure\.com)$|azure|microsoft\.com$|outlook\.com$|msn\.net$|linode|akamai|hetzner|your-server\.de$|ovh\.|digitalocean|vultr|contabo|leaseweb|scaleway|oraclecloud|cloudflare|fastly|mimecast|proofpoint|barracuda|messagelabs|forcepoint|sophos|trendmicro|zscaler|paloalto|fortinet|cisco/i;

async function dataCentre(ip: string): Promise<boolean> {
  if (!ip) return false;
  try {
    const names = await Promise.race([reverse(ip), new Promise<string[]>((res) => setTimeout(() => res([]), 800))]);
    return names.some((n) => DATA_CENTRE.test(n));
  } catch {
    return false; // no name: most home and mobile addresses
  }
}

/** One fetch per address and link every 10 minutes (a reload isn't a new opening). */
const recent = new Map<string, number>();

export type LinkHit = { token: string; ip: string; ua: string | null; city: string | null; country: string | null; team: boolean };

export async function recordLinkHit(hit: LinkHit): Promise<void> {
  if (hit.team || isBotUserAgent(hit.ua)) return;
  if (hit.country && hit.country !== "DK") return;
  const link = await prisma.tourDemoLink.findUnique({
    where: { token: hit.token },
    select: { id: true, createdAt: true, disabledAt: true, label: true, note: true, tourSlug: true, createdById: true, dealId: true, deal: { select: { companyName: true, displayName: true } } },
  });
  if (!link || link.disabledAt || Date.now() - link.createdAt.getTime() < 60_000) return;
  const key = `${link.id}:${networkHash(hit.ip) ?? "?"}`;
  const now = Date.now();
  if (now - (recent.get(key) ?? 0) < 10 * 60_000) return;
  if (recent.size > 5000) recent.clear();
  recent.set(key, now);
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(hit.ua ?? "");
  if (!phone && (await isTeamNetwork(hit.ip))) return;
  if (await dataCentre(hit.ip)) return;
  const bell = phone && hit.country === "DK";
  await prisma.tourDemoEvent.create({
    data: { linkId: link.id, session: `srv:${randomUUID().slice(0, 14)}`, name: LINK_HIT, label: bell ? RANG : null, device: phone ? "mobil" : "computer", city: hit.city, country: hit.country },
  });
  if (!bell) return;
  const name = link.deal ? link.deal.displayName || link.deal.companyName : link.label.replace(/ \((SMS|mail)\)$/, "") + (link.note ? ` (${link.note})` : "");
  const href = link.dealId ? `/arpo/deals/${link.dealId}` : /\((SMS|mail)\)$/.test(link.label) ? `/arpo/generator${link.label.endsWith("(SMS)") ? "?fane=sms" : ""}` : `/arpo/tour-lab/${link.tourSlug}/rediger?fane=del`;
  await ringBell({ kind: "demo", title: `${name} åbnede jeres link lige nu`, text: `De åbnede linket${hit.city ? ` i ${hit.city}` : ""} på mobil. Et godt tidspunkt at ringe.`, href, tourSlug: `demo:${link.id}`, audience: `user:${link.createdById}` });
}
