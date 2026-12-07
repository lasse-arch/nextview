import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { WATCH_STALE_MS } from "@/lib/sites/seo-watch";
import { watchOf } from "@/lib/sites/seo-watch-db";
import { runSeoCheck } from "@/lib/sites/seo-watch-run";

export const runtime = "nodejs";
// The watch runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/*
 * SEO-overvågning for one site (lib/sites/seo-watch.ts):
 *   GET   the watches and the agent's cards (the editor asks while one runs),
 *   POST  starts a watch now.
 * Admins only, like the Website-builder. One at a time per site, at most one
 * started by hand per site every 15 minutes, and 10 an hour for the whole team
 * (each searches the web and asks nextviewAI).
 */

const PER_HOUR = 10;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  return NextResponse.json(await watchOf((await params).id), { headers: { "cache-control": "private, no-store" } });
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await guardSiteAdmin();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const { id } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { id: true, liveVersion: true } });
  if (!site) return NextResponse.json({ error: "Ukendt hjemmeside." }, { status: 404 });
  if (site.liveVersion == null) return NextResponse.json({ error: "Siden skal være udgivet, før den kan overvåges." }, { status: 400 });
  const [running, recent, lastHour] = await Promise.all([
    prisma.siteSeoCheck.count({ where: { siteId: id, status: "RUNNING", createdAt: { gt: new Date(Date.now() - WATCH_STALE_MS) } } }),
    prisma.siteSeoCheck.count({ where: { siteId: id, trigger: "manuel", createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } }),
    prisma.siteSeoCheck.count({ where: { createdAt: { gt: new Date(Date.now() - 3_600_000) } } }),
  ]);
  if (running) return NextResponse.json({ error: "Der kører allerede en måling." }, { status: 429 });
  if (recent) return NextResponse.json({ error: "Der er lige lavet en måling. Vent et kvarter." }, { status: 429 });
  if (lastHour >= PER_HOUR) return NextResponse.json({ error: "Der er lavet mange målinger den sidste time. Prøv igen lidt senere." }, { status: 429 });
  const row = await prisma.siteSeoCheck.create({ data: { siteId: id, trigger: "manuel", createdByName: user.name } });
  after(() => runSeoCheck(row.id, user.name));
  return NextResponse.json({ id: row.id });
}
