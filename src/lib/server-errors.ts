import "server-only";
import { prisma } from "@/lib/db";

/*
 * The last server errors, so the "Der skete en fejl" page can tell an admin what actually went wrong (Next.js only
 * shows the browser a number, the digest). Kept in the database (IntegrationSetting SERVER_ERRORS): the 30 newest,
 * each with its message, the top of its stack and the page's path (no query string, no headers, no cookies).
 * Read only by admins (arpo/fejl).
 */

export type ServerError = { digest: string | null; message: string; stack: string; path: string; route: string; at: string };

const KEY = "SERVER_ERRORS";
const KEEP = 30;

export async function rememberServerError(e: Omit<ServerError, "at">): Promise<void> {
  try {
    const row = await prisma.integrationSetting.findUnique({ where: { key: KEY }, select: { value: true } });
    let list: ServerError[] = [];
    try {
      list = row?.value ? (JSON.parse(row.value) as ServerError[]) : [];
    } catch {
      list = [];
    }
    list = [{ ...e, at: new Date().toISOString() }, ...list].slice(0, KEEP);
    const value = JSON.stringify(list);
    await prisma.integrationSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  } catch {
    // Never an error about the error.
  }
}

export async function serverErrors(): Promise<ServerError[]> {
  const row = await prisma.integrationSetting.findUnique({ where: { key: KEY }, select: { value: true } });
  try {
    return row?.value ? (JSON.parse(row.value) as ServerError[]) : [];
  } catch {
    return [];
  }
}
