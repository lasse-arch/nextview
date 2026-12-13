import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { dealName, needsDeliveryLink } from "@/lib/labels";
import { readLimited, safeFetch } from "@/lib/safe-fetch";
import { fillCustomerMap } from "@/lib/site-customer-map";

/*
 * The customer band on the website's front page ("Steder, der allerede viser
 * sig frem"): the logo of every customer whose tour is out there - from their
 * published tour in Arpo, or read from their tour on explore (kept in
 * SiteLogo, checked again once a month). A new customer appears by itself
 * once their tour is online. Only the logo already shown in their public tour
 * leaves here - and the name, as the logo's alt text.
 *
 * Only customers whose contract has section 7 "Brug som reference" (on unless
 * switched off - Deal.contractProducts.referenceUse) are shown at all. Those
 * who have signed but aren't online yet are shown too, marked "Kommer snart"
 * (the reference grid on the front page; the moving band shows only the
 * ones who are online): their name, and their logo when we have it - from
 * their tour in Arpo or read from their own website.
 */

export type LogoTone = "dark" | "light" | "box" | "boxdark";
/** ref: which customer it is, steady over time (deal:<id>, or tour:<id> for a tour without a deal) - what the logo band block picks by. */
export type SiteCustomer = { name: string; logo: string | null; tone: LogoTone; key: string; ref: string; soon?: boolean };

/** Signed, not online yet - "Kommer snart". */
const COMING = ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW"] as const;
/** Section 7 "Brug som reference" is in the contract (on unless switched off, also on contracts from before the choice). */
const mayRefer = (products: unknown) => !(products && typeof products === "object" && (products as { referenceUse?: unknown }).referenceUse === false);

/** Taken off the website on the owner's request - never shown in the band. */
const HIDDEN = ["jalsa", "is kompagniet"];
const EXPLORE = "explore.nextview360.dk";
const MONTH = 30 * 86_400_000;

/** A logo we show: one of our own files ("/…") or an https address - nothing else (no data:, javascript: …). */
function safeLogo(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  if (/^\/[^/\\]/.test(v) || /^https:\/\/[^\s"'<>]+$/i.test(v)) return v;
  return null;
}

/** The explore tour page among a deal's links (https://explore.nextview360.dk/…), if any. */
function exploreUrl(urls: (string | null)[]): string | null {
  for (const raw of urls) {
    if (!raw) continue;
    try {
      const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (u.hostname === EXPLORE) return `https://${EXPLORE}${u.pathname}`;
    } catch {}
  }
  return null;
}

export async function siteCustomers(): Promise<SiteCustomer[]> {
  const [tours, deals, coming] = await Promise.all([
    prisma.tour.findMany({
      where: { OR: [{ published: true }, { liveVersion: { not: null } }] },
      select: { id: true, name: true, config: true, dealId: true, deal: { select: { companyName: true, displayName: true, churnedAt: true, contractProducts: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.deal.findMany({
      where: { stage: "LIVE", churnedAt: null },
      select: { id: true, companyName: true, displayName: true, contractProducts: true, siteLogo: true, items: { where: { url: { not: null } }, select: { productType: true, url: true } } },
      orderBy: { liveAt: "asc" },
    }),
    prisma.deal.findMany({
      where: { stage: { in: [...COMING] }, contractSignedAt: { not: null }, churnedAt: null },
      select: { id: true, companyName: true, displayName: true, contractProducts: true, siteLogo: true, tours: { select: { config: true }, orderBy: { createdAt: "asc" } } },
      orderBy: { contractSignedAt: "desc" },
    }),
  ]);
  const out: SiteCustomer[] = [];
  const seen = new Set<string>();
  const add = (c: SiteCustomer) => {
    const name = c.name.trim().toLowerCase();
    if (!name || HIDDEN.some((h) => name.includes(h))) return;
    if (seen.has(c.key)) {
      // The same logo again: a chain ("Fitness United Risskov", "Fitness United Aalborg") - shown once, by the words they share.
      const first = out.find((x) => x.key === c.key);
      if (first) first.name = chainName(first.name, c.name);
      return;
    }
    seen.add(c.key);
    out.push(c);
  };
  const withTour = new Set<string>();
  for (const t of tours) {
    // A customer who has left isn't shown, even if an old tour of theirs is still up.
    if (t.deal?.churnedAt || (t.deal && !mayRefer(t.deal.contractProducts))) continue;
    if (t.dealId) withTour.add(t.dealId);
    const cfg = (t.config ?? {}) as { brand?: unknown; logo?: unknown; logoOnLight?: unknown };
    const logo = safeLogo(cfg.logo);
    if (!logo) continue;
    const name = t.deal ? dealName(t.deal) : typeof cfg.brand === "string" && cfg.brand.trim() ? cfg.brand : t.name;
    add({ name: brandName(name).slice(0, 80), logo, tone: cfg.logoOnLight === true ? "dark" : "light", key: logo, ref: t.dealId ? `deal:${t.dealId}` : `tour:${t.id}` });
  }
  for (const d of deals) {
    if (withTour.has(d.id) || !mayRefer(d.contractProducts)) continue;
    const l = d.siteLogo;
    if (!l?.url || !l.tone) continue;
    add({ name: brandName(dealName(d)).slice(0, 80), logo: l.url, tone: l.tone as LogoTone, key: l.hash ?? l.url, ref: `deal:${d.id}` });
  }
  // Signed, on the way: the logo in their tour in Arpo (even before it's published), else the one read from their website.
  const names = new Set(out.map((c) => c.name.trim().toLowerCase()));
  for (const d of coming) {
    const name = brandName(dealName(d)).slice(0, 80);
    if (!mayRefer(d.contractProducts) || names.has(name.trim().toLowerCase())) continue;
    names.add(name.trim().toLowerCase());
    const cfg = d.tours.map((t) => (t.config ?? {}) as { logo?: unknown; logoOnLight?: unknown }).find((c) => safeLogo(c.logo));
    const logo = cfg ? safeLogo(cfg.logo) : d.siteLogo?.url && d.siteLogo.tone ? d.siteLogo.url : null;
    const tone: LogoTone = cfg ? (cfg.logoOnLight === true ? "dark" : "light") : ((d.siteLogo?.tone as LogoTone | undefined) ?? "dark");
    add({ name, logo, tone, key: `deal:${d.id}`, ref: `deal:${d.id}`, soon: true });
  }
  return out;
}

/**
 * Reads the logos of live customers on explore that we haven't got (or not
 * checked for a month) - a few at a time, after the page is sent.
 */
export async function refreshSiteLogos(limit = 6): Promise<void> {
  const deals = await prisma.deal.findMany({
    where: { stage: "LIVE", churnedAt: null, tours: { none: { OR: [{ published: true }, { liveVersion: { not: null } }] } } },
    select: { id: true, websiteUrl: true, siteLogo: { select: { checkedAt: true, source: true } }, items: { where: { url: { not: null } }, select: { productType: true, url: true } } },
  });
  const due = deals
    .map((d) => {
      const tour = exploreUrl(d.items.filter((i) => needsDeliveryLink(i.productType) && !/hjemmeside/i.test(i.productType)).map((i) => i.url));
      const site = tour ? webUrl(d.websiteUrl) : null;
      return { d, tour, site, source: [tour, site].filter(Boolean).join(" ") };
    })
    .filter(({ d, tour, source }) => tour && (!d.siteLogo || d.siteLogo.source !== source || Date.now() - d.siteLogo.checkedAt.getTime() > MONTH))
    .slice(0, limit);
  // Signed, not online yet, no logo in a tour of theirs: the logo on their own website (for "Kommer snart").
  const coming = await prisma.deal.findMany({
    where: { stage: { in: [...COMING] }, contractSignedAt: { not: null }, churnedAt: null, websiteUrl: { not: null } },
    select: { id: true, websiteUrl: true, contractProducts: true, siteLogo: { select: { checkedAt: true, source: true } }, tours: { select: { config: true } } },
  });
  const comingDue = coming
    .filter((d) => mayRefer(d.contractProducts) && !d.tours.some((t) => safeLogo(((t.config ?? {}) as { logo?: unknown }).logo)))
    .map((d) => ({ d, site: webUrl(d.websiteUrl) }))
    .filter(({ d, site }) => site && (!d.siteLogo || d.siteLogo.source !== site || Date.now() - d.siteLogo.checkedAt.getTime() > MONTH))
    .slice(0, Math.max(0, limit - due.length));
  for (const { d, site } of comingDue) {
    const found = await readWebsiteLogo(site!).catch(() => null);
    const data = { source: site!, url: found?.url ?? null, tone: found?.tone ?? null, hash: found?.hash ?? null, checkedAt: new Date() };
    await prisma.siteLogo.upsert({ where: { dealId: d.id }, create: { dealId: d.id, ...data }, update: data });
  }
  for (const { d, tour, site, source } of due) {
    // The logo in their tour - else the one on their own website.
    const found = (await readExploreLogo(tour!).catch(() => null)) ?? (site ? await readWebsiteLogo(site).catch(() => null) : null);
    const data = { source, url: found?.url ?? null, tone: found?.tone ?? null, hash: found?.hash ?? null, checkedAt: new Date() };
    await prisma.siteLogo.upsert({ where: { dealId: d.id }, create: { dealId: d.id, ...data }, update: data });
  }
}

/** The logo in an explore tour's corner (its "logo-box"), and what kind of logo it is. */
async function readExploreLogo(page: string): Promise<{ url: string; tone: LogoTone; hash: string } | null> {
  const res = await safeFetch(page, { signal: AbortSignal.timeout(10_000), maxRedirects: 2 });
  if (!res.ok) return null;
  const html = (await readLimited(res, 1_500_000)).toString("utf8");
  const m = html.match(/class="logo-box[^"]*"[^>]*>\s*<a\b[^>]*>\s*<img\s+src="(https:\/\/[^"\s<>]+)"/i);
  const url = m ? safeLogo(m[1].replace(/&amp;/g, "&")) : null;
  return url ? checkLogo(url) : null;
}

/** A customer's website address, as https (or null). */
function webUrl(raw: string | null): string | null {
  if (!raw?.trim()) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
    u.protocol = "https:";
    return u.href;
  } catch {
    return null;
  }
}

/**
 * The logo on a customer's own front page: the first picture that says it is
 * one ("logo" in its address, class, id or alt text). The page is someone
 * else's, so only that one address is taken from it - and the picture must
 * look like a logo (checkLogo).
 */
async function readWebsiteLogo(site: string): Promise<{ url: string; tone: LogoTone; hash: string } | null> {
  const res = await safeFetch(site, { signal: AbortSignal.timeout(10_000), maxRedirects: 3 });
  if (!res.ok) return null;
  const html = (await readLimited(res, 1_500_000)).toString("utf8").replace(/\s+/g, " ");
  for (const tag of html.match(/<img\b[^>]{0,2000}>/gi) ?? []) {
    if (!/logo/i.test(tag) || /nextview/i.test(tag)) continue;
    const src = tag.match(/\s(?:data-src|src)="([^"]+)"/i)?.[1]?.replace(/&amp;/g, "&");
    if (!src || src.startsWith("data:")) continue;
    let url: string;
    try {
      url = new URL(src, res.url || site).href;
    } catch {
      continue;
    }
    if (!url.startsWith("https://")) continue;
    const found = await checkLogo(url).catch(() => null);
    if (found) return found;
  }
  return null;
}

/** Fetches a logo and checks it is a picture shaped like one (wider than tall, not tiny). */
async function checkLogo(url: string): Promise<{ url: string; tone: LogoTone; hash: string } | null> {
  if (!safeLogo(url)) return null;
  const img = await safeFetch(url, { signal: AbortSignal.timeout(10_000), maxRedirects: 2 });
  if (!img.ok || !/^image\//i.test(img.headers.get("content-type") ?? "")) return null;
  const bytes = await readLimited(img, 3_000_000);
  const meta = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
  if (!meta.width || !meta.height || meta.width < 40 || meta.width / meta.height < 0.6 || meta.width / meta.height > 9) return null;
  return { url, ...(await logoKind(bytes)) };
}

/** Light or dark, see-through or on its own background - so it can be shown evenly on white - and a fingerprint. */
async function logoKind(bytes: Buffer): Promise<{ tone: LogoTone; hash: string }> {
  const size = 48;
  const { data } = await sharp(bytes, { limitInputPixels: 40_000_000 }).resize(size, size, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const lum = (i: number) => (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  let edgeOpaque = 0;
  let edges = 0;
  let edgeLum = 0;
  let inkLum = 0;
  let ink = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const a = data[i + 3];
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        edges++;
        if (a > 200) {
          edgeOpaque++;
          edgeLum += lum(i);
        }
      }
      if (a > 128) {
        ink++;
        inkLum += lum(i);
      }
    }
  const hash = createHash("sha1").update(data).digest("hex").slice(0, 20);
  if (edgeOpaque / edges > 0.8) return { tone: edgeLum / edgeOpaque > 0.82 ? "box" : "boxdark", hash };
  return { tone: ink && inkLum / ink > 0.72 ? "light" : "dark", hash };
}

/**
 * The name people know them by on the band: the deal's kaldenavn when set, else the company name without the legal
 * form at the end (ApS, A/S, S/I ...) - "Sabrinas Blomster ApS" is shown as "Sabrinas Blomster".
 */
/** The words two names of one chain begin with ("Fitness United Risskov" + "Fitness United Aalborg" = "Fitness United"); the first name when they share none. */
export function chainName(a: string, b: string): string {
  const x = a.trim().split(/\s+/), y = b.trim().split(/\s+/);
  let n = 0;
  while (n < x.length && n < y.length && x[n].toLowerCase() === y[n].toLowerCase()) n++;
  const shared = x.slice(0, n).join(" ").replace(/[\s,.-]+$/, "");
  return shared.length >= 3 ? shared : a.trim();
}

export function brandName(name: string): string {
  const short = name.replace(/[\s,.-]+(ApS|A\/S|I\/S|K\/S|P\/S|S\/I|F\.m\.b\.a\.?|IVS|SMBA|AMBA|Aps|aps|A\.m\.b\.a\.?)\.?\s*$/i, "").trim();
  return short || name.trim();
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The band's inside, as HTML: the list twice over, so it can run without a seam. */
/** The band's markup. noStyle: for a page whose security policy allows no style attributes (the site engine) - the band then glides at the stylesheet's own pace. */
export function customerBandHtml(all: SiteCustomer[], { noStyle = false } = {}): string {
  const list = all.filter((c): c is SiteCustomer & { logo: string } => Boolean(c.logo) && !c.soon);
  if (!list.length) return "";
  const one = list.map((c) => `<li><img src="${esc(c.logo)}" alt="${esc(c.name)}" loading="eager" decoding="async" class="t-${c.tone}"></li>`).join("");
  const dur = Math.max(30, list.length * 4);
  return `<ul class="cb-track"${noStyle ? "" : ` style="--cb-dur:${dur}s"`}>${one}${one.replace(/<li>/g, '<li aria-hidden="true">')}</ul>`;
}

/**
 * The reference band (<!--referencer-->, nextview360.dk's "customers" section, variant "pills"), as on the screen in
 * the office: every customer who may be shown, as logo and name, running from side to side - those online first,
 * then those on the way, marked "Kommer snart". A customer without a logo yet is shown by name.
 */
export function referenceBandHtml(all: SiteCustomer[]): string {
  if (!all.length) return "";
  const list = [...all.filter((c) => !c.soon), ...all.filter((c) => c.soon)];
  const pill = (c: SiteCustomer) =>
    `<li class="rf${c.soon ? " rf-soon" : ""}">${c.logo ? `<span class="rf-logo"><img src="${esc(c.logo)}" alt="" loading="lazy" decoding="async" class="t-${c.tone}"></span>` : ""}<span class="rf-name">${esc(c.name)}</span>${c.soon ? `<span class="rf-tag">Kommer snart</span>` : ""}</li>`;
  const one = list.map(pill).join("");
  return `<ul class="rf-track" style="--rf-dur:${Math.max(60, list.length * 10)}s">${one}${one.replace(/<li class="/g, '<li aria-hidden="true" class="')}</ul>`;
}

/**
 * A page from the site engine with the customer band filled in where nextview360.dk's own design marks it
 * (<!--kunder-->, src/skins/nextview360). origin: for a published page, our own logo files ("/…") get Arpo's address.
 */
/**
 * `origin`: put in front of the customers' own logo files (publishing). `media`: where this page finds the site's own
 * files (a preview serves /site/… elsewhere) - the logo band's own logos (/site/u/…) are put there, as the preview
 * moves every other /site/ address before this runs.
 */
export async function fillCustomerBand(html: string, origin?: string, media?: string): Promise<string> {
  // "Vores arbejde"'s map: a dot per place we have worked, without names (lib/site-customer-map.ts).
  html = await fillCustomerMap(html);
  if (!html.includes("<!--kunder-->") && !html.includes("<!--referencer-->") && !html.includes("data-valgtaf=") && !html.includes("data-logobaand=")) return html;
  const list = await siteCustomers().catch(() => [] as SiteCustomer[]);
  const out = origin ? list.map((c) => (c.logo?.startsWith("/") ? { ...c, logo: origin + c.logo } : c)) : list;
  return logoBand(chosenByHtml(html.replace("<!--kunder-->", customerBandHtml(out, { noStyle: true })).replace("<!--referencer-->", referenceBandHtml(out)), out), out, media);
}

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const keyOf = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * "Valgt af" on an ad's landing page (site-engine components/lead/ChosenBy.astro): the names the page was given,
 * swapped for those customers' logo and name - only customers who may be shown (the same list as the band), so one
 * who has withdrawn disappears from every landing page at the next publish. None left = the line goes.
 */
function chosenByHtml(html: string, all: SiteCustomer[]): string {
  const byName = new Map(all.map((c) => [keyOf(c.name), c]));
  return html.replace(/<div class="vb"><p class="vb-l">([^<]*)<\/p><ul class="vb-list" data-valgtaf="([^"]*)">[\s\S]*?<\/ul><\/div>/g, (_m, label: string, names: string) => {
    const found = unescape(names)
      .split("|")
      .map((n) => byName.get(keyOf(n)))
      .filter((c): c is SiteCustomer => Boolean(c));
    if (!found.length) return "";
    const li = found.map((c) => `<li>${c.logo ? `<img src="${esc(c.logo)}" alt="" loading="lazy" decoding="async" class="t-${c.tone}">` : ""}<span>${esc(c.name)}</span></li>`).join("");
    return `<div class="vb"><p class="vb-l">${label}</p><ul class="vb-list">${li}</ul></div>`;
  });
}

/** One logo the logo band block picked (site-engine skins/nextview360/sections/Customers.astro, variant "logos"). */
type Picked = { r?: string; n?: string; s?: string; h?: string; c?: boolean };
/** A link on the band: one of the site's own pages ("/…") or an https address - nothing else. */
const bandHref = (v: unknown): string | null => (typeof v === "string" && v.length <= 300 && (/^\/(?![/\\])[^\s"'<>]*$/.test(v) || /^https:\/\/[^\s"'<>]+$/i.test(v)) ? v : null);

/**
 * The logo band (nextview360.dk's front page): grey logos running slowly to the left, each with its link, and "Case"
 * under those with a case. The block lists the logos chosen in Arpo, in order: a customer by ref - shown only while
 * they still may be shown (the same list as above, so one who says no disappears at the next publish) - or an own
 * logo. Nothing chosen yet ("auto") = every customer online with a logo, as before.
 */
export function logoBandHtml(all: SiteCustomer[], picked: Picked[] | "auto", media?: string): string {
  type Shown = { name: string; logo: string | null; tone: LogoTone; href: string | null; isCase: boolean };
  const byRef = new Map(all.map((c) => [c.ref, c]));
  const shown: Shown[] =
    picked === "auto"
      ? all.filter((c) => c.logo && !c.soon).map((c) => ({ name: c.name, logo: c.logo, tone: c.tone, href: null, isCase: false }))
      : picked.flatMap((p): Shown[] => {
          const href = bandHref(p.h);
          if (p.r) {
            const c = byRef.get(p.r);
            return c ? [{ name: c.name, logo: c.logo, tone: c.tone, href, isCase: Boolean(p.c && href) }] : [];
          }
          const name = typeof p.n === "string" ? p.n.trim().slice(0, 80) : "";
          const own = typeof p.s === "string" && (/^\/site\/u\/[a-z0-9]{20,32}\.webp$/.test(p.s) || safeLogo(p.s)) ? p.s : null;
          const logo = own && media && own.startsWith("/site/") ? `${media}${own.slice(5)}` : own;
          return name || logo ? [{ name, logo, tone: "dark", href, isCase: Boolean(p.c && href) }] : [];
        });
  if (!shown.length) return "";
  const li = (x: Shown, copy: boolean) => {
    // The name over the logo while the mouse is on it (the logo's alt text already says it to screen readers).
    const tip = x.logo && x.name ? `<span class="lb-tip" aria-hidden="true">${esc(x.name)}</span>` : "";
    const inner = `${x.logo ? `<img src="${esc(x.logo)}" alt="${copy ? "" : esc(x.name)}" loading="eager" class="t-${x.tone}">` : `<span class="lb-n">${esc(x.name)}</span>`}${x.isCase ? `<span class="lb-case">Case</span>` : ""}${tip}`;
    const ext = x.href?.startsWith("https://") ? ' rel="noopener" target="_blank"' : "";
    return `<li${copy ? ' aria-hidden="true"' : ""}>${x.href ? `<a class="lb-i" href="${esc(x.href)}"${ext}${copy ? ' tabindex="-1"' : ""}>${inner}</a>` : `<span class="lb-i">${inner}</span>`}</li>`;
  };
  // Enough copies that the row is always wider than the screen, then the same again for the seam.
  const reps = Math.max(1, Math.ceil(12 / shown.length));
  const one = Array.from({ length: reps }, (_, k) => shown.map((x) => li(x, k > 0)).join("")).join("");
  const copy = Array.from({ length: reps }, () => shown.map((x) => li(x, true)).join("")).join("");
  return one + copy;
}

function logoBand(html: string, all: SiteCustomer[], media?: string): string {
  return html.replace(/(<ul class="lb-track"[^>]*?) data-logobaand="([^"]*)"><\/ul>/g, (_m, open: string, raw: string) => {
    let picked: Picked[] | "auto" = "auto";
    const text = unescape(raw);
    if (text !== "auto") {
      try {
        const v = JSON.parse(text) as unknown;
        picked = Array.isArray(v) ? (v.slice(0, 60).filter((x) => x && typeof x === "object") as Picked[]) : [];
      } catch {
        picked = [];
      }
    }
    return `${open}>${logoBandHtml(all, picked, media)}</ul>`;
  });
}
