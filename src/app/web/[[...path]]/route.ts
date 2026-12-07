import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { betaPage, toLogin } from "@/lib/beta-site";
import { previewPage } from "@/lib/sites/preview";
import { engineFile, siteMedia } from "@/lib/sites/renderer";
import { OWN_SITE_SLUG } from "@/lib/sites/own-site";
import { refreshSiteLogos } from "@/lib/site-customers";

export const runtime = "nodejs";

/*
 * The new nextview360.dk, for the team only (/web/…): site #0 from the
 * Website-builder, its newest saved version rendered by the engine - so what
 * the team edits in Arpo is what they see here. Closed to Google and to
 * anyone not logged in as the team (customers included). /web/_e/… are the
 * engine's own styles and fonts, /web/_m/… the site's pictures.
 * Until site #0 is in the Website-builder, the old hand-written build is shown.
 */

const BRANCHES = new Set(["restauranter", "cafeer", "hoteller-og-kroer", "selskabslokaler", "fitness", "padel", "idraetscentre-og-hoteller", "oplevelsessteder", "campingpladser", "efterskoler", "hundepensioner", "frisoerer-og-saloner", "butikker-og-showrooms", "bilforhandlere", "ejendomsmaeglere", "erhverv-og-lager", "opbevaring", "skovbegravelse-og-mindesteder", "haandvaerkere", "klinikker"]);

/** The old hand-written pages' addresses (padel.html) → where the page is now. */
function moved(name: string): string {
  const base = name.slice(0, -5);
  if (base === "index") return "";
  if (BRANCHES.has(base)) return `/brancher/${base}`;
  if (base === "case-stidsholt-efterskole") return "/cases/stidsholt-efterskole";
  const call = /^ringet-op-af-(\d{8})$/.exec(base);
  if (call) return `/ringet-op/${call[1]}`;
  return `/${base}`;
}

const SEGMENT = /^[a-z0-9-]{1,60}$/;

export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const user = await getCurrentUser();
  if (!user) return toLogin(request, `/web${path.length && path.every((p) => SEGMENT.test(p) || /^[a-z0-9-]+\.html$/.test(p)) ? `/${path.join("/")}` : ""}`);

  if (path[0] === "_e" || path[0] === "_m") {
    const site = path[0] === "_m" ? OWN_SITE_SLUG : null;
    const file = site ? await siteMedia(site, path.slice(1).join("/")) : await engineFile(path.slice(1).join("/"));
    if (!file) return new Response(null, { status: 404 });
    const headers: Record<string, string> = { "content-type": file.type, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" };
    if (site) headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    return new Response(new Uint8Array(file.body), { headers });
  }

  const site = await prisma.site.findUnique({ where: { slug: OWN_SITE_SLUG }, select: { id: true } });
  const newest = site ? await prisma.siteVersion.findFirst({ where: { siteId: site.id }, orderBy: { number: "desc" }, select: { content: true } }) : null;
  if (path.length === 1 && /^[a-z0-9-]+\.html$/.test(path[0])) {
    if (!newest) return betaPage(path[0], request);
    return NextResponse.redirect(new URL(`/web${moved(path[0])}`, request.url), 308);
  }
  if (!newest) return betaPage("index.html", request);
  if (!path.every((p) => SEGMENT.test(p))) return new Response("Siden findes ikke.", { status: 404 });
  // New customers' logos for the front page's band are read from their tour after the page is sent (lib/site-customers.ts).
  if (!path.length) after(() => refreshSiteLogos().catch((e) => console.warn("Kundelogoer kunne ikke hentes:", e instanceof Error ? e.message : e)));
  return previewPage(site!.id, newest.content, "/web", path, { files: "/web/_e", media: "/web/_m" });
}
