import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { storeSiteFile } from "@/lib/sites/files";
import { siteMedia } from "@/lib/sites/renderer";
import { requireEditableSite } from "@/lib/sites/site-edit-db";
import { guardSiteAdmin } from "@/lib/sites/access";

export const runtime = "nodejs";

/*
 * Pictures for the customer's own editor ("Ret hjemmesiden" in /kunde, lib/sites/site-edit.ts). Only a customer
 * login that may correct this site (its own deal, role owner or staff); see requireEditableSite.
 *
 *  GET ?f=/site/...: one of the site's own pictures, to show in the editor (also to the team, viewing as the customer).
 *  POST (form field "file"): a new picture - only a picture (never a PDF or SVG), decoded and made again by sharp
 *  without EXIF (lib/sites/files.ts). Limited per address and per login, as anybody's upload is untrusted.
 */

const MAX = 8 * 1024 * 1024;
/** New pictures per login a day. */
const PER_DAY = 40;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  // The customer - or the team, looking at the customer's page as them (/kunde?som=).
  const at = (await requireEditableSite(id)) ?? ((await guardSiteAdmin()) ? { site: await prisma.site.findUnique({ where: { id }, select: { slug: true } }) } : null);
  if (!at?.site) return new Response(null, { status: 404 });
  const f = new URL(request.url).searchParams.get("f") ?? "";
  if (!f.startsWith("/site/") || f.length > 300 || f.endsWith(".pdf")) return new Response(null, { status: 404 });
  const file = await siteMedia(at.site.slug, f.slice("/site/".length));
  if (!file || !file.type.startsWith("image/") || file.type === "image/svg+xml") return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.body), { headers: { "content-type": file.type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "Ikke tilladt." }, { status: 403 });
  if (tooManyFrom(request, "kunde-billede", 10)) return NextResponse.json({ error: "Vent lidt, og prøv igen." }, { status: 429 });
  const at = await requireEditableSite((await params).id);
  if (!at) return NextResponse.json({ error: "Hjemmesiden findes ikke." }, { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX + 100_000) return NextResponse.json({ error: "Billedet er for stort (højst 8 MB)." }, { status: 413 });
  const who = `kunde:${at.customer.id}`;
  if ((await prisma.siteFile.count({ where: { createdByName: who, createdAt: { gte: new Date(Date.now() - 86_400_000) } } })) >= PER_DAY) return NextResponse.json({ error: "Det er mange billeder på et døgn. Prøv igen i morgen." }, { status: 429 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Vælg et billede." }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "Billedet er for stort (højst 8 MB)." }, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return NextResponse.json({ error: "Det skal være et billede (JPG, PNG, WebP eller AVIF)." }, { status: 400 });
  try {
    const row = await storeSiteFile(at.site.id, (file.name || "billede").slice(0, 120), bytes, who);
    return NextResponse.json({ ok: true, url: row.url, width: row.width, height: row.height });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Billedet kunne ikke gemmes." }, { status: 400 });
  }
}
