"use server";

import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { memoriesOf, rememberNote } from "@/lib/sites/ai-memory";
import type { MemoryNote } from "@/lib/sites/ai-memory-shared";

/** nextviewAI's memory for a site (its own notes and those for every site), for Strategi. */
export async function listSiteMemory(siteId: string): Promise<MemoryNote[]> {
  if (!(await guardSiteAdmin())) return [];
  return memoriesOf(String(siteId));
}

export async function addSiteMemory(siteId: string, text: string, shared: boolean): Promise<{ ok: true; notes: MemoryNote[] } | { ok: false; error: string }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { id: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Skriv det, nextviewAI skal huske." };
  try {
    await rememberNote(shared ? null : site.id, text, user.name);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Kunne ikke gemme." };
  }
  return { ok: true, notes: await memoriesOf(site.id) };
}

export async function forgetSiteMemory(siteId: string, id: string): Promise<MemoryNote[]> {
  if (!(await guardSiteAdmin())) return [];
  // Only a note this site can see: its own, or one for every site.
  await prisma.siteAiMemory.deleteMany({ where: { id: String(id), OR: [{ siteId: String(siteId) }, { siteId: null }] } });
  return memoriesOf(String(siteId));
}
