import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { publicWebUrl } from "@/lib/public-host";
import { auditState, runSeoAudit } from "@/lib/seo-audit/run";
import type { SiteContent } from "@/lib/sites/content";

export const runtime = "nodejs";
// The analysis runs after the answer (after()), within this function's time.
export const maxDuration = 300;

/** Checks per site a day, and analyses running at once across the team (each reads up to 20 pages, Lighthouse and nextviewAI). */
const PER_SITE_DAY = 8;
const AT_ONCE = 2;

/*
 * "Tjek før lancering" (Lancering in the Website-builder): the full SEO/GEO analysis (lib/seo-audit/run.ts - every page
 * read, Lighthouse on mobile and computer, structured data, AI-readiness, screenshots, DataForSEO on the customer's
 * domain) run on the site's temporary address, with the findings the engine causes on purpose before launch left out.
 * GET → the newest check; POST → starts one. Admins only (guardSiteAdmin), read-only towards the site.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) return NextResponse.json({ error: "Kun admin." }, { status: 403 });
  const { id } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { liveVersion: true, liveUrl: true, liveIndexable: true } });
  if (!site) return NextResponse.json({ error: "Siden findes ikke." }, { status: 404 });
  const a = await prisma.seoAudit.findFirst({ where: { siteId: id }, orderBy: { createdAt: "desc" }, select: { id: true, status: true, createdAt: true, scores: true, summary: true, error: true, deepStatus: true, result: true } });
  const result = a?.result as { issues?: { severity: string }[]; pagespeed?: { score?: number; mobile?: { performance?: number | null; accessibility?: number | null; bestPractices?: number | null; seo?: number | null } | null; desktop?: { performance?: number | null } | null } | null } | null;
  return NextResponse.json({
    published: site.liveVersion != null && Boolean(site.liveUrl),
    launched: site.liveIndexable,
    check: a
      ? {
          id: a.id,
          state: auditState(a),
          at: a.createdAt.toISOString(),
          scores: a.scores,
          summary: a.summary,
          error: a.error,
          deep: a.deepStatus,
          high: (result?.issues ?? []).filter((i) => i.severity === "high").length,
          issues: (result?.issues ?? []).length,
          speed: result?.pagespeed ? { mobile: result.pagespeed.mobile?.performance ?? result.pagespeed.score ?? null, desktop: result.pagespeed.desktop?.performance ?? null, accessibility: result.pagespeed.mobile?.accessibility ?? null, bestPractices: result.pagespeed.mobile?.bestPractices ?? null } : null,
        }
      : null,
  });
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await guardSiteAdmin();
  if (!user) return NextResponse.json({ error: "Kun admin." }, { status: 403 });
  const { id } = await params;
  const site = await prisma.site.findUnique({ where: { id }, select: { id: true, dealId: true, liveVersion: true, liveUrl: true } });
  if (!site) return NextResponse.json({ error: "Siden findes ikke." }, { status: 404 });
  if (site.liveVersion == null || !site.liveUrl) return NextResponse.json({ error: "Udgiv siden til den midlertidige adresse først. Tjekket læser den, som besøgende vil se den." }, { status: 400 });
  const url = await publicWebUrl(site.liveUrl);
  if (!url) return NextResponse.json({ error: "Sidens adresse kan ikke læses udefra." }, { status: 400 });

  const fresh = new Date(Date.now() - 10 * 60_000);
  const [today, running, mine] = await Promise.all([
    prisma.seoAudit.count({ where: { siteId: id, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
    prisma.seoAudit.count({ where: { status: "RUNNING", createdAt: { gt: fresh } } }),
    prisma.seoAudit.count({ where: { siteId: id, status: "RUNNING", createdAt: { gt: fresh } } }),
  ]);
  if (mine) return NextResponse.json({ error: "Tjekket kører allerede." }, { status: 409 });
  if (today >= PER_SITE_DAY) return NextResponse.json({ error: "Siden er tjekket mange gange i dag. Prøv igen i morgen." }, { status: 429 });
  if (running >= AT_ONCE) return NextResponse.json({ error: "Vent til en af de analyser, der kører, er færdig." }, { status: 429 });

  // The customer's own domain, so Google's data (DataForSEO) is about it and not the temporary address.
  const live = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: site.liveVersion } }, select: { content: true } });
  const domain = String((live?.content as unknown as SiteContent | null)?.domain ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const host = /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : url.hostname.replace(/^www\./, "");

  const audit = await prisma.seoAudit.create({ data: { url: url.href, host, dealId: site.dealId, siteId: id, createdById: user.id, question: null } });
  after(() => runSeoAudit(audit.id, user.name));
  return NextResponse.json({ id: audit.id });
}
