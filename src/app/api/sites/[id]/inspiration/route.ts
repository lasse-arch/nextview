import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { publicWebUrl } from "@/lib/public-host";
import { INSPIRATION_STALE_MS, MAX_INSPIRATIONS } from "@/lib/sites/inspiration";
import { listInspirations } from "@/lib/sites/inspiration-db";
import { runInspiration } from "@/lib/sites/inspiration-run";

export const runtime = "nodejs";
// The reading runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/*
 * Inspiration for a site's design (lib/sites/inspiration.ts):
 *   GET            the sites read so far, with their state (the editor asks while one is being read),
 *   POST { url }   reads a public website (after the answer),
 *   DELETE ?id=    removes one.
 * Admins only, like the Website-builder. At most MAX_INSPIRATIONS per site,
 * two at a time, and twelve an hour for the whole team (each reads up to 20
 * pages, takes pictures and asks nextviewAI).
 */

const PER_HOUR = 12;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  return NextResponse.json(await listInspirations((await params).id), { headers: { "cache-control": "private, no-store" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await guardSiteAdmin();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const { id } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { id: true } });
  if (!site) return NextResponse.json({ error: "Ukendt hjemmeside." }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const raw = typeof body?.url === "string" ? body.url.trim() : "";
  const url = raw && raw.length < 300 ? await publicWebUrl(raw) : null;
  if (!url) return NextResponse.json({ error: "Skriv adressen på en offentlig hjemmeside, fx firma.dk." }, { status: 400 });
  const host = url.hostname.replace(/^www\./, "");
  const fresh = new Date(Date.now() - INSPIRATION_STALE_MS);
  const [mine, running, lastHour, same] = await Promise.all([
    prisma.siteInspiration.count({ where: { siteId: id } }),
    prisma.siteInspiration.count({ where: { siteId: id, status: "RUNNING", createdAt: { gt: fresh } } }),
    prisma.siteInspiration.count({ where: { createdAt: { gt: new Date(Date.now() - 3_600_000) } } }),
    prisma.siteInspiration.findFirst({ where: { siteId: id, host }, select: { id: true } }),
  ]);
  if (same) return NextResponse.json({ error: `${host} er allerede læst. Fjern den først for at læse den igen.` }, { status: 400 });
  if (mine >= MAX_INSPIRATIONS) return NextResponse.json({ error: `Højst ${MAX_INSPIRATIONS} sider. Fjern en først.` }, { status: 400 });
  if (running >= 2) return NextResponse.json({ error: "Vent til en af dem, der læses, er færdig." }, { status: 429 });
  if (lastHour >= PER_HOUR) return NextResponse.json({ error: "Der er læst mange sider den sidste time. Prøv igen lidt senere." }, { status: 429 });
  const row = await prisma.siteInspiration.create({ data: { siteId: id, url: url.href, host, createdByName: user.name } });
  after(() => runInspiration(row.id, user.name));
  return NextResponse.json({ id: row.id });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const one = new URL(request.url).searchParams.get("id") ?? "";
  await prisma.siteInspiration.deleteMany({ where: { id: one, siteId: (await params).id } });
  return NextResponse.json({ ok: true });
}
