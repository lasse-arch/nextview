import type { ShopCollection, ShopProduct } from "./storefront";

/*
 * What Google reads on a headless shop page: one fixed address per product and
 * collection, and schema.org Product data with price, stock, brand and every
 * variant, so products can show with price in search results.
 */

export const productPath = (p: Pick<ShopProduct, "handle">) => `/vare/${p.handle}`;
export const collectionPath = (c: Pick<ShopCollection, "handle">) => `/kategori/${c.handle}`;

/** schema.org ProductGroup (a product with size/colour variants) as JSON-LD, safe to put in a script tag. */
export function productJsonLd(p: ShopProduct, origin: string): string {
  const url = `${origin}${productPath(p)}`;
  const varies = p.options.filter((o) => o.values.length > 1).map((o) => o.name.toLowerCase());
  const variesBy = varies.flatMap((n) => (/(size|st(ø|o)rrelse)/.test(n) ? ["https://schema.org/size"] : /(colou?r|farve)/.test(n) ? ["https://schema.org/color"] : []));
  const data = {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: p.title,
    url,
    productGroupID: p.handle,
    ...(p.description ? { description: p.description.slice(0, 1000) } : {}),
    ...(p.vendor ? { brand: { "@type": "Brand", name: p.vendor } } : {}),
    ...(p.images[0] ? { image: p.images.slice(0, 6).map((i) => i.src) } : {}),
    ...(variesBy.length ? { variesBy } : {}),
    hasVariant: p.variants.slice(0, 100).map((v) => {
      const size = Object.entries(v.options).find(([k]) => /(size|st(ø|o)rrelse)/i.test(k))?.[1];
      const color = Object.entries(v.options).find(([k]) => /(colou?r|farve)/i.test(k))?.[1];
      return {
        "@type": "Product",
        name: v.title && v.title !== "Default Title" ? `${p.title} - ${v.title}` : p.title,
        ...(v.sku ? { sku: v.sku } : {}),
        ...(/^\d{8}$|^\d{12,14}$/.test(v.barcode) ? { gtin: v.barcode } : {}),
        ...(size ? { size } : {}),
        ...(color ? { color } : {}),
        ...(v.image ? { image: v.image.src } : {}),
        offers: {
          "@type": "Offer",
          url: `${url}?variant=${encodeURIComponent(v.id.split("/").pop() ?? "")}`,
          price: v.price.toFixed(2),
          priceCurrency: p.currency,
          availability: v.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          itemCondition: "https://schema.org/NewCondition",
        },
      };
    }),
  };
  // "<" is escaped so no product text can close the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Sitemap entries for every product and collection. */
export function shopSitemap(products: ShopProduct[], collections: ShopCollection[], origin: string): { loc: string; lastmod?: string }[] {
  return [
    ...collections.map((c) => ({ loc: `${origin}${collectionPath(c)}` })),
    ...products.map((p) => ({ loc: `${origin}${productPath(p)}`, lastmod: p.updatedAt.slice(0, 10) })),
  ];
}

/**
 * Redirects from the old WooCommerce addresses: /produkt/<slug>/ and
 * /produkt-kategori/<a>/<b>/ go to the product or collection with the same
 * slug. Old addresses without a match are returned, so they can be mapped by hand
 * before going live (the project's biggest SEO risk).
 */
export function wooRedirects(oldPaths: string[], products: ShopProduct[], collections: ShopCollection[]): { redirects: [string, string][]; unmatched: string[] } {
  const byProduct = new Map(products.map((p) => [p.handle, productPath(p)]));
  const byCollection = new Map(collections.map((c) => [c.handle, collectionPath(c)]));
  const redirects: [string, string][] = [];
  const unmatched: string[] = [];
  for (const raw of oldPaths) {
    let path: string;
    try {
      path = decodeURIComponent(new URL(raw, "https://x.invalid").pathname).toLowerCase();
    } catch {
      continue;
    }
    const parts = path.split("/").filter(Boolean);
    const last = parts[parts.length - 1] ?? "";
    const to = parts[0] === "produkt" || parts[0] === "product" ? byProduct.get(last) : parts[0] === "produkt-kategori" || parts[0] === "product-category" ? byCollection.get(last) : undefined;
    if (to) redirects.push([path, to]);
    else unmatched.push(path);
  }
  return { redirects, unmatched };
}
