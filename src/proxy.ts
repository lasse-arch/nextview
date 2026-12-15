import { NextResponse } from "next/server";
import { arpoCsp, cspCovers, ENFORCE } from "@/lib/csp";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/db";
import { arpoPathAllowed, homeOf } from "@/lib/team-roles";

const SESSION_COOKIE = "nv360_session";
/** "Se som" (lib/auth.ts): while an admin views Arpo as someone else, nothing can be changed. */
const VIEW_AS_COOKIE = "nv360_view_as";
const VIEW_AS_GET_HEADER = "x-arpo-view-get";
// "/t" = published tours, shown in an iframe on customers' sites (and their pictures, /t/<slug>/historie); "/r" = a customer's report on their tour.
// "/tours" and "/tour-engine": the tours' own files (pictures, sound) and the engine for tours published as files - public like the tours.
// "/web": the new site's pictures and videos; its pages check for a team login themselves (lib/beta-site.ts).
// "/udkast": a website's design rounds for the customer - the secret link or their own login, checked on every request (lib/sites/design-db.ts).
// "/se": a temporary link to the new nextview360.dk for someone outside the team - the secret link, checked on every request, and it runs out (lib/sites/own-share.ts).
// "/gennemsyn": the customer's review of their website before launch - the secret link or their own login, checked on every request (lib/sites/review-db.ts).
// "/skaerm": the showroom window screen (Samsung OM55B) - showcase tours and selling slides, read-only (app/skaerm/route.ts).
const PUBLIC_PATHS = ["/login", "/robots.txt", "/t", "/r", "/p", "/vis", "/site", "/web", "/tours", "/tour-engine", "/oplaeg", "/skaerm", "/udkast", "/gennemsyn", "/se"];

/*
 * Arpo lives under /arpo (the website has "/", customers have /kunde). Its
 * old addresses - /deals/123, /tour-lab/… - send on to the same page under
 * /arpo, so bookmarks and links in old e-mails keep working.
 */
const ARPO_SECTIONS = ["commission", "deals", "kalender", "kunder", "kunder-live", "leadgeneration", "leadindbakke", "nyheder", "online-kunder", "opgaver", "profile", "ringeliste", "settings", "stats", "tour-lab", "users", "vaekst"];
const OLD_ARPO_PATH = new RegExp(`^/(${ARPO_SECTIONS.join("|")})(/|$)`);
/** A tour's pictures were once under Arpo's /tour-lab - tours saved back then still point there. */
const OLD_STORY_PICTURE = /^\/tour-lab\/([^/]+)\/historie$/;

/*
 * The short public addresses (see lib/public-urls.ts): on the tour host
 * /<slug> is the tour (/t/<slug>), on the portal host /<token> is the
 * portal (/r/<token>). Nothing else of Arpo is reachable on those hosts.
 */
const hostOf = (origin: string | undefined) => (origin ? origin.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase() : null);
const TOUR_HOST = hostOf(process.env.NEXT_PUBLIC_TOUR_ORIGIN);
const PORTAL_HOST = hostOf(process.env.NEXT_PUBLIC_PORTAL_ORIGIN);

function shortHost(request: NextRequest): NextResponse | null {
  const host = request.headers.get("host")?.toLowerCase();
  const kind = host && host === TOUR_HOST ? "t" : host && host === PORTAL_HOST ? "r" : null;
  if (!kind) return null;
  const { pathname } = request.nextUrl;
  // Files (audio, logos, scripts) and the tour's own sub-addresses are served as they are.
  if (/\.[a-z0-9]+$/i.test(pathname) || pathname.startsWith(`/${kind}/`) || (kind === "t" && pathname.startsWith("/p/"))) return NextResponse.next();
  if (kind === "t" && OLD_STORY_PICTURE.test(pathname)) return null;
  const one = pathname.match(/^\/([^/]+)\/?$/);
  if (!one) return NextResponse.redirect("https://nextview360.dk");
  const url = request.nextUrl.clone();
  url.pathname = `/${kind}/${one[1]}`;
  return NextResponse.rewrite(url);
}

/*
 * Arpo moved from arpo.dk (and the short-lived arpo.nextview360.dk) to its
 * APP_BASE_URL (nextview360.dk, under /arpo): the old addresses send every
 * page there, path and all - bookmarks, links in old e-mails and tour codes
 * on customers' sites keep working. /api isn't redirected (the matcher
 * leaves it out), so webhooks still pointing at an old address keep arriving.
 */
const OLD_HOSTS = ["arpo.dk", "www.arpo.dk", "arpo.nextview360.dk"];
const APP_HOST = hostOf(process.env.APP_BASE_URL);

function movedHost(request: NextRequest): NextResponse | null {
  const host = request.headers.get("host")?.toLowerCase();
  if (!host || !APP_HOST || !OLD_HOSTS.includes(host) || OLD_HOSTS.includes(APP_HOST)) return null;
  const { pathname, search } = request.nextUrl;
  // Arpo's own pages go to /arpo; the tours, reports and login keep their paths.
  const path = pathname === "/" ? "/arpo" : OLD_ARPO_PATH.test(pathname) && !OLD_STORY_PICTURE.test(pathname) ? `/arpo${pathname}` : pathname;
  return NextResponse.redirect(new URL(path + search, process.env.APP_BASE_URL), 308);
}

/*
 * The website's own address (NEXT_PUBLIC_SITE_ORIGIN, e.g. https://nextview360.dk,
 * with or without www): "/" is the front page (public/site/index.html) and the
 * old site's pages go to the matching part of it. Login, Arpo (/arpo) and the
 * customers' pages (/kunde) live on the same address - one login for all.
 */
const SITE_HOST = hostOf(process.env.NEXT_PUBLIC_SITE_ORIGIN)?.replace(/^www\./, "") ?? null;
const OLD_SITE_PAGES: Record<string, string> = { "/cases": "#cases", "/kontakt": "#kontakt", "/om-os": "#kontakt" };

function siteHost(request: NextRequest): NextResponse | null {
  const host = request.headers.get("host")?.toLowerCase();
  if (!SITE_HOST || !host || host.replace(/^www\./, "") !== SITE_HOST) return null;
  const { pathname } = request.nextUrl;
  if (pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/site/index.html";
    return NextResponse.rewrite(url);
  }
  const old = OLD_SITE_PAGES[pathname.replace(/\/+$/, "")];
  if (old) return NextResponse.redirect(new URL(`/${old}`, `https://${host}`), 307);
  return null;
}

export async function proxy(request: NextRequest) {
  const site = siteHost(request);
  if (site) return site;
  const moved = movedHost(request);
  if (moved) return moved;
  const short = shortHost(request);
  if (short) return short;
  const { pathname } = request.nextUrl;

  const picture = pathname.match(OLD_STORY_PICTURE);
  if (picture) {
    const url = request.nextUrl.clone();
    url.pathname = `/t/${picture[1]}/historie`;
    return NextResponse.rewrite(url);
  }
  if (OLD_ARPO_PATH.test(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = `/arpo${pathname}`;
    return NextResponse.redirect(url, 308);
  }

  // "Se som" is only looking: every request that could change something (a form, a server action) is refused.
  if (request.cookies.has(VIEW_AS_COOKIE) && request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Du ser Arpo som en anden - kun visning. Tryk Stop i den gule bjælke først.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const hasSession = request.cookies.has(SESSION_COOKIE);

  if (!hasSession && !isPublic) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Logged in already: on to their own page - /arpo sends a customer on to /kunde and a dead session to "log in again"
  // ("/" is the website, which isn't where anyone logging in wants to land). With an error to show (a used or expired
  // login link) the login page stays, so they can get a new one.
  if (hasSession && pathname === "/login" && !request.nextUrl.searchParams.has("error")) {
    // On the way to the new site (/web/…): back there - with an address the browser has never kept, as some still
    // hold an old "/web/… → log in" for an hour. A cookie that no longer counts is caught there (beta-site.ts) and
    // ends on the login page with an error, so this can't go round in circles.
    const next = request.nextUrl.searchParams.get("next") ?? "";
    if (/^\/web(\/[a-z0-9-]+(\.html)?)*$/.test(next)) {
      const to = new URL(next, request.url);
      to.searchParams.set("v", Date.now().toString(36));
      const res = NextResponse.redirect(to);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    }
    return NextResponse.redirect(new URL("/arpo", request.url));
  }

  // Arpo by role: a filmer or developer only gets their own part - checked here for every request, page or in-app navigation.
  if (hasSession && (pathname === "/arpo" || pathname.startsWith("/arpo/"))) {
    const home = await arpoGate(request.cookies.get(SESSION_COOKIE)!.value, pathname, request.cookies.get(VIEW_AS_COOKIE)?.value);
    if (home) return NextResponse.redirect(new URL(home, request.url));
  }

  // "Se som": the pages may show the other person's view only to a GET that came through here (a page, or a click
  // inside Arpo - Next.js hides its own RSC header from the page, so it can't tell those apart by itself). Never taken
  // from the browser: removed first, and only set here (lib/auth.ts getTeamUser reads it).
  const fwd = new Headers(request.headers);
  fwd.delete(VIEW_AS_GET_HEADER);
  if (request.cookies.has(VIEW_AS_COOKIE) && (request.method === "GET" || request.method === "HEAD")) fwd.set(VIEW_AS_GET_HEADER, "1");

  // Content-Security-Policy on Arpo, /kunde and /login (lib/csp.ts): a new nonce per request, given to Next.js on the
  // request (it puts it on its own scripts) and to the browser on the answer.
  if (!cspCovers(pathname)) return NextResponse.next({ request: { headers: fwd } });
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = arpoCsp(nonce);
  const header = ENFORCE ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
  fwd.set("x-nonce", nonce);
  fwd.set(header, policy);
  const res = NextResponse.next({ request: { headers: fwd } });
  res.headers.set(header, policy);
  res.headers.set("Reporting-Endpoints", 'csp="/api/csp-report"');
  return res;
}

/**
 * Where to send a team member who may not open `pathname` - null when they may
 * (or when it isn't a team session: the page itself sends customers and dead
 * sessions on). The role is read from the database on every request, so a
 * changed role counts at once.
 */
async function arpoGate(token: string, pathname: string, viewAsToken?: string): Promise<string | null> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  let userId: string | null = null;
  let sv = 0;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
    userId = typeof payload.userId === "string" ? payload.userId : null;
    sv = typeof payload.sv === "number" ? payload.sv : 0;
  } catch {
    return null;
  }
  if (!userId) return null;
  let user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, disabledAt: true, sessionVersion: true } });
  // A deactivated user or an ended session: the page itself sends them to log in again (session-ended clears the cookie).
  if (!user || user.disabledAt || user.sessionVersion !== sv) return null;
  // "Se som": an admin viewing as someone gets that person's parts of Arpo - exactly what they can open.
  if (viewAsToken && user.role === "ADMIN") {
    try {
      const { payload } = await jwtVerify(viewAsToken, new TextEncoder().encode(secret), { audience: "view-as" });
      if (payload.adminId === userId && typeof payload.userId === "string") {
        const target = await prisma.user.findUnique({ where: { id: payload.userId }, select: { role: true, extraRoles: true, disabledAt: true, sessionVersion: true } });
        if (target && !target.disabledAt && target.role !== "ADMIN") user = target;
      }
    } catch {
      // Expired or not ours: as the admin.
    }
  }
  if (arpoPathAllowed(user, pathname)) return null;
  const home = homeOf(user);
  // Never a loop: if their home isn't open to them either, the page that says so.
  return arpoPathAllowed(user, home) && home !== pathname ? home : "/arpo/ingen-adgang";
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|matterport/|_chromium/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)"],
};
