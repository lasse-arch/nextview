import "server-only";
import type { SiteBlock, SiteContent } from "@/lib/sites/content";
import { renderer } from "@/lib/sites/renderer";

/**
 * Whether one block written by nextviewAI fits the engine's contract: the block is filled with stand-ins (so empty
 * pictures and texts don't count) and checked alone on the site. Used by the design import and the ad landing pages.
 */
export async function blockFits(draft: SiteContent, block: SiteBlock): Promise<boolean> {
  const stand = (v: unknown, key = ""): unknown =>
    typeof v === "string" ? (v ? v : key === "src" ? "/site/import.jpg" : key === "href" ? "#" : key === "date" ? "2026-01-01" : "x") : Array.isArray(v) ? v.map((x) => stand(x)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stand(x, k)])) : v;
  const test = structuredClone(draft);
  const home = test.pages.find((p) => p.slug === "") ?? test.pages[0];
  if (!home) return false;
  home.blocks = [stand(block) as SiteBlock];
  test.pages = [home];
  const r = (await renderer()).check(test);
  return r.ok || !r.issues.some((i) => i.path.startsWith("pages.0.blocks.0"));
}
