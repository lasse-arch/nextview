import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { storeSiteFile, UPLOAD_MAX } from "@/lib/sites/files";

export const runtime = "nodejs";

/*
 * POST (form field "file"): a picture or a PDF for the site, uploaded in the
 * Website-builder - checked, made smaller and stored (lib/sites/files.ts).
 * Returns its address for the content. kind=logo: a logo for the logo band, PNG or a plain SVG (drawn into a
 * picture here, never served as SVG). Admins only.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await guardSiteAdmin();
  if (!user) return NextResponse.json({ error: "Kun admin." }, { status: 401 });
  const { id } = await params;
  if (Number(request.headers.get("content-length") ?? 0) > UPLOAD_MAX + 100_000) return NextResponse.json({ error: "Filen er for stor (højst 25 MB)." }, { status: 413 });
  const site = await prisma.site.findUnique({ where: { id }, select: { id: true } });
  if (!site) return NextResponse.json({ error: "Hjemmesiden findes ikke." }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Vælg en fil." }, { status: 400 });
  try {
    const row = await storeSiteFile(site.id, file.name || "billede", Buffer.from(await file.arrayBuffer()), user.name, { logo: form?.get("kind") === "logo" });
    return NextResponse.json({ ok: true, file: row });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Billedet kunne ikke gemmes." }, { status: 400 });
  }
}
