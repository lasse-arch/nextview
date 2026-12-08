import "server-only";
import { randomBytes } from "node:crypto";
import { safeFetch } from "@/lib/safe-fetch";

/*
 * IndexNow: when a site that is open to Google is published, Bing, Yandex and the others that share IndexNow are told
 * at once which pages changed (Google does not use it; it reads the sitemap). The key is the site's own, published as
 * /<key>.txt with the site, so the search engines know the ping comes from whoever owns the domain. Best effort: a
 * failed ping never stops a publication.
 */

export const newIndexNowKey = () => randomBytes(16).toString("hex");
export const isIndexNowKey = (k: unknown): k is string => typeof k === "string" && /^[a-f0-9]{32}$/.test(k);

type Page = { slug: string } & Record<string, unknown>;
type Content = { pages?: Page[] } & Record<string, unknown>;
const pathOf = (slug: string) => (slug ? `/${slug}` : "/");

/**
 * The page addresses that changed from one published version to the next: all of them when there was none before or
 * anything outside the pages changed (design, menu, contact details are on every page), else the pages that differ.
 */
export function changedPaths(prev: Content | null, next: Content, paths: string[]): string[] {
  if (!prev) return paths;
  const { pages: a = [], ...restA } = prev;
  const { pages: b = [], ...restB } = next;
  if (JSON.stringify(restA) !== JSON.stringify(restB)) return paths;
  const before = new Map(a.map((p) => [p.slug, JSON.stringify(p)]));
  const changed = new Set(b.filter((p) => before.get(p.slug) !== JSON.stringify(p)).map((p) => pathOf(p.slug)));
  return paths.filter((p) => changed.has(p));
}

/** Tells IndexNow about these addresses on the domain. Returns what happened, in Danish, for the log. */
export async function pingIndexNow(domain: string, key: string, paths: string[]): Promise<string> {
  if (!paths.length) return "Ingen sider ændret.";
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || !isIndexNowKey(key)) return "Intet domæne eller nøgle.";
  const urlList = paths.slice(0, 10_000).map((p) => `https://${domain}${p}`);
  try {
    const res = await safeFetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: domain, key, keyLocation: `https://${domain}/${key}.txt`, urlList }),
      signal: AbortSignal.timeout(10_000),
      maxRedirects: 0,
    });
    return res.status < 300 ? `${urlList.length} ${urlList.length === 1 ? "side" : "sider"} meldt til IndexNow.` : `IndexNow svarede ${res.status}.`;
  } catch {
    return "IndexNow kunne ikke nås.";
  }
}
