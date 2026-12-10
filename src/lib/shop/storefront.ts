import "server-only";

/*
 * Headless webshop: reads a Shopify shop's catalogue through the Storefront API
 * (products, variants, collections) and turns it into our own plain shape, which
 * the site engine renders as server-made HTML. The Storefront API is Shopify's
 * public, read-only API for shop fronts: its token is meant to sit in a browser,
 * so it is not a secret (unlike the Admin API token, which lives only in Vercel).
 *
 * Everything that comes back is outside content: strings are cut to size, only
 * https pictures on Shopify's CDN are kept and handles must be plain slugs, so a
 * product can never put markup or a foreign link into a page.
 *
 * Until a real shop is connected, `MOCK_SHOP` (Shopify's public test shop,
 * mock.shop) is used for development and tests.
 */

export type ShopSource = { endpoint: string; token?: string };

export const MOCK_SHOP: ShopSource = { endpoint: "https://mock.shop/api" };

/** The Storefront API endpoint of a shop (e.g. dekarl.myshopify.com) and its public token. */
export function shopSource(domain: string, token: string, version = "2026-10"): ShopSource {
  const d = domain.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(d)) throw new Error("Butikken skal angives som navn.myshopify.com.");
  if (!/^[a-f0-9]{32}$/i.test(token)) throw new Error("Storefront-nøglen har ikke det rigtige format.");
  return { endpoint: `https://${d}/api/${version}/graphql.json`, token };
}

export type ShopImage = { src: string; alt: string; width?: number; height?: number };
export type ShopVariant = {
  id: string;
  title: string;
  sku: string;
  barcode: string;
  available: boolean;
  price: number;
  compareAt?: number;
  options: Record<string, string>;
  image?: ShopImage;
};
export type ShopProduct = {
  id: string;
  handle: string;
  title: string;
  vendor: string;
  type: string;
  description: string;
  seoTitle?: string;
  seoDescription?: string;
  tags: string[];
  images: ShopImage[];
  options: { name: string; values: string[] }[];
  variants: ShopVariant[];
  collections: string[];
  updatedAt: string;
  currency: string;
};
export type ShopCollection = { handle: string; title: string; description: string; seoTitle?: string; seoDescription?: string; image?: ShopImage };
export type ShopCatalog = { shop: { name: string; currency: string }; products: ShopProduct[]; collections: ShopCollection[] };

const HANDLE = /^[a-z0-9][a-z0-9-]{0,199}$/;
const IMG = /^https:\/\/cdn\.shopify\.com\/[^\s"'<>\\]{1,600}$/;
const GID = /^gid:\/\/shopify\/[A-Za-z]+\/[A-Za-z0-9-]{1,80}(\?[A-Za-z0-9=&_.-]{0,80})?$/;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const money = (v: unknown) => {
  const n = Number((v as { amount?: unknown } | null)?.amount);
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : undefined;
};
const image = (v: unknown, fallbackAlt: string): ShopImage | undefined => {
  const r = v as { url?: unknown; altText?: unknown; width?: unknown; height?: unknown } | null;
  if (!r || typeof r.url !== "string" || !IMG.test(r.url)) return undefined;
  const w = Number(r.width);
  const h = Number(r.height);
  return { src: r.url, alt: text(r.altText, 200) || fallbackAlt, ...(w > 0 && h > 0 ? { width: Math.round(w), height: Math.round(h) } : {}) };
};

async function gql<T>(src: ShopSource, query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(src.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...(src.token ? { "X-Shopify-Storefront-Access-Token": src.token } : {}) },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`Shopify svarede ${res.status}.`);
  const body = (await res.json()) as { data?: T; errors?: unknown[] };
  if (!body.data) throw new Error("Shopify svarede uden data.");
  return body.data;
}

const PRODUCT_FIELDS = `
  id handle title vendor productType description updatedAt tags
  seo { title description }
  images(first: 12) { nodes { url altText width height } }
  options { name optionValues { name } }
  collections(first: 20) { nodes { handle } }
  variants(first: 100) { nodes {
    id title sku barcode availableForSale
    price { amount currencyCode } compareAtPrice { amount }
    selectedOptions { name value }
    image { url altText width height }
  } }`;

type RawProduct = Record<string, unknown> & {
  images?: { nodes?: unknown[] };
  options?: { name?: unknown; optionValues?: { name?: unknown }[] }[];
  collections?: { nodes?: { handle?: unknown }[] };
  variants?: { nodes?: Record<string, unknown>[] };
  seo?: { title?: unknown; description?: unknown };
  tags?: unknown;
};

export function productOf(p: RawProduct): ShopProduct | null {
  const handle = typeof p.handle === "string" && HANDLE.test(p.handle) ? p.handle : null;
  const id = typeof p.id === "string" && GID.test(p.id) ? p.id : null;
  const title = text(p.title, 200);
  if (!handle || !id || !title) return null;
  const variants: ShopVariant[] = [];
  let currency = "DKK";
  for (const v of p.variants?.nodes ?? []) {
    const vid = typeof v.id === "string" && GID.test(v.id) ? v.id : null;
    const price = money(v.price);
    if (!vid || price === undefined) continue;
    const cur = text((v.price as { currencyCode?: unknown })?.currencyCode, 3);
    if (/^[A-Z]{3}$/.test(cur)) currency = cur;
    const options: Record<string, string> = {};
    for (const o of (Array.isArray(v.selectedOptions) ? v.selectedOptions : []).slice(0, 5) as { name?: unknown; value?: unknown }[]) {
      const k = text(o.name, 40);
      if (k) options[k] = text(o.value, 80);
    }
    const compareAt = money(v.compareAtPrice);
    variants.push({
      id: vid,
      title: text(v.title, 160),
      sku: text(v.sku, 80),
      barcode: text(v.barcode, 40),
      available: v.availableForSale === true,
      price,
      ...(compareAt && compareAt > price ? { compareAt } : {}),
      options,
      ...(image(v.image, title) ? { image: image(v.image, title) } : {}),
    });
  }
  if (!variants.length) return null;
  return {
    id,
    handle,
    title,
    vendor: text(p.vendor, 120),
    type: text(p.productType, 120),
    description: text(p.description, 5000),
    seoTitle: text(p.seo?.title, 120) || undefined,
    seoDescription: text(p.seo?.description, 320) || undefined,
    tags: (Array.isArray(p.tags) ? p.tags : []).map((t) => text(t, 60)).filter(Boolean).slice(0, 30),
    images: (p.images?.nodes ?? []).map((i) => image(i, title)).filter((i): i is ShopImage => !!i),
    options: (p.options ?? []).slice(0, 5).map((o) => ({ name: text(o.name, 40), values: (o.optionValues ?? []).map((x) => text(x.name, 80)).filter(Boolean).slice(0, 100) })).filter((o) => o.name),
    variants,
    collections: (p.collections?.nodes ?? []).map((c) => (typeof c.handle === "string" && HANDLE.test(c.handle) ? c.handle : "")).filter(Boolean),
    updatedAt: typeof p.updatedAt === "string" && !Number.isNaN(Date.parse(p.updatedAt)) ? new Date(p.updatedAt).toISOString() : new Date(0).toISOString(),
    currency,
  };
}

/** One product by handle (used when a webhook says it changed). */
export async function fetchProduct(src: ShopSource, handle: string): Promise<ShopProduct | null> {
  if (!HANDLE.test(handle)) return null;
  const data = await gql<{ product: RawProduct | null }>(src, `query P($h: String!) { product(handle: $h) { ${PRODUCT_FIELDS} } }`, { h: handle });
  return data.product ? productOf(data.product) : null;
}

/** The whole catalogue, page by page (at most `maxProducts`, to keep a run bounded). */
export async function fetchCatalog(src: ShopSource, maxProducts = 20_000): Promise<ShopCatalog> {
  const products: ShopProduct[] = [];
  let after: string | null = null;
  let shopName = "";
  for (let page = 0; page < 400 && products.length < maxProducts; page++) {
    const data: {
      shop?: { name?: unknown };
      products: { nodes: RawProduct[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
    } = await gql(src, `query C($after: String) { shop { name } products(first: 50, after: $after) { nodes { ${PRODUCT_FIELDS} } pageInfo { hasNextPage endCursor } } }`, { after });
    shopName ||= text(data.shop?.name, 120);
    for (const p of data.products.nodes) {
      const made = productOf(p);
      if (made) products.push(made);
    }
    if (!data.products.pageInfo.hasNextPage || !data.products.pageInfo.endCursor) break;
    after = data.products.pageInfo.endCursor;
  }
  const cdata = await gql<{ collections: { nodes: Record<string, unknown>[] } }>(
    src,
    `{ collections(first: 250) { nodes { handle title description seo { title description } image { url altText width height } } } }`,
    {},
  );
  const collections: ShopCollection[] = [];
  for (const c of cdata.collections.nodes) {
    const handle = typeof c.handle === "string" && HANDLE.test(c.handle) ? c.handle : null;
    const title = text(c.title, 160);
    if (!handle || !title) continue;
    const seo = c.seo as { title?: unknown; description?: unknown } | undefined;
    const img = image(c.image, title);
    collections.push({ handle, title, description: text(c.description, 3000), seoTitle: text(seo?.title, 120) || undefined, seoDescription: text(seo?.description, 320) || undefined, ...(img ? { image: img } : {}) });
  }
  return { shop: { name: shopName, currency: products[0]?.currency ?? "DKK" }, products: products.slice(0, maxProducts), collections };
}

