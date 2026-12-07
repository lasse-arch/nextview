import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guardReview } from "@/lib/sites/review-db";
import { previewPage } from "@/lib/sites/preview";
import { engineFile, siteMedia } from "@/lib/sites/renderer";

export const runtime = "nodejs";

/*
 * The pages of a review as the customer sees them (/gennemsyn/<key>/…):
 * v<n>/<page…> is saved version n of the site - only a version that was sent
 * to the customer - rendered by the engine like the preview; _e/… the
 * engine's styles and fonts, _m/… the site's pictures; formular answers the
 * site's forms without keeping anything. Every request asks guardReview (the
 * secret link or the customer's own login). Read-only, closed to Google, never counted.
 */

const VERSION = /^v(\d{1,6})$/;
const SEGMENT = /^[a-z0-9-]{1,60}$/;
const notFound = () => new Response("Findes ikke.", { status: 404, headers: { "x-robots-tag": "noindex, nofollow", "cache-control": "private, no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ key: string; rest: string[] }> }) {
  const { key, rest } = await params;
  const access = await guardReview(key);
  if (!access) return notFound();
  const base = `/gennemsyn/${key}`;

  if (rest[0] === "_e" || rest[0] === "_m") {
    const file = rest[0] === "_m" ? await siteMedia(access.site.slug, rest.slice(1).join("/")) : await engineFile(rest.slice(1).join("/"));
    if (!file) return notFound();
    const headers: Record<string, string> = { "content-type": file.type, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" };
    if (rest[0] === "_m") headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    return new Response(new Uint8Array(file.body), { headers });
  }

  const n = VERSION.exec(rest[0] ?? "");
  const path = rest.slice(1);
  if (!n || !path.every((p) => SEGMENT.test(p))) return notFound();
  const number = Number(n[1]);
  const sent = await prisma.siteReview.findUnique({ where: { siteId_version: { siteId: access.site.id, version: number } }, select: { id: true } });
  const v = sent ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: access.site.id, number } }, select: { content: true } }) : null;
  if (!v) return notFound();
  return previewPage(access.site.id, v.content, `${base}/v${number}`, path, { files: `${base}/_e`, media: `${base}/_m`, endpoint: `${base}/formular` });
}

/** The site's forms in a review: answered like the real ones, nothing kept or sent. */
export async function POST(_request: Request, { params }: { params: Promise<{ key: string; rest: string[] }> }) {
  const { key, rest } = await params;
  if (rest.join("/") !== "formular" || !(await guardReview(key))) return NextResponse.json({ error: "Findes ikke." }, { status: 404 });
  return NextResponse.json({ ok: true, preview: true });
}
