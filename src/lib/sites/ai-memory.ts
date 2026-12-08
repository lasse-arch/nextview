import "server-only";
import { prisma } from "@/lib/db";
import type { MemoryNote } from "./ai-memory-shared";

export type { MemoryNote };

/*
 * nextviewAI's memory in the Website-builder: short notes about one customer ("De siger altid De", "Nævn aldrig
 * priser") and notes for every site ("Vi skriver aldrig 'løsninger'"). The team writes them in Strategi, or says yes
 * when nextviewAI asks "Skal jeg huske det?". Every place nextviewAI writes for a site reads them (memoryFor):
 * blocks, design bids, the SEO agent and the monthly and before-and-after reports.
 */

export const MEMORY_MAX = 300;
const PER_SITE = 60;
const SHARED = 60;


export async function memoriesOf(siteId: string): Promise<MemoryNote[]> {
  const rows = await prisma.siteAiMemory.findMany({ where: { OR: [{ siteId }, { siteId: null }] }, orderBy: { createdAt: "asc" }, take: PER_SITE + SHARED });
  return rows.map((r) => ({ id: r.id, text: r.text, shared: r.siteId === null, createdBy: r.createdBy, createdAt: r.createdAt.toISOString() }));
}

/** The notes as a block for nextviewAI's message, or "" when there are none. */
export async function memoryFor(siteId: string): Promise<string> {
  const notes = await memoriesOf(siteId).catch(() => []);
  if (!notes.length) return "";
  const shared = notes.filter((n) => n.shared).map((n) => `- ${n.text}`);
  const own = notes.filter((n) => !n.shared).map((n) => `- ${n.text}`);
  return [
    "<hukommelse>",
    "Det her har Nextview360's team bedt dig huske. Følg det, også når andet i beskeden peger en anden vej (men find stadig aldrig på fakta).",
    ...(shared.length ? ["For alle sider:", ...shared] : []),
    ...(own.length ? ["Om denne kunde:", ...own] : []),
    "</hukommelse>",
  ].join("\n");
}

/** Saves a note unless the same one is already there. Returns false when there was nothing new to save. */
export async function rememberNote(siteId: string | null, text: string, by: string): Promise<boolean> {
  const t = text.replace(/\s+/g, " ").trim().slice(0, MEMORY_MAX);
  if (!t) return false;
  if (await prisma.siteAiMemory.findFirst({ where: { siteId, text: t }, select: { id: true } })) return false;
  const count = await prisma.siteAiMemory.count({ where: { siteId } });
  if (count >= (siteId ? PER_SITE : SHARED)) throw new Error("Hukommelsen er fuld. Slet noget, før der kan huskes mere.");
  await prisma.siteAiMemory.create({ data: { siteId, text: t, createdBy: by } });
  return true;
}
