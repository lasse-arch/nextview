import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guardDesign } from "@/lib/sites/design-db";
import { previewPage } from "@/lib/sites/preview";
import { engineFile, siteMedia } from "@/lib/sites/renderer";

export const runtime = "nodejs";

/*
 * The pages of a design round as the customer sees them (/udkast/<key>/…):
 * r<n>/<direction>/<page…> is round n's copy of the site in that direction,
 * rendered by the engine like the preview; _e/… the engine's styles and fonts,
 * _m/… the site's pictures; formular answers the site's forms without keeping
 * anything. Every request asks guardDesign (the secret link or the
 * customer's own login). Read-only, closed to Google, never counted.
 */

const ROUND = /^r(\d{1,4})$/;
const KEY = /^[A-Za-z0-9_-]{1,40}$/;
const SEGMENT = /^[a-z0-9-]{1,60}$/;
const notFound = () => new Response("Findes ikke.", { status: 404, headers: { "x-robots-tag": "noindex, nofollow", "cache-control": "private, no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ key: string; rest: string[] }> }) {
  const { key, rest } = await params;
  const access = await guardDesign(key);
  if (!access) return notFound();
  const base = `/udkast/${key}`;

  if (rest[0] === "_e" || rest[0] === "_m") {
    const file = rest[0] === "_m" ? await siteMedia(access.site.slug, rest.slice(1).join("/")) : await engineFile(rest.slice(1).join("/"));
    if (!file) return notFound();
    const headers: Record<string, string> = { "content-type": file.type, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" };
    if (rest[0] === "_m") headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    return new Response(new Uint8Array(file.body), { headers });
  }

  const n = ROUND.exec(rest[0] ?? "");
  const dir = rest[1] ?? "";
  const path = rest.slice(2);
  if (!n || !KEY.test(dir) || !path.every((p) => SEGMENT.test(p))) return notFound();
  const round = await prisma.siteDesignRound.findUnique({ where: { siteId_number: { siteId: access.site.id, number: Number(n[1]) } }, select: { content: true, directions: true } });
  if (!round?.content || !round.directions.includes(dir)) return notFound();
  // The round's copy, in the direction asked for.
  const content = { ...(round.content as Record<string, unknown>), theme: dir };
  return previewPage(access.site.id, content, `${base}/r${n[1]}/${dir}`, path, { files: `${base}/_e`, media: `${base}/_m`, endpoint: `${base}/formular` });
}

/** The site's forms in a design round: answered like the real ones, nothing kept or sent. */
export async function POST(_request: Request, { params }: { params: Promise<{ key: string; rest: string[] }> }) {
  const { key, rest } = await params;
  if (rest.join("/") !== "formular" || !(await guardDesign(key))) return NextResponse.json({ error: "Findes ikke." }, { status: 404 });
  return NextResponse.json({ ok: true, preview: true });
}
