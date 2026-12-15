import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { shareAllows } from "@/lib/sites/own-share";
import { previewPage } from "@/lib/sites/preview";
import { engineFile, siteMedia } from "@/lib/sites/renderer";
import { OWN_SITE_SLUG } from "@/lib/sites/own-site";

export const runtime = "nodejs";

/*
 * The temporary link to the new nextview360.dk (/se/<token>/…, made in the
 * Website-builder, lib/sites/own-share.ts): site #0's newest saved version
 * rendered by the engine like the team's /web/ - never the draft. _e/… are
 * the engine's styles and fonts, _m/… the site's pictures; formular answers
 * the site's forms without keeping or sending anything. Every request checks
 * the link (and that it hasn't run out); read-only, closed to Google, no
 * referrer sent on (so the link doesn't travel), and a limit per address.
 */

const SEGMENT = /^[a-z0-9-]{1,60}$/;
const HEADERS = { "x-robots-tag": "noindex, nofollow", "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const notFound = () => new Response("Linket virker ikke længere.", { status: 404, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8" } });
const slowDown = () => new Response("For mange forespørgsler. Prøv igen om et minut.", { status: 429, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8", "retry-after": "60" } });

export async function GET(request: Request, { params }: { params: Promise<{ token: string; rest?: string[] }> }) {
  const { token, rest = [] } = await params;
  // A page asks for its styles, fonts and pictures too - room for fast clicking, not for a script.
  if (tooManyFrom(request, "se-hjemmeside", 400)) return slowDown();
  if (!(await shareAllows(token))) return notFound();
  const base = `/se/${token}`;

  if (rest[0] === "_e" || rest[0] === "_m") {
    const file = rest[0] === "_m" ? await siteMedia(OWN_SITE_SLUG, rest.slice(1).join("/")) : await engineFile(rest.slice(1).join("/"));
    if (!file) return notFound();
    const headers: Record<string, string> = { "content-type": file.type, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" };
    if (rest[0] === "_m") headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    return new Response(new Uint8Array(file.body), { headers });
  }

  if (!rest.every((p) => SEGMENT.test(p))) return notFound();
  const site = await prisma.site.findUnique({ where: { slug: OWN_SITE_SLUG }, select: { id: true } });
  const newest = site ? await prisma.siteVersion.findFirst({ where: { siteId: site.id }, orderBy: { number: "desc" }, select: { content: true } }) : null;
  if (!site || !newest) return notFound();
  const res = await previewPage(site.id, newest.content, base, rest, { files: `${base}/_e`, media: `${base}/_m`, endpoint: `${base}/formular` });
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

/** The site's forms behind the link: answered like the real ones, nothing kept or sent. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string; rest?: string[] }> }) {
  const { token, rest = [] } = await params;
  if (tooManyFrom(request, "se-formular", 20)) return slowDown();
  if (rest.join("/") !== "formular" || !(await shareAllows(token))) return NextResponse.json({ error: "Findes ikke." }, { status: 404, headers: HEADERS });
  return NextResponse.json({ ok: true, preview: true }, { headers: HEADERS });
}
