import "server-only";
import { list } from "@vercel/blob";
import { getInternalState, setInternalState } from "@/lib/integration-settings";
import { r2Put, r2Ready } from "@/lib/r2";

/*
 * The tours' files (pictures, videos, sound - everything in Vercel Blob except
 * the backups, which go their own way) copied to the same R2 bucket as the
 * backups, on the separate Cloudflare account. Only what's new since last
 * time; each file under files/<upload time>/<its Blob path>, never overwritten
 * (a bucket lock keeps them). Runs every few hours (/api/cron/files-offsite)
 * for at most a few minutes, so a big first copy simply takes a few runs.
 * scripts/restore-files.ts puts them back into a new Blob store.
 */

export type FilesOffsiteStatus = { at: string; cursor: string | null; copied: number; bytes: number; pending: number; error: string | null };

export async function filesOffsiteStatus(): Promise<FilesOffsiteStatus | null> {
  const raw = await getInternalState("FILES_OFFSITE");
  try {
    return raw ? (JSON.parse(raw) as FilesOffsiteStatus) : null;
  } catch {
    return null;
  }
}

const MAX = 250 * 1024 * 1024;

export async function copyFilesOffsite(budgetMs = 240_000): Promise<FilesOffsiteStatus | null> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!r2Ready() || !token) return null;
  const started = Date.now();
  const prev = await filesOffsiteStatus();
  const state: FilesOffsiteStatus = { at: "", cursor: prev?.cursor ?? null, copied: prev?.copied ?? 0, bytes: prev?.bytes ?? 0, pending: 0, error: null };

  const blobs: { url: string; pathname: string; size: number; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ cursor, token, limit: 1000 });
    blobs.push(...page.blobs.filter((b) => !b.pathname.startsWith("backups/")));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  // ">=": files uploaded in the same millisecond as the last one copied are tried again - R2 answers "already there".
  const since = state.cursor ? new Date(state.cursor).getTime() : 0;
  const todo = blobs.filter((b) => b.uploadedAt.getTime() >= since).sort((a, b) => a.uploadedAt.getTime() - b.uploadedAt.getTime());

  let done = 0;
  for (const b of todo) {
    if (Date.now() - started > budgetMs) break;
    try {
      const url = new URL(b.url);
      // Only Vercel Blob's own addresses - the list comes from Vercel, but nothing else is ever fetched here.
      if (url.protocol !== "https:" || !url.hostname.endsWith(".blob.vercel-storage.com")) throw new Error(`ukendt adresse for ${b.pathname}`);
      if (b.size > MAX) throw new Error(`${b.pathname} er over 250 MB`);
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`Blob svarede ${res.status} for ${b.pathname}`);
      const body = Buffer.from(await res.arrayBuffer());
      const r = await r2Put(`files/${b.uploadedAt.getTime()}/${b.pathname}`, body, res.headers.get("content-type") ?? "application/octet-stream");
      if (r === "ok") {
        state.copied++;
        state.bytes += body.length;
      }
      state.cursor = b.uploadedAt.toISOString();
      done++;
    } catch (err) {
      state.error = (err instanceof Error ? err.message : String(err)).slice(0, 200);
      break;
    }
  }
  state.pending = todo.length - done;
  state.at = new Date().toISOString();
  await setInternalState("FILES_OFFSITE", JSON.stringify(state));
  return state;
}
