"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { buildSiteFiles } from "@/lib/sites/publish";
import { checkAndStore } from "@/lib/sites/mobile-check";

/*
 * "Tjek på mobil nu": the mobile check (lib/sites/mobile-check.ts) on what is
 * being worked on - the draft, else the newest version - without publishing.
 * Admins only. Builds the files the same way a publication does.
 */

const running = new Set<string>();

export async function checkSiteOnMobile(siteId: string): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const id = String(siteId);
  const site = await prisma.site.findUnique({ where: { id }, select: { slug: true, draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { number: true, content: true } } } });
  if (!site || !site.versions[0]) return { ok: false, error: "Hjemmesiden findes ikke." };
  if (running.has(id)) return { ok: false, error: "Mobiltjekket kører allerede." };
  running.add(id);
  try {
    const files = await buildSiteFiles(site.slug, id, site.draft ?? site.versions[0].content, false).catch((err: unknown) => {
      const why = err instanceof Error ? err.message : "";
      throw new Error(site.draft ? `Kladden kan ikke bygges endnu, så den kan ikke tjekkes. ${why}` : why || "Siden kunne ikke bygges.");
    });
    const check = await checkAndStore(id, site.draft ? null : site.versions[0].number, files, user.name);
    return { ok: true, status: check.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 300) : "Mobiltjekket fejlede." };
  } finally {
    running.delete(id);
  }
}
