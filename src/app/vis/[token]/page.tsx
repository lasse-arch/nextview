import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { getTeamUser } from "@/lib/auth";
import { recordLinkHit } from "@/lib/demo-link-hit";
import { ipOf } from "@/lib/team-network";
import { Experience } from "@/app/arpo/tour-lab/[slug]/experience";
import { demoTour } from "@/lib/tour-cache";

/*
 * "Fremvisning": a tour - finished or still being made - shown to a new
 * customer on a secret link we switch on and off in the editor ("Del og
 * udgiv"). It opens with a walk through what the tour can do and ends with
 * who sent it. Read-only: no feedback, no approval, the contact form doesn't
 * send, and it isn't counted in the tour's numbers. Switched off, the link is
 * gone. Each address may open a limited number a minute.
 */

// The tour is a full-screen app: pinching zooms its picture, never the page itself (a pinch on the drone picture made the whole page zoom).
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#0d1b20", width: "device-width", initialScale: 1, minimumScale: 1, maximumScale: 1, userScalable: false };
export const dynamic = "force-dynamic";

const opens = new Map<string, { at: number; n: number }>();
function tooMany(ip: string): boolean {
  const now = Date.now();
  const a = opens.get(ip);
  if (!a || now - a.at > 60_000) {
    if (opens.size > 5000) opens.clear();
    opens.set(ip, { at: now, n: 1 });
    return false;
  }
  return ++a.n > 30;
}

const vercelHeader = (v: string | null) => {
  if (!v) return null;
  try {
    return decodeURIComponent(v).slice(0, 80);
  } catch {
    return v.slice(0, 80);
  }
};

/** The tiny script that reports the opening (to /api/tour-demo-events, like the tour's own events). Values as JSON, "<" escaped. */
function openBeacon(token: string, slug: string): string {
  const j = (v: string) => JSON.stringify(v).replace(/</g, "\\u003c");
  return `(function(){try{if(navigator.webdriver)return;var k=${j(`tour-session:${slug}`)},s=null;try{s=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2)).slice(0,18);sessionStorage.setItem(k,s)}catch(e){return}var r;try{r=document.referrer?new URL(document.referrer).hostname:undefined}catch(e){}var b=JSON.stringify({token:${j(token)},session:s,device:matchMedia("(max-width: 760px)").matches?"mobil":"computer",ref:r,events:[{name:"link_open"}]});if(!(navigator.sendBeacon&&navigator.sendBeacon("/api/tour-demo-events",new Blob([b],{type:"text/plain"}))))fetch("/api/tour-demo-events",{method:"POST",body:b,keepalive:true}).catch(function(){})}catch(e){}})();`;
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const hit = await demoTour((await params).token);
  const tour = hit?.data?.tour;
  if (!tour) return { title: "Tour", robots: { index: false, follow: false } };
  const icon = tour.favicon || tour.logo;
  return { title: `${tour.title} – virtuel tour fra Nextview360`, robots: { index: false, follow: false }, icons: icon ? { icon, shortcut: icon, apple: icon } : undefined };
}

export default async function DemoTourPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ sprog?: string }> }) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || "ukendt";
  if (tooMany(ip)) notFound();
  const token = (await params).token;
  const hit = await demoTour(token);
  if (!hit?.data) notFound();
  // "Linket er åbnet": counted on the server too, in case the page is closed before the tour has loaded (lib/demo-link-hit.ts).
  const team = Boolean(await getTeamUser().catch(() => null));
  const seen = { token, ip: ipOf(h), ua: h.get("user-agent"), city: vercelHeader(h.get("x-vercel-ip-city")), country: vercelHeader(h.get("x-vercel-ip-country")), team };
  after(() => recordLinkHit(seen).catch((err) => console.error("[link-hit]", err)));
  return (
    <>
      {/* The opening counted straight away, before the tour itself has loaded (a slow phone may be closed before that).
          Every opening is a visit of its own (a new id each time the link is opened, also in the same tab), so the seller
          sees how many times they opened it; the tour then measures under the same id. */}
      <script nonce={h.get("x-nonce") ?? undefined} dangerouslySetInnerHTML={{ __html: openBeacon(token, hit.data.tour.slug) }} />
      <Experience
      {...hit.data}
      demo={hit.contact}
      lang={(await searchParams).sprog}
      country={h.get("x-vercel-ip-country") ?? undefined}
      phone={/Android|iPhone|iPad|iPod|Mobile/i.test(h.get("user-agent") ?? "")}
      />
    </>
  );
}
