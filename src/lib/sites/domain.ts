import "server-only";
import { prisma } from "@/lib/db";
import { addCname, addPagesDomain, ourZone, pagesDomains, pagesReady, recheckPagesDomain, zoneRecords, type PagesDomain } from "@/lib/cloudflare-pages";
import { projectOf } from "./publish";

/*
 * Kundedomænet, from start to end: the customer's own domain (content.domain)
 * and its www put on the site's Pages project, what the DNS says right now
 * (read from public DNS over HTTPS - cloudflare-dns.com, a fixed address),
 * what it must say, and the mail's MX and SPF as they are, so the move never
 * takes the mail with it. Where the domain's zone is in our own Cloudflare
 * account, the two CNAMEs can be made from Arpo - only where the name has
 * no record already (nothing is overwritten) and never anything to do with
 * mail. Who may ask is checked by the caller (guardSiteAdmin).
 */

export type DnsAnswer = { type: string; data: string };
export type NameView = {
  name: string;
  /** What the name points to now (A/AAAA/CNAME). */
  now: DnsAnswer[];
  /** It points to the project (CNAME to <project>.pages.dev, or through Cloudflare's own proxy). */
  here: boolean;
  /** Cloudflare's side: on the project, its status and the certificate's. */
  pages: PagesDomain | null;
};
export type DomainView = {
  domain: string | null;
  target: string;
  ready: boolean;
  names: NameView[];
  nameServers: string[];
  onCloudflare: boolean;
  /** The zone is in our own account, so Arpo can make the records. */
  ourZone: boolean;
  mx: DnsAnswer[];
  spf: string[];
  error?: string;
};

const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

async function lookup(name: string, type: string): Promise<DnsAnswer[]> {
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: "application/dns-json" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { Answer?: { type: number; data: string }[] };
    const names: Record<number, string> = { 1: "A", 2: "NS", 5: "CNAME", 15: "MX", 16: "TXT", 28: "AAAA" };
    return (body.Answer ?? []).map((a) => ({ type: names[a.type] ?? String(a.type), data: String(a.data).replace(/\.$/, "").slice(0, 300) }));
  } catch {
    return [];
  }
}

/** The domain the site is for: the newest content's (the draft's when there is one). */
async function siteDomain(siteId: string): Promise<{ slug: string; domain: string | null } | null> {
  const s = await prisma.site.findUnique({ where: { id: siteId }, select: { slug: true, draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!s) return null;
  const c = (s.draft ?? s.versions[0]?.content) as { domain?: unknown } | null;
  const d = typeof c?.domain === "string" ? c.domain.toLowerCase().replace(/^www\./, "") : "";
  return { slug: s.slug, domain: HOST.test(d) ? d : null };
}

// Cloudflare's own addresses (a proxied record answers with these).
const CF_V4 = [/^104\.(1[6-9]|2[0-9]|3[01])\./, /^172\.(6[4-9]|7[01])\./, /^188\.114\.9[6-9]\./];
const viaCloudflare = (a: DnsAnswer) => (a.type === "A" && CF_V4.some((r) => r.test(a.data))) || (a.type === "AAAA" && /^2606:4700:/i.test(a.data));

export async function domainView(siteId: string): Promise<DomainView | null> {
  const s = await siteDomain(siteId);
  if (!s) return null;
  const target = `${projectOf(s.slug)}.pages.dev`;
  const empty: DomainView = { domain: s.domain, target, ready: pagesReady(), names: [], nameServers: [], onCloudflare: false, ourZone: false, mx: [], spf: [] };
  if (!s.domain) return empty;
  const names = [s.domain, `www.${s.domain}`];
  const [pages, ns, mx, txt, zone, ...now] = await Promise.all([
    pagesReady() ? pagesDomains(projectOf(s.slug)).catch((err: unknown) => (err instanceof Error ? err : new Error("Cloudflare svarede ikke."))) : Promise.resolve([] as PagesDomain[]),
    lookup(s.domain, "NS"),
    lookup(s.domain, "MX"),
    lookup(s.domain, "TXT"),
    pagesReady() ? ourZone(s.domain) : Promise.resolve(null),
    ...names.map(async (n) => [...(await lookup(n, "CNAME")), ...(await lookup(n, "A")), ...(await lookup(n, "AAAA"))]),
  ]);
  const list = pages instanceof Error ? [] : pages;
  const nameServers = ns.filter((a) => a.type === "NS").map((a) => a.data.toLowerCase());
  return {
    ...empty,
    names: names.map((name, i) => {
      const answers = now[i].filter((a, j, all) => all.findIndex((b) => b.type === a.type && b.data === a.data) === j);
      const p = list.find((d) => d.name === name) ?? null;
      return { name, now: answers, here: answers.some((a) => a.type === "CNAME" && a.data.toLowerCase() === target) || (p?.status === "active" && answers.some(viaCloudflare)), pages: p };
    }),
    nameServers,
    onCloudflare: nameServers.some((n) => n.endsWith(".ns.cloudflare.com")),
    ourZone: Boolean(zone),
    mx: mx.filter((a) => a.type === "MX"),
    spf: txt.filter((a) => /^"?v=spf1/i.test(a.data)).map((a) => a.data.replace(/^"|"$/g, "")),
    ...(pages instanceof Error && { error: pages.message }),
  };
}

type Result = { ok: true; note?: string } | { ok: false; error: string };

/** Puts the domain and its www on the site's Pages project (what is there already is left alone). */
export async function connectDomain(siteId: string): Promise<Result> {
  if (!pagesReady()) return { ok: false, error: "Cloudflare er ikke sat op." };
  const s = await siteDomain(siteId);
  if (!s?.domain) return { ok: false, error: "Skriv kundens domæne under Indstillinger først." };
  const project = projectOf(s.slug);
  try {
    const have = await pagesDomains(project);
    for (const name of [s.domain, `www.${s.domain}`]) if (!have.some((d) => d.name === name)) await addPagesDomain(project, name);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return { ok: false, error: /404/.test(msg) ? "Udgiv siden først - så findes projektet hos Cloudflare." : msg.slice(0, 300) || "Det gik ikke." };
  }
}

/** Makes the two CNAMEs in our own zone - only for a name with no A, AAAA or CNAME already. */
export async function makeDomainRecords(siteId: string): Promise<Result> {
  const s = await siteDomain(siteId);
  if (!s?.domain) return { ok: false, error: "Skriv kundens domæne under Indstillinger først." };
  const zone = await ourZone(s.domain);
  if (!zone) return { ok: false, error: "Domænet ligger ikke i vores Cloudflare-konto (eller nøglen må ikke se det). Kunden eller deres udbyder skal sætte posterne." };
  const target = `${projectOf(s.slug)}.pages.dev`;
  const made: string[] = [];
  const kept: string[] = [];
  try {
    for (const name of [s.domain, `www.${s.domain}`]) {
      const existing = (await zoneRecords(zone.id, name)).filter((r) => ["A", "AAAA", "CNAME"].includes(r.type));
      if (existing.some((r) => r.type === "CNAME" && r.content.toLowerCase() === target)) continue;
      if (existing.length) {
        kept.push(`${name} (${existing.map((r) => `${r.type} ${r.content}`).join(", ")})`);
        continue;
      }
      await addCname(zone.id, name, target);
      made.push(name);
    }
    await Promise.all([s.domain, `www.${s.domain}`].map((n) => recheckPagesDomain(projectOf(s.slug), n).catch(() => {})));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return { ok: false, error: /403|Authentication|permission/i.test(msg) ? "Nøglen til Cloudflare må ikke rette DNS (den skal have Zone: DNS Edit)." : msg.slice(0, 300) || "Det gik ikke." };
  }
  const parts = [made.length ? `Oprettet: ${made.join(" og ")}.` : "", kept.length ? `Ikke rørt, fordi der allerede står noget: ${kept.join("; ")}. Ret dem selv hos Cloudflare, når I er klar til at skifte.` : ""].filter(Boolean);
  return { ok: true, note: parts.join(" ") || "Posterne stod der allerede." };
}

export async function recheckDomain(siteId: string): Promise<Result> {
  const s = await siteDomain(siteId);
  if (!s?.domain || !pagesReady()) return { ok: false, error: "Intet domæne at tjekke." };
  await Promise.all([s.domain, `www.${s.domain}`].map((n) => recheckPagesDomain(projectOf(s.slug), n).catch(() => {})));
  return { ok: true };
}
