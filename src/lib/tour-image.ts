import "server-only";
import { prisma } from "@/lib/db";

/** One of our own stored tour files (never an address from outside - so this can't be used to fetch anything else). */
export async function ourTourImage(src: string): Promise<Buffer | null> {
  const id = /^\/api\/tour-files\/([\w-]+)$/.exec(src)?.[1];
  const row = await prisma.tourFile.findFirst({ where: id ? { id } : { url: src }, select: { data: true, url: true, contentType: true } });
  if (!row || !row.contentType.startsWith("image/")) return null;
  if (row.data) return Buffer.from(row.data);
  if (!row.url) return null;
  const res = await fetch(row.url, { signal: AbortSignal.timeout(60_000) });
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
