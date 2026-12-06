import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/*
 * Site #0 (nextview360.dk) also lives as a file with the engine
 * (site-engine/sites/nextview360.json) - that's where bigger changes made in
 * development land (e.g. moving the hand-written pages in). The production
 * database can't be written from development, so the Website-builder offers
 * the file as a new version whenever it holds something not brought in yet;
 * the version's note carries the file's tag, so the same file is only
 * offered once.
 */

export const OWN_SITE_SLUG = "nextview360";

export async function ownSiteFile(): Promise<{ raw: unknown; tag: string; pages: number } | null> {
  const text = await readFile(path.join(process.cwd(), "site-engine", "sites", `${OWN_SITE_SLUG}.json`), "utf8").catch(() => null);
  if (!text) return null;
  const raw = JSON.parse(text) as { pages?: unknown[] };
  return { raw, tag: createHash("sha256").update(text).digest("hex").slice(0, 10), pages: raw.pages?.length ?? 0 };
}

/** The note a version brought in from the file gets - with the tag, so it isn't offered again. */
export const ownFileNote = (tag: string) => `Hentet fra motorens indholdsfil (${tag})`;
