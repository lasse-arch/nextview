/*
 * Puts the tours' files back from R2 (lib/offsite-files.ts) into a new Vercel
 * Blob store, if the old one is lost - and points the database at them.
 *
 *   1. Make a new Blob store in Vercel and copy its BLOB_READ_WRITE_TOKEN.
 *   2. R2_BACKUP_ACCOUNT_ID=… R2_BACKUP_ACCESS_KEY_ID=… R2_BACKUP_SECRET_ACCESS_KEY=… R2_BACKUP_BUCKET=… R2_BACKUP_EU=1 \
 *      BLOB_READ_WRITE_TOKEN=<new store> DATABASE_URL=<Arpo's database> npx tsx scripts/restore-files.ts [--dry-run]
 *   3. Put the new token in Vercel as BLOB_READ_WRITE_TOKEN, and publish the tours again ("Opdater alle udgivne tours").
 *
 * Each file goes back under its own path (the newest copy when there are
 * several); then every text and JSON column that holds the old store's
 * address gets the new one (same path, new host). Signed contracts are in
 * R2 under contracts/ - they are PDFs to keep, nothing to put back.
 */
import { put } from "@vercel/blob";
import { PrismaClient } from "@prisma/client";
import { r2Get, r2List } from "../src/lib/r2";

async function main() {
  const dry = process.argv.includes("--dry-run");
  const objects = await r2List("files/");
  // files/<upload ms>/<path> - the newest copy of each path.
  const newest = new Map<string, { key: string; ms: number }>();
  for (const o of objects) {
    const m = /^files\/(\d+)\/(.+)$/.exec(o.key);
    if (!m) continue;
    const ms = Number(m[1]);
    if ((newest.get(m[2])?.ms ?? -1) < ms) newest.set(m[2], { key: o.key, ms });
  }
  console.log(`${newest.size} filer i R2${dry ? " (prøvekørsel - intet ændres)" : ""}`);
  if (dry) return;

  let newHost = "";
  let n = 0;
  for (const [path, { key }] of newest) {
    const body = await r2Get(key);
    const blob = await put(path, body, { access: "public", addRandomSuffix: false, allowOverwrite: true });
    newHost ||= new URL(blob.url).host;
    if (++n % 50 === 0) console.log(`${n}/${newest.size}`);
  }
  if (!newHost) return console.log("Ingen filer lagt tilbage.");

  const prisma = new PrismaClient();
  const rows = await prisma.tourFile.findMany({ where: { url: { contains: ".blob.vercel-storage.com" } }, select: { url: true } });
  const oldHosts = [...new Set(rows.map((r) => new URL(r.url!).host))].filter((h) => h !== newHost);
  const columns = await prisma.$queryRawUnsafe<{ t: string; c: string; json: boolean }[]>(
    `SELECT table_name AS t, column_name AS c, data_type IN ('json','jsonb') AS json FROM information_schema.columns
     WHERE table_schema = 'public' AND data_type IN ('text','character varying','json','jsonb')`
  );
  const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
  for (const old of oldHosts) {
    for (const { t, c, json } of columns) {
      const col = json ? `${q(c)}::text` : q(c);
      const set = json ? `replace(${col}, $1, $2)::jsonb` : `replace(${col}, $1, $2)`;
      const changed = await prisma.$executeRawUnsafe(`UPDATE ${q(t)} SET ${q(c)} = ${set} WHERE ${col} LIKE '%' || $1 || '%'`, old, newHost);
      if (changed) console.log(`${t}.${c}: ${changed} rækker peger nu på ${newHost}`);
    }
  }
  await prisma.$disconnect();
  console.log(`Færdig: ${n} filer lagt tilbage.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
