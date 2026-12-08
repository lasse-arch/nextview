"use server";

import { guardSiteAdmin } from "@/lib/sites/access";
import { readLimited, safeFetchTo } from "@/lib/safe-fetch";

/*
 * Webshop (the engine's "shop" block): fetches a Shopify shop's products from
 * its public product list (https://<shop>/products.json - the same as anyone
 * sees in the shop) and makes them cards: name, price, first picture and a
 * link to the product in the shop. The shop's data is outside content, so it
 * is cut to size and only https pictures and links on the shop itself are
 * kept (the block's contract checks the links again). Admins only, through
 * safe-fetch (public addresses only, checked on every redirect).
 */

const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const PER_MINUTE = 6;
const recent: number[] = [];

type Item = { name: string; price?: string; note?: string; image?: { src: string; alt: string }; href: string };
type Raw = { title?: unknown; handle?: unknown; body_html?: unknown; available?: unknown; variants?: { price?: unknown; available?: unknown }[]; images?: { src?: unknown }[] };

const plain = (v: unknown, max: number) =>
  typeof v === "string"
    ? v
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#160;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

const kroner = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? `${n.toLocaleString("da-DK", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} kr.` : undefined;
};

export async function shopifyProducts(domain: string, limit = 12): Promise<{ ok: true; store: string; items: Item[] } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  const now = Date.now();
  while (recent.length && recent[0] < now - 60_000) recent.shift();
  if (recent.length >= PER_MINUTE) return { ok: false, error: "Vent et øjeblik, og prøv igen." };
  recent.push(now);
  const store = String(domain ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (!HOST.test(store)) return { ok: false, error: "Skriv butikkens domæne, fx butik.dk eller navn.myshopify.com." };
  const n = Math.min(Math.max(Math.round(Number(limit) || 12), 1), 24);
  let body: { products?: Raw[] };
  try {
    const { res } = await safeFetchTo(`https://${store}/products.json?limit=${n}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12_000), maxRedirects: 3 });
    if (res.status === 404) return { ok: false, error: "Det ligner ikke en Shopify-butik (ingen produktliste)." };
    if (!res.ok) return { ok: false, error: `Butikken svarede ${res.status}.` };
    body = JSON.parse((await readLimited(res, 3_000_000)).toString("utf8")) as { products?: Raw[] };
  } catch {
    return { ok: false, error: "Kunne ikke hente butikkens varer. Er domænet rigtigt?" };
  }
  const items: Item[] = [];
  for (const p of Array.isArray(body?.products) ? body.products.slice(0, n) : []) {
    const name = plain(p.title, 120);
    const handle = typeof p.handle === "string" && /^[a-z0-9-]{1,200}$/i.test(p.handle) ? p.handle : null;
    if (!name || !handle) continue;
    const img = typeof p.images?.[0]?.src === "string" && /^https:\/\/[^\s"'<>]{1,480}$/.test(p.images[0].src) ? p.images[0].src : null;
    const soldOut = Array.isArray(p.variants) && p.variants.length > 0 && p.variants.every((v) => v.available === false);
    items.push({
      name,
      price: kroner(p.variants?.[0]?.price),
      ...(soldOut ? { note: "Udsolgt lige nu" } : {}),
      ...(img ? { image: { src: img, alt: name } } : {}),
      href: `https://${store}/products/${handle}`,
    });
  }
  if (!items.length) return { ok: false, error: "Butikken har ingen varer, vi kan se." };
  return { ok: true, store, items };
}
