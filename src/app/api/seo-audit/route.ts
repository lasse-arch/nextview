import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { publicWebUrl } from "@/lib/public-host";
import { runSeoAudit } from "@/lib/seo-audit/run";

export const runtime = "nodejs";
// The analysis runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/** Analyses one member may start an hour, and at the same time (each reads up to 20 pages and makes 5 AI searches). */
const PER_HOUR = 12;
const AT_ONCE = 2;

/*
 * POST { url, dealId?, question?, kind?, about? } → { id }: starts an SEO/GEO analysis (lib/seo-audit).
 * The team only (getCurrentUser = members with sales access). Read-only
 * towards the site; the address must be a public website.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Log ind igen." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { url?: unknown; dealId?: unknown; question?: unknown; kind?: unknown; about?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 1500) || null : null;
  // Webshop or not, when the team knows better than the analysis; and what the business is, in their words.
  const kind = body?.kind === "shop" || body?.kind === "noshop" ? body.kind : null;
  const about = typeof body?.about === "string" ? body.about.trim().slice(0, 600) || null : null;
  const raw = typeof body?.url === "string" ? body.url.trim() : "";
  const url = raw && raw.length < 300 ? await publicWebUrl(raw) : null;
  if (!url) return NextResponse.json({ error: "Skriv adressen på en offentlig hjemmeside, fx firma.dk." }, { status: 400 });

  const since = new Date(Date.now() - 3_600_000);
  const [lastHour, running] = await Promise.all([
    prisma.seoAudit.count({ where: { createdById: user.id, createdAt: { gt: since } } }),
    prisma.seoAudit.count({ where: { createdById: user.id, status: "RUNNING", createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } }),
  ]);
  if (lastHour >= PER_HOUR) return NextResponse.json({ error: "Det er mange analyser på en time. Prøv igen lidt senere." }, { status: 429 });
  if (running >= AT_ONCE) return NextResponse.json({ error: "Vent til en af de analyser, der kører, er færdig." }, { status: 429 });

  const host = url.hostname.replace(/^www\./, "");
  // The customer: the one it was started from, else the only deal with this website.
  let dealId: string | null = null;
  if (typeof body?.dealId === "string" && body.dealId.length < 40) {
    dealId = (await prisma.deal.findUnique({ where: { id: body.dealId }, select: { id: true } }))?.id ?? null;
  } else {
    const matches = await prisma.deal.findMany({ where: { websiteUrl: { contains: host, mode: "insensitive" }, parentDealId: null }, select: { id: true }, take: 2 });
    if (matches.length === 1) dealId = matches[0].id;
  }

  const audit = await prisma.seoAudit.create({ data: { url: url.href, host, dealId, createdById: user.id, question, kind, about } });
  after(() => runSeoAudit(audit.id, user.name));
  return NextResponse.json({ id: audit.id });
}
