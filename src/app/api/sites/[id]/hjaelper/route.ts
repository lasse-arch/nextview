import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { guardSiteAdmin } from "@/lib/sites/access";
import { allowedOrigin, corsHeaders, siteOrigins } from "@/lib/sites/origins";
import { askHelper, helperAskedToday, HELPER_PER_DAY, turnsOf } from "@/lib/sites/helper";
import type { SiteContent } from "@/lib/sites/content";

export const runtime = "nodejs";

/*
 * Hjælperen on a published site (lib/sites/helper.ts). Public by necessity, so: only from the site's own
 * addresses (CORS), only with the tilvalg "hjaelper", a limit per address and per site a day, every turn cut
 * to size, nothing of the conversation kept. ?proeve=1 is the Website-builder's preview: admins only,
 * answered from what is being worked on.
 */

const noStore = { "Cache-Control": "no-store" };

export async function OPTIONS(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await siteOrigins((await params).id);
  const origin = site && allowedOrigin(request.headers.get("origin"), site.origins);
  return origin ? new Response(null, { status: 204, headers: corsHeaders(origin) }) : new Response(null, { status: 403 });
}

async function bodyOf(request: Request) {
  const raw = await request.text();
  if (raw.length > 12_000) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const preview = new URL(request.url).searchParams.get("proeve") === "1";
  let headers: Record<string, string> = noStore;
  let content: SiteContent | null = null;

  if (preview) {
    if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Log ind igen." }, { status: 401, headers });
    const s = await prisma.site.findUnique({ where: { id: String(id) }, select: { draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
    content = (s?.draft ?? s?.versions[0]?.content ?? null) as unknown as SiteContent | null;
  } else {
    const known = await siteOrigins(id);
    const origin = known && allowedOrigin(request.headers.get("origin"), known.origins);
    if (!known || !origin) return NextResponse.json({ error: "Ukendt side." }, { status: 403, headers });
    headers = { ...corsHeaders(origin), ...noStore };
    const s = await prisma.site.findUnique({ where: { id }, select: { features: true, liveVersion: true } });
    if (!s?.features.includes("hjaelper") || !s.liveVersion) return NextResponse.json({ error: "Hjælperen er slået fra." }, { status: 404, headers });
    const v = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: s.liveVersion } }, select: { content: true } });
    content = (v?.content ?? null) as unknown as SiteContent | null;
  }
  if (!content) return NextResponse.json({ error: "Siden findes ikke." }, { status: 404, headers });

  if (tooManyFrom(request, "site-helper", 6)) return NextResponse.json({ error: "Du har spurgt meget lige nu. Prøv igen om et minut." }, { status: 429, headers });
  if ((await helperAskedToday(id)) >= HELPER_PER_DAY) return NextResponse.json({ error: "Hjælperen holder fri resten af dagen. Skriv eller ring til os i stedet." }, { status: 429, headers });

  const body = await bodyOf(request);
  const turns = body && turnsOf(body.turns);
  if (!turns) return NextResponse.json({ error: "Skriv et spørgsmål." }, { status: 400, headers });

  const result = await askHelper(id, content, turns);
  return result.ok ? NextResponse.json({ answer: result.answer }, { headers }) : NextResponse.json({ error: result.error }, { status: 502, headers });
}
