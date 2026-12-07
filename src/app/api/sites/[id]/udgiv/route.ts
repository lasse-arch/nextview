import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { MobileCheckRed, publishSiteVersion } from "@/lib/sites/publish";
import { distinctCheck } from "@/lib/sites/distinct";
import { seoCheck } from "@/lib/sites/seo";
import { strategyOf } from "@/lib/sites/strategy";
import { logPublishedChanges } from "@/lib/sites/seo-changes-run";
import type { SiteContent } from "@/lib/sites/content";

export const runtime = "nodejs";
export const maxDuration = 300;

/** One publication per site at a time, per server instance (a second click while one runs is refused). */
const running = new Set<string>();

/*
 * POST { version } → { ok, url }: puts that saved version of the site out on
 * Cloudflare (lib/sites/publish.ts) - a new version or an older one to go
 * back. Admins only. A version with red særpræg findings (lib/sites/distinct.ts:
 * stock phrases, stock photos, placeholder text, the start design...) is
 * refused here too, not only in the editor. Each page that changed against
 * the version that was out is written to the change log (SiteChange), and
 * the SEO cards put in the draft for it are done. The mobile check runs on
 * the built files first; red answers 409 { mobileCheck: true } and an admin
 * can send { anyway: true } to publish all the same (their name is kept).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await guardSiteAdmin();
  if (!user) return NextResponse.json({ error: "Kun admin." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { version?: unknown; anyway?: unknown } | null;
  const version = Number(body?.version);
  if (!Number.isInteger(version) || version < 1) return NextResponse.json({ error: "Vælg en version." }, { status: 400 });
  const site = await prisma.site.findUnique({ where: { id }, select: { strategy: true, liveVersion: true, versions: { where: { number: version }, select: { content: true } } } });
  if (!site) return NextResponse.json({ error: "Hjemmesiden findes ikke." }, { status: 404 });
  if (!site.versions[0]) return NextResponse.json({ error: "Versionen findes ikke." }, { status: 404 });
  const red = distinctCheck(site.versions[0].content as unknown as SiteContent, strategyOf(site.strategy)).filter((f) => f.rule.level === "red");
  if (red.length) return NextResponse.json({ error: `Kan ikke udgives: ${red.slice(0, 5).map((f) => `${f.rule.title} (${f.detail})`).join("; ")}` }, { status: 409 });
  const seoRed = seoCheck(site.versions[0].content as unknown as SiteContent, strategyOf(site.strategy)).filter((f) => f.level === "red");
  if (seoRed.length) return NextResponse.json({ error: `Kan ikke udgives: ${seoRed.slice(0, 5).map((f) => f.text).join("; ")}` }, { status: 409 });
  if (running.has(id)) return NextResponse.json({ error: "Siden er ved at blive udgivet." }, { status: 409 });
  running.add(id);
  try {
    const before = site.liveVersion != null && site.liveVersion !== version ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: id, number: site.liveVersion } }, select: { content: true } }) : null;
    const { url } = await publishSiteVersion(id, version, { anyway: body?.anyway === true, byName: user.name ?? null });
    // The change log (lib/sites/seo-changes.ts): what changed on each page against the version that was out. Never fails the publication.
    if (site.liveVersion !== version) await logPublishedChanges({ siteId: id, before: (before?.content ?? null) as unknown as SiteContent | null, after: site.versions[0].content as unknown as SiteContent, version, byName: user.name ?? null });
    return NextResponse.json({ ok: true, url });
  } catch (err) {
    if (err instanceof MobileCheckRed) return NextResponse.json({ error: err.message, mobileCheck: true }, { status: 409 });
    console.error("[site-publish]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Udgivelsen fejlede." }, { status: 500 });
  } finally {
    running.delete(id);
  }
}
