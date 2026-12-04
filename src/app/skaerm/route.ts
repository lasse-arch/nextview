import QRCode from "qrcode";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * "Showroom-skærmen": the page for the Samsung OM55B standing in the showroom window (its URL Launcher app opens it) -
 * one address, no login. The screen's browser can't run the 3D tours, so it tells the story our ad film tells (as inspiration, none of its footage), with animation,
 * read from the street through the glass: does your website live up to your place? - a MacBook walking through one real
 * tour after another (360° panoramas from the tours' own scans) - the places we've made tours for - every kind of place - we do it all - "Vi viser jeres virksomhed frem. Online." - and a QR code. The
 * customers' logos run along the bottom the whole time.
 *
 * Public and read-only: the tours' names and logos, and pictures from inside the published ones, nothing else. Plain HTML with a little JavaScript (no framework) so the screen's own browser (Tizen)
 * runs it for days: it reloads itself every 6 hours and when the network comes back. Each address may open it a
 * limited number of times a minute.
 *
 * Drawn on a fixed 1080x1920 canvas scaled to the screen (standing); lying down, the same canvas sits in the middle.
 * ?tours=slug,slug picks the tours whose pictures are shown.
 */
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
  return ++a.n > 20;
}

type ShowTour = { title: string; images: string[]; logo: string | null; bg?: string };

/** The tours the screen shows pictures from, in this order (the owner's pick). */
const FEATURED = [
  "jalsa-indisk-aalborg",
  "fitness-united-risskov",
  "vin-vin-aalborg",
  "halvorsminde-efterskole-og-halvor-fri-fagskole",
  "mik-mik-thai-food-aps",
  "frederikshavn-friskole-s-i",
  "skyum-idraetsefterskole",
];

/**
 * The walk on the MacBook: one step into each of these tours - a 360° panorama made from the tour's own scan
 * (public/skaerm/walk/<slug>.jpg, cylindrical, 4.49 x as wide as high; from one of the tour's own menu points where Matterport
 * shares the scan), turned from `from` to `to` (share of the width
 * at the left edge) before stepping on into the next customer's place - each showing one thing a tour can do (`feature`),
 * drawn on top like in the real tour: a place card, Find vej, pictures and links, the teachers, a video, info points,
 * Vis mig rundt with a voice.
 */
const WALK = [
  { slug: "jalsa-indisk-aalborg", room: "Baren", kind: "Restaurant", feature: "card", from: 0.338, to: 0.557 },
  { slug: "fitness-united-risskov", room: "Træningssalen", kind: "Fitnesscenter", feature: "way", from: 0.55, to: 0.78 },
  { slug: "vin-vin-aalborg", room: "Gavekurve", kind: "Butik", feature: "media", from: 0.388, to: 0.608 },
  { slug: "halvorsminde-efterskole-og-halvor-fri-fagskole", room: "Fællesrummet", kind: "Efterskole", feature: "people", from: 0.42, to: 0.62 },
  { slug: "mik-mik-thai-food-aps", room: "Restauranten", kind: "Restaurant", feature: "video", from: 0.058, to: 0.278 },
  { slug: "frederikshavn-friskole-s-i", room: "SFO", kind: "Friskole", feature: "spots", from: 0.537, to: 0.757 },
  { slug: "skyum-idraetsefterskole", room: "Idrætshallen", kind: "Idrætsefterskole", feature: "guide", from: 0.62, to: 0.84 },
];

export async function GET(req: Request) {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  if (tooMany(ip)) return new Response("Prøv igen om lidt.", { status: 429 });

  const q = new URL(req.url).searchParams;
  const wanted = (q.get("tours") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,80}$/.test(s)).slice(0, 30);

  // The tours whose pictures we show (the owner's pick - all published and online), plus any marked "Kan sendes som
  // eksempel"; and every customer tour with a logo for the band of references along the bottom (the owner's choice).
  const rows = await prisma.tour.findMany({
    select: { slug: true, name: true, config: true, showcase: true, published: true },
    orderBy: { name: "asc" },
    take: 300,
  });
  const pick = wanted.length ? wanted : FEATURED;
  const shown = (t: (typeof rows)[number]) => t.published && (pick.includes(t.slug) || (!wanted.length && t.showcase));
  const all: (ShowTour & { slug: string; show: boolean; order: number; main: string; published: boolean })[] = rows.map((t) => {
    const c = (t.config ?? {}) as unknown as TourConfig;
    const text = JSON.stringify(c);
    const modelId = c.modelId && /^[a-zA-Z0-9]{11}$/.test(c.modelId) ? c.modelId : (text.match(/[?&]m=([a-zA-Z0-9]{11})\b/)?.[1] ?? null);
    // A picture from inside the tour itself (Matterport's own view of the place) - never the setup's other pictures,
    // which can be portraits of staff.
    const images = modelId ? [`https://my.matterport.com/api/v2/player/models/${modelId}/thumb?width=1600&dpr=1`] : [];
    const logo = typeof c.logo === "string" && /^(\/tours\/|https:\/\/)/.test(c.logo) ? c.logo : null;
    const order = pick.indexOf(t.slug);
    // The logo's own background, as in Arpo's tour list: light for logos made for it, else the tour's main colour.
    const main = typeof c.colors?.main === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c.colors.main) ? c.colors.main : "#0b1220";
    const bg = c.logoOnLight ? "#f5f5f7" : main;
    return { slug: t.slug, title: c.title || t.name, images, logo, bg, main, published: t.published, show: shown(t), order: order < 0 ? 99 : order };
  });
  const tours: ShowTour[] = all.filter((t) => t.show && t.images.length).sort((a, b) => a.order - b.order).map(({ title, images, logo }) => ({ title, images, logo }));
  // One card per logo (several tours of one customer share it).
  const seen = new Set<string>();
  const unique = all.filter((t) => t.logo && !seen.has(t.logo) && seen.add(t.logo)).map(({ title, logo, bg }) => ({ title, logo, bg, images: [] as string[] }));
  // Never two of the same customer side by side (Jalsa Aalborg and Randers, the Fitness Uniteds): deal them out one
  // per customer at a time.
  const groups = new Map<string, ShowTour[]>();
  for (const r of unique) {
    const key = r.title.toLowerCase().split(/\s+/)[0];
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const refs: ShowTour[] = [];
  for (let round = 0; refs.length < unique.length; round++) for (const g of groups.values()) if (g[round]) refs.push(g[round]);
  const walk = WALK.flatMap((w) => {
    const t = all.find((x) => x.slug === w.slug && x.show);
    return t ? [{ ...w, src: `/skaerm/walk/${w.slug}.jpg`, title: t.title, logo: t.logo }] : [];
  });

  // The wall of places: every published customer tour (one per scan), the owner's pick first - smaller pictures, as
  // they're shown small and many at once.
  const seenPic = new Set<string>();
  const wall = all
    .filter((t) => t.published && t.logo && t.images.length && !/(^|-)(test|demo|kopi)(-|$)/.test(t.slug) && !seenPic.has(t.images[0]) && seenPic.add(t.images[0]))
    .sort((a, b) => a.order - b.order)
    .slice(0, 24)
    .map((t) => ({ title: t.title, img: t.images[0].replace("width=1600", "width=720") }));
  // The menu example: Halvorsminde's own menu, in its colours.
  const hm = all.find((t) => t.slug === "halvorsminde-efterskole-og-halvor-fri-fagskole" && t.show);
  const menu = hm ? { logo: hm.logo, main: hm.main } : null;

  const site = `${getAppBaseUrl().replace(/\/+$/, "")}/?utm_source=showroom&utm_medium=skaerm`;
  const qr = await QRCode.toString(site, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });
  const data = JSON.stringify({ tours, refs, walk, wall, menu }).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nextview360 - showroom</title>
<meta name="robots" content="noindex">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;overflow:hidden;background:#eef3f9;color:#0b1220;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;cursor:none;-webkit-user-select:none;user-select:none}
  #c{position:absolute;left:50%;top:50%;width:1080px;height:1920px;margin:-960px 0 0 -540px;overflow:hidden;background:radial-gradient(120% 60% at 100% 0%,#dbeafe 0%,#f5f8fc 55%,#ffffff 100%)}
  .abs{position:absolute;left:0;top:0;right:0;bottom:0}
  /* Top: who we are */
  #top{position:absolute;left:64px;right:64px;top:56px;height:70px;display:flex;align-items:center;justify-content:space-between;z-index:4}
  #top img{height:52px}
  #top span{font-size:30px;font-weight:700;letter-spacing:-.01em;color:#1e3a5f}
  /* The scenes */
  #scene{position:absolute;left:0;right:0;top:160px;height:1300px;overflow:hidden}
  .sc{position:absolute;left:0;top:0;right:0;bottom:0;opacity:0;transition:opacity .9s}
  .sc.on{opacity:1}
  .bgimg{position:absolute;left:-6%;top:-6%;right:-6%;bottom:-6%;background-size:cover;background-position:center;animation:kb 11s ease-out both}
  .veil{position:absolute;left:0;top:0;right:0;bottom:0;background:linear-gradient(180deg,rgba(245,248,252,0) 0%,rgba(245,248,252,.1) 35%,rgba(245,248,252,.88) 62%,#f5f8fc 80%)}
  .veil.soft{background:linear-gradient(180deg,rgba(245,248,252,.93) 0%,rgba(245,248,252,.8) 55%,rgba(245,248,252,.6) 100%)}
  .txt{position:absolute;left:72px;right:72px;bottom:90px}
  /* The first scene: the real tour (Halvorsminde from the air, with its points and menu) across the top, the words under it. */
  .shot{position:absolute;left:0;right:0;top:0;height:720px;overflow:hidden}
  .shot .im{position:absolute;inset:0;background-size:cover;background-position:center 35%;animation:shotIn 9s ease-out both}
  .shot::after{content:"";position:absolute;left:0;right:0;bottom:0;height:150px;background:linear-gradient(180deg,rgba(245,248,252,0),#f5f8fc)}
  @keyframes shotIn{from{transform:scale(1.06)}to{transform:scale(1)}}
  .k{font-size:30px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#2563eb;animation:up .8s .2s both}
  .big{font-size:96px;line-height:1.02;font-weight:800;letter-spacing:-.03em;margin-top:18px;animation:up .9s .4s both}
  .big em{font-style:normal;color:#2563eb}
  .small{font-size:44px;line-height:1.22;font-weight:600;color:#475569;margin-top:26px;animation:up .9s 1.1s both}
  .late{animation-delay:3.2s}
  .chip{position:absolute;z-index:2;padding:12px 22px;border-radius:99px;font-size:24px;font-weight:800;box-shadow:0 6px 20px rgba(0,0,0,.35)}
  .chip.menu{right:20px;top:64px;background:#fff;color:#0b1220;animation:pop .6s 2.2s both}
  .chip.guide{left:50%;bottom:40px;margin-left:-120px;width:240px;text-align:center;background:#2563eb;color:#fff;animation:pop .6s 3s both}
  .chip.card{left:20px;right:20px;bottom:120px;padding:20px 22px;border-radius:26px;background:rgba(255,255,255,.95);color:#0b1220;font-size:24px;font-weight:600;animation:pop .6s 4.4s both}
  .chip.card b{display:block;font-size:28px;font-weight:800;margin-bottom:4px}
  .finger{position:absolute;z-index:3;width:84px;height:84px;border-radius:50%;background:rgba(255,255,255,.35);border:4px solid rgba(255,255,255,.85);left:60%;top:46%;animation:swipe 3.4s 1s ease-in-out 2 both}
  /* The places we've made tours for: a wall of pictures popping in */
  .wall{position:absolute;left:30px;right:30px;top:0;height:930px;overflow:hidden}
  .wall:after{content:"";position:absolute;left:0;right:0;bottom:0;height:120px;background:linear-gradient(180deg,rgba(245,248,252,0),#f5f8fc)}
  .wall:before{content:"";position:absolute;left:0;right:0;top:0;height:60px;z-index:1;background:linear-gradient(0deg,rgba(245,248,252,0),#f5f8fc)}
  /* Three columns gliding slowly (one moving layer each - every picture fetched and unpacked before, so nothing stutters) */
  .wcol{position:absolute;top:0;bottom:0;width:32.4%;overflow:hidden}
  .strip{position:absolute;left:0;right:0;top:0;will-change:transform;animation:wup linear infinite}
  .strip.dn{animation-name:wdn}
  .tile{position:relative;height:300px;margin-bottom:20px;border-radius:26px;overflow:hidden;background:#e2e8f0}
  .tile .im{position:absolute;left:0;top:0;right:0;bottom:0;background-size:cover;background-position:center}
  .tile .cap{position:absolute;left:0;right:0;bottom:0;padding:44px 18px 16px;background:linear-gradient(0deg,rgba(6,11,22,.85),rgba(6,11,22,0));color:#fff;font-size:23px;font-weight:800;line-height:1.15}
  @keyframes wup{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,-50%,0)}}
  @keyframes wdn{from{transform:translate3d(0,-50%,0)}to{transform:translate3d(0,0,0)}}
  .wall-txt{position:absolute;left:72px;right:72px;top:950px}
  .wall-txt .big{font-size:80px}
  /* What the tour can do: the website's rings, the real tour in the middle, the features popping out around it */
  .sc.navy{left:24px;right:24px;border-radius:44px;overflow:hidden;background:radial-gradient(60% 45% at 50% 56%,#2a3961 0%,#121d3b 70%)}
  .navy .head .k{color:#7fb0ff}
  .navy .head .big{color:#fff}
  .navy .head .big em{color:#7fb0ff}
  .orb{position:absolute;left:50%;top:740px;width:0;height:0}
  .orb .ring{position:absolute;border-radius:50%;border:2px solid rgba(174,184,211,.16);animation:breathe 6s ease-in-out infinite}
  .orb .r0{width:560px;height:560px;margin:-280px 0 0 -280px}
  .orb .r1{width:780px;height:780px;margin:-390px 0 0 -390px;border-color:rgba(174,184,211,.12);animation-delay:.6s}
  .orb .r2{width:1000px;height:1000px;margin:-500px 0 0 -500px;border-color:rgba(174,184,211,.09);animation-delay:1.2s}
  .orb .r3{width:1240px;height:1240px;margin:-620px 0 0 -620px;border-color:rgba(174,184,211,.06);animation-delay:1.8s}
  .core{position:absolute;width:430px;height:430px;margin:-215px 0 0 -215px;border-radius:50%;overflow:hidden;border:8px solid #fff;box-shadow:0 0 0 14px rgba(255,255,255,.12),0 30px 80px rgba(0,0,0,.45);animation:coreIn 1s .3s both}
  .core .im{position:absolute;left:0;top:0;right:0;bottom:0;background-size:auto 100%;background-position:52% 50%}
  .bub{position:absolute;width:350px;margin:-50px 0 0 -175px;display:flex;align-items:center;padding:16px 20px;border-radius:24px;background:#fff;box-shadow:0 16px 40px rgba(0,0,0,.35);animation:bub .7s cubic-bezier(.3,1.4,.5,1) both}
  .bub i{flex:none;width:58px;height:58px;border-radius:50%;margin-right:16px;color:#fff;font-style:normal;font-size:22px;font-weight:800;display:flex;align-items:center;justify-content:center}
  .bub b{display:block;font-size:27px;line-height:1.1;font-weight:800;color:#0b1220}
  .bub span{display:block;font-size:20px;line-height:1.2;font-weight:600;color:#64748b;margin-top:4px}
  @keyframes breathe{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.035);opacity:.7}}
  @keyframes coreIn{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
  @keyframes bub{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:none}}
  /* Vis mig rundt: the tour telling the place, stop by stop (Halvorsminde from the air, then inside) */
  .dev.g{height:760px}
  .gz{position:absolute;left:-40px;top:0;width:1081px;height:760px;background-size:100% 100%;transform-origin:0 0;will-change:transform;transition:transform 2.2s cubic-bezier(.45,0,.2,1)}
  .dev.g .rm{height:760px;transition:opacity .9s}
  .dev.g .rm img{height:760px;width:1363px;transition:transform 3.6s linear}
  .gbar{position:absolute;left:24px;right:24px;top:22px;display:flex;align-items:center;padding:14px 20px;border-radius:22px;background:rgba(10,15,25,.78);color:#fff;font-size:24px;font-weight:800}
  .gbar .play{flex:none;width:0;height:0;border:solid transparent;border-width:12px 0 12px 18px;border-left-color:#e8532a;margin-right:16px}
  .gbar .segs{flex:1;display:flex;margin-left:20px}
  .gbar .segs i{flex:1;height:8px;border-radius:4px;background:rgba(255,255,255,.25);margin-left:8px;overflow:hidden;position:relative}
  .gbar .segs i b{position:absolute;left:0;top:0;bottom:0;width:0;background:#e8532a;transition:width 2.8s linear}
  .gcard{position:absolute;left:24px;right:24px;bottom:24px;padding:22px 26px;border-radius:26px;background:#fff;box-shadow:0 14px 40px rgba(0,0,0,.35);transition:opacity .35s,transform .35s}
  .gcard.out{opacity:0;transform:translateY(16px)}
  .gcard .gk{font-size:20px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#e8532a}
  .gcard b{display:block;font-size:40px;font-weight:800;margin-top:4px}
  .gcard .say{display:flex;align-items:center;margin-top:10px;font-size:25px;font-weight:600;color:#475569}
  .gcard .say .wv{display:flex;align-items:flex-end;height:30px;margin-right:16px}
  .gcard .say .wv i{width:5px;margin-right:4px;border-radius:3px;background:#e8532a;animation:wave 1s infinite ease-in-out both}
  .g-txt{position:absolute;left:72px;right:72px;top:1090px}
  .g-txt .small{margin-top:0}
  /* A menu, as in a real tour: Halvorsminde's, opened and used */
  .dev{position:absolute;left:40px;right:40px;top:300px;height:960px;border-radius:36px;overflow:hidden;background:#111;box-shadow:0 30px 70px rgba(15,35,80,.3)}
  .dev .drone{position:absolute;left:0;top:0;right:0;bottom:0;background-size:cover;background-position:20% 30%}
  .dev .dim{position:absolute;left:0;top:0;right:0;bottom:0;background:#000;opacity:0;transition:opacity .6s}
  .dev .rm{position:absolute;left:0;top:0;right:0;height:960px;overflow:hidden;opacity:0;transition:opacity 1s}
  .dev .rm img{position:absolute;left:0;top:0;height:960px;width:4308px;will-change:transform;transition:transform 7s cubic-bezier(.3,0,.6,1)}
  .dev .rchip{position:absolute;left:28px;top:28px;padding:14px 26px;border-radius:99px;background:rgba(10,15,25,.75);color:#fff;font-size:30px;font-weight:800;opacity:0;transform:translateY(-20px);transition:opacity .5s,transform .5s}
  .mp{position:absolute;right:0;top:0;bottom:0;width:560px;background:#f7f7f5;transform:translate3d(100%,0,0);transition:transform .7s cubic-bezier(.3,0,.2,1);box-shadow:-10px 0 40px rgba(0,0,0,.3)}
  .mp .mh{padding:42px 30px 30px;text-align:center;color:#fff}
  .mp .mh img{height:104px;display:block;margin:0 auto 18px}
  .mp .mh b{display:block;font-size:30px;font-weight:800;letter-spacing:.1em;line-height:1.3}
  .mp .mh span{display:block;font-size:16px;font-weight:700;letter-spacing:.16em;margin-top:8px;opacity:.85}
  .mp .ob{margin:16px 24px 0;padding:18px 24px 18px 66px;border-radius:20px;background:#e8532a;color:#fff;position:relative}
  .mp .ob:before{content:"";position:absolute;left:28px;top:50%;margin-top:-13px;border:solid transparent;border-width:13px 0 13px 20px;border-left-color:#fff}
  .mp .ob b{display:block;font-size:27px;font-weight:800}
  .mp .ob span{display:block;font-size:20px;opacity:.9;margin-top:3px}
  .mp .row{position:relative;margin-top:14px;padding:22px 30px;font-size:29px;border-top:1px solid #e4e4e0;color:#1f2937}
  .mp .row:after{content:"+";position:absolute;right:30px;top:18px;font-size:34px;color:#555}
  .mp .row.plain:after{content:none}
  .mp .row.open{color:#e8532a}
  .mp .row.open:after{content:"–";color:#e8532a}
  .mp .row + .row{margin-top:0}
  .mp .sub{overflow:hidden;max-height:0;transition:max-height .6s ease}
  .mp .sub.open{max-height:400px}
  .mp .it{padding:13px 30px 13px 52px;font-size:26px;color:#4b5563;transition:background .3s,color .3s}
  .mp .it.hit{background:#fde3da;color:#e8532a;font-weight:700}
  .finger{position:absolute;left:520px;top:1100px;width:86px;height:86px;margin:-43px 0 0 -43px;border-radius:50%;background:rgba(255,255,255,.55);border:4px solid #fff;box-shadow:0 8px 24px rgba(0,0,0,.35);transition:left 1s cubic-bezier(.4,0,.2,1),top 1s cubic-bezier(.4,0,.2,1),opacity .4s,transform .15s}
  .finger.tap{transform:scale(.78)}
  .finger.tap:after{content:"";position:absolute;left:-4px;top:-4px;right:-4px;bottom:-4px;border-radius:50%;animation:ring .7s ease-out}
  /* One customer up close */
  /* How it works */
  .steps{position:absolute;left:72px;right:72px;top:330px}
  .step{display:flex;align-items:center;margin-bottom:64px;animation:right .8s both}
  .step .n{flex:none;width:150px;height:150px;border-radius:44px;background:#2563eb;display:flex;align-items:center;justify-content:center;font-size:76px;margin-right:44px;color:#fff;box-shadow:0 18px 50px rgba(37,99,235,.3)}
  .step b{display:block;font-size:58px;line-height:1.05;font-weight:800;letter-spacing:-.02em}
  .step span{display:block;font-size:36px;color:#475569;margin-top:10px;line-height:1.25}
  .head{position:absolute;left:72px;right:72px;top:80px}
  .head .big{font-size:84px}
  /* What the tour can do */
  .feats{position:absolute;left:72px;right:72px;top:380px}
  .feat{display:flex;align-items:center;font-size:52px;font-weight:700;margin-bottom:46px;animation:right .7s both}
  .feat i{flex:none;width:76px;height:76px;border-radius:50%;background:#34c759;margin-right:34px;position:relative}
  .feat i:after{content:"";position:absolute;left:24px;top:14px;width:20px;height:36px;border:solid #fff;border-width:0 9px 9px 0;transform:rotate(45deg)}
  /* The count */
  .count{position:absolute;left:0;right:0;top:300px;text-align:center}
  .count .num{font-size:330px;line-height:1;font-weight:900;letter-spacing:-.05em;background:linear-gradient(180deg,#0b1220,#2563eb);-webkit-background-clip:text;background-clip:text;color:transparent;animation:pop 1s .2s both}
  .count .small{font-size:56px;margin:30px 90px 0}
  /* The ask */
  .ask{position:absolute;left:72px;right:72px;top:300px;text-align:center}
  .ask .big{font-size:120px}
  .arrow{position:absolute;left:50%;top:1000px;width:120px;height:120px;margin-left:-60px;border:solid #2563eb;border-width:0 22px 22px 0;transform:rotate(45deg);animation:bounce 1.2s 1.6s infinite both}
  /* The walk: a 360° panorama of each tour turning on a MacBook, then on into the next one. The picture sits in a
     plain rectangle (always clipped, on any browser) and the bezel is drawn on top of it, its round inner corners
     covering the picture's square ones - a rounded overflow doesn't clip moving pictures on the screen's browser. */
  .mac{position:absolute;left:60px;top:200px;width:960px;height:628px;animation:pop 1s .2s both}
  .mac .scr{position:absolute;left:18px;top:18px;width:924px;height:564px;overflow:hidden;background:#0b1220}
  .mac .bez{position:absolute;left:0;top:0;width:960px;height:600px;box-sizing:border-box;border:18px solid #0d1017;border-radius:30px;z-index:6;pointer-events:none;box-shadow:0 30px 80px rgba(15,35,80,.25)}
  .mac .cam{position:absolute;left:50%;top:6px;width:7px;height:7px;margin-left:-3px;border-radius:50%;background:#2b3240;z-index:7}
  .mac .base{position:absolute;left:-40px;top:598px;width:1040px;height:26px;border-radius:0 0 26px 26px/0 0 18px 18px;background:linear-gradient(180deg,#e4e7ec 0%,#b9bfc9 60%,#8d94a0 100%);z-index:6}
  .mac .base i{position:absolute;left:50%;top:0;width:170px;height:10px;margin-left:-85px;border-radius:0 0 12px 12px;background:#a3a9b4}
  .mac .pw{position:absolute;left:0;top:0;height:564px;will-change:transform,opacity;transition:opacity .8s ease}
  .mac .pw img{position:absolute;top:0;height:564px;width:auto;max-width:none}
  .mac .pw.go{transition:transform 6s cubic-bezier(.45,.05,.55,.95),opacity .8s ease}
  .walk .room{position:absolute;left:20px;top:20px;z-index:4;padding:10px 20px;border-radius:99px;background:rgba(11,18,32,.72);color:#fff;font-size:22px;font-weight:800;transition:opacity .4s}
  .mac .chip.menu{top:20px;right:20px;font-size:22px;z-index:4}
  .walk .bar{position:absolute;left:24px;right:24px;bottom:16px;height:6px;border-radius:9px;background:rgba(255,255,255,.35);z-index:4;overflow:hidden}
  .walk .bar i{display:block;height:100%;width:0;background:#fff;border-radius:9px;transition:width .6s}
  .walk .who{position:absolute;left:0;right:0;top:100px;height:60px;text-align:center;font-size:30px;font-weight:800;color:#0b1220;line-height:60px;transition:opacity .4s}
  .walk .who img{height:56px;max-width:300px;object-fit:contain;vertical-align:middle;margin-right:16px;filter:brightness(0);opacity:.85}
  .walk .mac-txt{position:absolute;left:72px;right:72px;top:900px;text-align:center}
  .walk .mac-txt .big{font-size:68px}
  .cap2{transition:opacity .6s}
  /* What the tour can do, drawn on the screen while it turns */
  .ov{position:absolute;z-index:3;animation:pop .6s both}
  .ov.card{left:18px;right:18px;bottom:130px;padding:20px 22px;border-radius:26px;background:rgba(255,255,255,.96);color:#0b1220;box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .ov.card .ph{height:110px;border-radius:16px;background-size:cover;background-position:center;margin-bottom:14px}
  .ov.card b{display:block;font-size:30px;font-weight:900}
  .ov.card span{display:block;font-size:22px;color:#475569;margin-top:4px;line-height:1.25}
  .ov.card .btn{display:inline-block;margin-top:14px;padding:10px 22px;border-radius:99px;background:#2563eb;color:#fff;font-size:22px;font-weight:800}
  .ov.way{left:0;right:0;top:0;bottom:0;animation:none}
  .ov.way .dot{position:absolute;width:30px;height:30px;margin-left:-15px;border-radius:50%;background:#22c55e;border:5px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.4);opacity:0;animation:dot 2.4s infinite both}
  .ov.way .pill{position:absolute;left:50%;top:150px;margin-left:-170px;width:340px;text-align:center;padding:14px 0;border-radius:99px;background:#22c55e;color:#fff;font-size:24px;white-space:nowrap;font-weight:900;box-shadow:0 8px 24px rgba(0,0,0,.35);animation:pop .6s .2s both}
  .ov.media{left:18px;right:18px;bottom:130px;animation:pop .6s both}
  .ov.media .row{display:flex}
  .ov.media .row i{flex:1;height:150px;border-radius:16px;margin-right:10px;background-size:cover;background-position:center;box-shadow:0 8px 20px rgba(0,0,0,.35);animation:pop .5s both}
  .ov.media .row i:last-child{margin-right:0}
  .ov.media .lnk{margin-top:14px;padding:16px 22px;border-radius:20px;background:#fff;color:#0b1220;font-size:24px;font-weight:800;box-shadow:0 8px 20px rgba(0,0,0,.3);animation:pop .5s 1.2s both}
  .ov.media .lnk em{font-style:normal;color:#2563eb;float:right}
  .ov.people{left:18px;right:18px;bottom:130px;padding:20px;border-radius:26px;background:rgba(255,255,255,.96);color:#0b1220;box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .ov.people b{display:block;font-size:28px;font-weight:900;margin-bottom:14px}
  .ov.people .p{display:flex;align-items:center;margin-top:12px;animation:right .5s both}
  .ov.people .p i{flex:none;width:64px;height:64px;border-radius:50%;margin-right:16px;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:26px;font-weight:900;color:#fff}
  .ov.people .p span{font-size:22px;color:#475569;line-height:1.2}
  .ov.people .p span strong{display:block;font-size:24px;color:#0b1220}
  .ov.video{left:18px;right:18px;top:150px;height:230px;border-radius:22px;overflow:hidden;background:#000;box-shadow:0 10px 30px rgba(0,0,0,.45)}
  .ov.video .im{position:absolute;left:-10%;top:-10%;right:-10%;bottom:-10%;background-size:cover;background-position:center;animation:kb 7s linear both;opacity:.85}
  .ov.video .play{position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;background:rgba(255,255,255,.92);animation:pulse 1.6s infinite}
  .ov.video .play:after{content:"";position:absolute;left:33px;top:24px;border-style:solid;border-width:18px 0 18px 28px;border-color:transparent transparent transparent #0b1220}
  .ov.video .prog{position:absolute;left:16px;right:16px;bottom:14px;height:6px;border-radius:6px;background:rgba(255,255,255,.35)}
  .ov.video .prog i{display:block;height:100%;width:0;border-radius:6px;background:#fff;animation:grow 6s 1s linear both}
  .ov.spots{left:0;right:0;top:0;bottom:0;animation:none}
  .ov.spots .s{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(255,255,255,.95);color:#2563eb;font-size:34px;font-weight:900;text-align:center;line-height:56px;box-shadow:0 0 0 0 rgba(255,255,255,.7);animation:ring 1.8s infinite,pop .5s both}
  .ov.spots .tip{position:absolute;left:18px;right:18px;bottom:130px;padding:18px 22px;border-radius:22px;background:rgba(255,255,255,.96);color:#0b1220;font-size:22px;line-height:1.3;box-shadow:0 10px 30px rgba(0,0,0,.35);animation:pop .6s 2.4s both}
  .ov.spots .tip b{display:block;font-size:26px;font-weight:900}
  .ov.guide{left:18px;right:18px;bottom:130px;padding:18px 22px;border-radius:22px;background:rgba(11,18,32,.82);color:#fff;font-size:24px;line-height:1.3;box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .ov.guide .wave{display:flex;align-items:flex-end;height:34px;margin-bottom:10px}
  .ov.guide .wave i{width:6px;margin-right:5px;border-radius:4px;background:#7cc4ff;animation:wave 1s infinite ease-in-out both}
  .feat-k{font-size:28px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#2563eb;margin-bottom:10px}
  .mac .ov.card{left:24px;right:auto;width:360px;bottom:44px}
  .mac .ov.card .ph{height:90px}
  .mac .ov.way .pill{top:76px}
  .mac .ov.media{left:24px;right:auto;width:440px;bottom:44px}
  .mac .ov.media .row i{height:120px}
  .mac .ov.people{left:24px;right:auto;width:380px;bottom:44px}
  .mac .ov.video{left:auto;right:24px;width:440px;top:76px;height:248px}
  .mac .ov.video .im{animation:none}
  .mac .ov.spots .tip{left:24px;right:auto;width:380px;bottom:44px}
  .mac .ov.guide{left:24px;right:auto;width:480px;bottom:44px}
  @keyframes dot{0%{opacity:0;transform:scale(.4)}20%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}
  @keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.1)}}
  @keyframes grow{from{width:0}to{width:100%}}
  @keyframes ring{0%{box-shadow:0 0 0 0 rgba(255,255,255,.7)}100%{box-shadow:0 0 0 26px rgba(255,255,255,0)}}
  @keyframes wave{0%,100%{height:8px}50%{height:34px}}
  /* Every kind of place - the film's turning list of words */
  .wheel{position:absolute;left:0;right:0;top:360px;height:700px;overflow:hidden}
  .wheel .col{position:absolute;left:0;right:0;top:0;text-align:center;transition:transform .7s cubic-bezier(.3,.7,.3,1)}
  .wheel .w{height:100px;line-height:100px;font-size:72px;font-weight:800;letter-spacing:-.02em;color:#94a3b8;opacity:.35;transition:opacity .5s,color .5s,transform .5s}
  .wheel .w.on{color:#0b1220;opacity:1;transform:scale(1.25)}
  .wheel:before,.wheel:after{content:"";position:absolute;left:0;right:0;height:220px;z-index:2;pointer-events:none}
  .wheel:before{top:0;background:linear-gradient(#f7f9fc,rgba(247,249,252,0))}
  .wheel:after{bottom:0;background:linear-gradient(rgba(247,249,252,0),#f7f9fc)}
  .end{position:absolute;left:72px;right:72px;top:330px;text-align:center}
  .end img{height:110px;margin-bottom:60px;animation:pop .9s .2s both}
  .end .big{font-size:104px}
  /* Bottom: the customers running past, and the QR code - always there */
  #refs{position:absolute;left:0;right:0;top:1480px;height:190px;border-top:2px solid rgba(11,18,32,.07)}
  #refs .lbl{position:absolute;left:72px;top:26px;font-size:26px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#2563eb}
  #refs .rail{position:absolute;left:0;right:0;top:76px;height:96px;overflow:hidden}
  /* Steps one name at a time (a short eased slide, then a pause) instead of running all the time: a constant slow
     slide stutters as soon as the TV's GPU drops a frame, and the strip only ever holds the few names that fit, so
     its layer stays small. */
  #refs .run{position:absolute;left:72px;top:0;height:96px;white-space:nowrap;will-change:transform;transform:translate3d(0,0,0)}
  #refs .r{display:inline-block;vertical-align:top;height:96px;margin-right:22px;padding:0 28px 0 18px;border-radius:24px;background:#fff;border:2px solid #e2e8f0;color:#0b1220;font-size:26px;font-weight:800;line-height:92px;white-space:nowrap}
  /* The logo in its own colours on its own background (as in Arpo's tour list), and the name beside it - not every
     logo is known. */
  #refs .r img{display:inline-block;vertical-align:middle;height:64px;width:auto;min-width:64px;max-width:170px;padding:8px 12px;margin:-4px 16px 0 0;border-radius:16px;background:#0b1220;object-fit:contain}
  #cta{position:absolute;left:56px;right:56px;top:1690px;height:200px;border-radius:40px;background:#0b1220;color:#fff;box-shadow:0 20px 50px rgba(15,35,80,.25);display:flex;align-items:center;padding:0 26px 0 50px}
  #cta div{flex:1}
  #cta b{display:block;font-size:50px;line-height:1.05;font-weight:900;letter-spacing:-.02em}
  #cta span{display:block;font-size:30px;color:#a9bfdc;margin-top:10px;font-weight:600}
  #cta svg{flex:none;width:164px;height:164px;display:block;background:#fff;padding:12px;border-radius:18px}
  @keyframes kb{from{transform:scale(1.02)}to{transform:scale(1.14) translate(-2%,-1.5%)}}
  @keyframes up{from{opacity:0;transform:translateY(50px)}to{opacity:1;transform:none}}
  @keyframes right{from{opacity:0;transform:translateX(-80px)}to{opacity:1;transform:none}}
  @keyframes pop{from{opacity:0;transform:translateY(60px) scale(.94)}to{opacity:1;transform:none}}
  @keyframes pan{from{transform:translateX(0)}to{transform:translateX(-66.66%)}}
  @keyframes swipe{0%{opacity:0;transform:translateX(0)}15%{opacity:1}70%{opacity:1;transform:translateX(-170px)}100%{opacity:0;transform:translateX(-170px)}}
  @keyframes blink{0%,100%{opacity:1}50%{opacity:.35}}
  @keyframes bounce{0%,100%{transform:translateY(0) rotate(45deg)}50%{transform:translateY(40px) rotate(45deg)}}
</style></head>
<body>
<div id="c">
  <div id="top"><img src="/logo.png" alt="Nextview360"><span>Nextview360 Tour</span></div>
  <div id="scene"></div>
  <div id="refs"><div class="lbl">Har hjulpet blandt andre</div><div class="rail"><div class="run" id="run"></div></div></div>
  <div id="cta"><div><b>Skal jeres sted også kunne ses?</b><span>Scan og se, hvad en tour kan gøre for jer</span></div>${qr}</div>
</div>
<script>
(function(){
  var D=${data};
  var C=document.getElementById('c'), scene=document.getElementById('scene');
  // One fixed canvas, scaled to whatever the screen reports.
  function fit(){var s=Math.min(window.innerWidth/1080,window.innerHeight/1920);C.style.transform='scale('+s+')'}
  fit(); window.addEventListener('resize',fit);
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e}
  function url(u){return 'url("'+String(u).replace(/["\\\\]/g,'')+'")'}
  function bg(cls,u){var e=el('div',cls);if(u)e.style.backgroundImage=url(u);return e}
  function delay(e,s){e.style.animationDelay=s+'s';return e}
  var T=D.tours, ti=0, pi=0;
  function tour(){var t=T[ti%T.length];ti++;return t}
  function pic(){var all=[];for(var i=0;i<T.length;i++)all=all.concat(T[i].images);return all.length?all[(pi++)%all.length]:null}
  function words(box,k,big,small,lateSmall){if(k)box.appendChild(el('div','k',k));var b=el('div','big');b.innerHTML=big;box.appendChild(b);if(small){var s=el('div','small'+(lateSmall?' late':''),small);box.appendChild(s)}return box}

  // The story, told again and again. Each scene: [seconds, build()].
  var W=D.walk;
  // Vis mig rundt at Halvorsminde: each stop shows the very room it tells about (pictures from the tour's own scans).
  var gkeep=[], GS=[['Her bor du','4-mandsværelse','Her bor fire elever sammen.','vaerelse'],['Din hverdag','Spisesalen','Her spiser hele skolen sammen.','spisesal'],['Din hverdag','Fællesrummet','Her samles alle på skolen.','faellesrum'],['Din hverdag','Foredragssalen','Her holdes foredragene.','foredrag'],['Sport og bevægelse','Hallen','Her dyrker man sport.','hallen'],['Sport og bevægelse','Fitness','Her træner man.','fitness']];
  for(var g=0;g<GS.length;g++){GS[g][3]='/skaerm/guide/'+GS[g][3]+'.jpg';var gi=new Image();gi.src=GS[g][3];if(gi.decode)gi.decode().catch(function(){});gkeep.push(gi)}
  // Fetch and unpack every panorama at once, so stepping into the next place never waits for a picture.
  var pre=[];for(var q=0;q<W.length;q++){var pi2=new Image();pi2.src=W[q].src;if(pi2.decode)pi2.decode().catch(function(){});pre.push(pi2)}
  // The same for the wall of places: all its pictures ready before it glides in.
  for(var q2=0;q2<D.wall.length;q2++){var wi=new Image();wi.src=D.wall[q2].img;if(wi.decode)wi.decode().catch(function(){});pre.push(wi)}
  var scenes=[
    // 1. The question (the film's opening)
    [9,function(s){var sh=el('div','shot');sh.appendChild(bg('im','/skaerm/hook-tour.jpg'));s.appendChild(sh);s.appendChild(words(el('div','txt'),'Før de står i døren','Lever jeres hjemmeside op til <em>jeres sted</em>?','For mange virksomheder viser den ikke, hvad kunderne møder ude hos jer.',false))}],
    // 2. The penny drops: a MacBook walking through real tours, one place after another
    [W.length*7+2,function(s){if(!W.length)return false;s.className+=' walk';
      var who=el('div','who');s.appendChild(who);
      var mac=el('div','mac');var p=el('div','scr');mac.appendChild(p);var bz=el('div','bez');mac.appendChild(bz);mac.appendChild(el('div','cam'));var base=el('div','base');base.appendChild(el('i'));mac.appendChild(base);var room=el('div','room');p.appendChild(room);var bar=el('div','bar');var bi=el('i');bar.appendChild(bi);p.appendChild(bar);p.appendChild(el('div','chip menu','Menu'));s.appendChild(mac);
      var tx=el('div','mac-txt');var cap=el('div','cap2');tx.appendChild(cap);s.appendChild(tx);
      // What each step shows, and what it says under the screen.
      var SAY={card:['Stedkort','Alt det vigtige om <em>hvert sted</em>'],way:['Find vej','Touren <em>viser vejen</em>'],media:['Billeder og links','Billeder og <em>links</em> i touren'],people:['Mød menneskene','Mød <em>lærerne</em> og personalet'],video:['Video','<em>Video</em> i touren'],spots:['Tryk og læs mere','Tryk og <em>læs mere</em>'],guide:['Vis mig rundt','Touren <em>fortæller</em>']};
      function ov(st,img){var o=el('div','ov '+st.feature);var f=st.feature;
        if(f==='card'){var ph=el('div','ph');ph.style.backgroundImage=url(img);o.appendChild(ph);o.appendChild(el('b','',st.room));o.appendChild(el('span','','Åbningstider, menu og det praktiske.'));o.appendChild(el('div','btn','Book bord'));o.style.animationDelay='1.6s'}
        if(f==='way'){o.appendChild(el('div','pill','Find vej → Omklædning'));var pts=[[50,92],[50,80],[51,70],[53,62],[55,56],[57,51]];for(var i=0;i<pts.length;i++){var d=el('div','dot');d.style.left=pts[i][0]+'%';d.style.top=pts[i][1]+'%';d.style.animationDelay=(1+i*.18)+'s';d.style.width=d.style.height=(30-i*3)+'px';o.appendChild(d)}}
        if(f==='media'){var r=el('div','row');for(var i=0;i<3;i++){var t=el('i');t.style.backgroundImage=url(img);t.style.backgroundPosition=(20+i*30)+'% center';t.style.animationDelay=(1.2+i*.25)+'s';r.appendChild(t)}o.appendChild(r);var l=el('div','lnk','Se hele sortimentet');l.appendChild(el('em','','↗'));o.appendChild(l);o.style.animationDelay='1s'}
        if(f==='people'){o.appendChild(el('b','','Mød lærerne'));var c=['#2563eb','#db2777','#16a34a'],w=['Lærer i musik','Lærer i idræt','Køkkenet'];for(var i=0;i<3;i++){var q=delay(el('div','p'),1.8+i*.35);var av=el('i','',['A','M','K'][i]);av.style.background=c[i];q.appendChild(av);var sp=el('span');sp.appendChild(el('strong','',['Underviser','Underviser','Køkkenchef'][i]));sp.appendChild(document.createTextNode(w[i]));q.appendChild(sp);o.appendChild(q)}o.style.animationDelay='1.4s'}
        if(f==='video'){var im=el('div','im');im.style.backgroundImage=url(img);o.appendChild(im);o.appendChild(el('div','play'));var pr=el('div','prog');pr.appendChild(el('i'));o.appendChild(pr);o.style.animationDelay='1.2s'}
        if(f==='spots'){var sp2=[[30,38],[70,45],[48,60]];for(var i=0;i<sp2.length;i++){var d=el('div','s','+');d.style.left=sp2[i][0]+'%';d.style.top=sp2[i][1]+'%';d.style.animationDelay='0s,'+(1+i*.3)+'s';o.appendChild(d)}var tip=el('div','tip');tip.appendChild(el('b','',st.room));tip.appendChild(document.createTextNode('Tryk på punkterne og læs om stedet.'));o.appendChild(tip)}
        if(f==='guide'){var wv=el('div','wave');for(var i=0;i<14;i++){var b=el('i');b.style.animationDelay=(i*.07)+'s';wv.appendChild(b)}o.appendChild(wv);o.appendChild(document.createTextNode('"Velkommen i '+st.room.toLowerCase()+'."'));o.style.animationDelay='1.4s'}
        return o}
      var k=0,cur=null,curOv=null,H=564,VW=924;
      function name(st){who.style.opacity='0';setTimeout(function(){who.innerHTML='';if(st.logo){var lg=document.createElement('img');lg.src=st.logo;who.appendChild(lg)}who.appendChild(document.createTextNode(st.title));who.style.opacity='1'},400)}
      function say(st){var x=SAY[st.feature]||['',''];cap.style.opacity='0';setTimeout(function(){cap.innerHTML='';var kk=el('div','feat-k',x[0]+' - '+st.kind);cap.appendChild(kk);var bb=el('div','big');bb.innerHTML=x[1];cap.appendChild(bb);cap.style.opacity='1'},500)}
      // The panorama twice side by side, so turning past its seam never shows an edge.
      function show(){if(k>=W.length)return;var st=W[k];var w=Math.round(H*4.49);
        var pw=el('div','pw');pw.style.width=(2*w)+'px';for(var j=0;j<2;j++){var im=document.createElement('img');im.src=st.src;im.style.left=(j*w)+'px';im.style.width=w+'px';pw.appendChild(im)}
        var x0=(st.from+0.0525)*w-VW/2;if(x0<0)x0+=w;var x1=x0+(st.to-st.from)*w;
        pw.style.transform='translateX('+(-x0)+'px)';pw.style.opacity='0';p.insertBefore(pw,room);
        if(cur){var o=cur;o.style.opacity='0';setTimeout(function(){o.parentNode&&o.parentNode.removeChild(o)},900)}
        if(curOv){var oo=curOv;oo.style.transition='opacity .4s';oo.style.opacity='0';setTimeout(function(){oo.parentNode&&oo.parentNode.removeChild(oo)},500)}
        cur=pw;room.style.opacity='0';name(st);say(st);
        curOv=ov(st,st.src);p.insertBefore(curOv,bar);
        setTimeout(function(){pw.style.opacity='1';room.textContent=st.room;room.style.opacity='1';bi.style.width=((k+1)/W.length*100)+'%'},40);
        setTimeout(function(){pw.className='pw go';pw.style.transform='translateX('+(-x1)+'px)'},900);
        k++;setTimeout(show,7000)}
      setTimeout(show,500)}],
    // 3. A menu, as in a real tour: Halvorsminde's opened, a place picked - and you're standing in it
    [13,function(s){var M=D.menu;if(!M)return false;s.appendChild(words(el('div','head'),'Eksempel på en menu','Alt er <em>ét tryk</em> væk',null));
      var dv=el('div','dev');dv.appendChild(bg('drone','/skaerm/hook-tour.jpg'));var dim=el('div','dim');dv.appendChild(dim);
      var rm=el('div','rm');var ri=document.createElement('img');ri.src='/skaerm/walk/halvorsminde-efterskole-og-halvor-fri-fagskole.jpg';ri.style.transform='translate3d(-1535px,0,0)';rm.appendChild(ri);dv.appendChild(rm);var chip=el('div','rchip','Fællesrummet');dv.appendChild(chip);
      var mp=el('div','mp');var mh=el('div','mh');mh.style.background=M.main;if(M.logo){var lg=document.createElement('img');lg.src=M.logo;mh.appendChild(lg)}mh.appendChild(el('b','','HALVORSMINDE'));mh.appendChild(el('span','','EFTERSKOLE OG FRI FAGSKOLE'));mp.appendChild(mh);
      function ob(t,u){var x=el('div','ob');x.appendChild(el('b','',t));x.appendChild(el('span','',u));mp.appendChild(x)}
      ob('Vis mig rundt','6 steder, ca. 1 min');ob('Linjefagene','9 steder, ca. 2 min');
      var r0=el('div','row plain','Velkommen til Halvorsminde');mp.appendChild(r0);mp.appendChild(el('div','row','Her bor du'));
      var hv=el('div','row','Din hverdag');mp.appendChild(hv);var sub=el('div','sub');var its=['Spisesalen','Fællesrummet','Foredragssalen','Dramasalen'];var hit=null;
      for(var i=0;i<its.length;i++){var it=el('div','it',its[i]);if(i===1)hit=it;sub.appendChild(it)}mp.appendChild(sub);mp.appendChild(el('div','row','Skoledagen'));
      dv.appendChild(mp);var fg=el('div','finger');dv.appendChild(fg);s.appendChild(dv);
      // The finger goes to a row of the menu (measured where it is now) and taps it.
      function at(e){fg.style.left=(dv.offsetWidth-560+e.offsetLeft+190)+'px';fg.style.top=(e.offsetTop+e.offsetHeight/2+(e.parentNode===sub?sub.offsetTop:0))+'px'}
      function tap(f){fg.className='finger tap';setTimeout(function(){fg.className='finger';f()},180)}
      setTimeout(function(){mp.style.transform='translate3d(0,0,0)';dim.style.opacity='.45'},900);
      setTimeout(function(){at(hv)},2000);
      setTimeout(function(){tap(function(){hv.className='row open';sub.className='sub open'})},3200);
      setTimeout(function(){at(hit)},4300);
      setTimeout(function(){tap(function(){hit.className='it hit'})},5500);
      setTimeout(function(){mp.style.transform='translate3d(100%,0,0)';fg.style.opacity='0';dim.style.opacity='0';rm.style.opacity='1'},6300);
      setTimeout(function(){ri.style.transform='translate3d(-2400px,0,0)';chip.style.opacity='1';chip.style.transform='none'},6500)}],
    // 3b. Vis mig rundt: one story through the whole place - from the air into each room, and it always shows what it tells about
    [24,function(s){var M=D.menu;if(!M)return false;s.appendChild(words(el('div','head'),'Vis mig rundt','Guidet <em>hele vejen</em>',null));
      var dv=el('div','dev g');var gz=bg('gz','/skaerm/hook-tour.jpg');dv.appendChild(gz);
      var bar=el('div','gbar');bar.appendChild(el('i','play'));var lab=el('span','','Vis mig rundt');bar.appendChild(lab);var segs=el('div','segs');var fills=[];for(var i=0;i<GS.length;i++){var sg=el('i');var f=el('b');sg.appendChild(f);fills.push(f);segs.appendChild(sg)}bar.appendChild(segs);
      var card=el('div','gcard out');dv.appendChild(bar);dv.appendChild(card);s.appendChild(dv);
      var tx=el('div','g-txt');tx.appendChild(el('div','small','Touren tager jeres kunder i hånden og viser alle jeres faciliteter og muligheder på én gang, med speak.'));s.appendChild(tx);
      var k=0,room=null;
      function stop(){if(k>=GS.length)return;var st=GS[k];card.className='gcard out';
        // The room the story is about, coming in over the last one and turning slowly.
        var rm=el('div','rm');var im=document.createElement('img');im.src=st[3];rm.appendChild(im);dv.insertBefore(rm,bar);
        setTimeout(function(){rm.style.opacity='1';im.style.transform='translate3d(-363px,0,0)'},40);
        var old=room;room=rm;if(old)setTimeout(function(){old.parentNode&&old.parentNode.removeChild(old)},1200);
        lab.textContent='Stop '+(k+1)+' af '+GS.length;fills[k].style.width='100%';
        setTimeout(function(){card.innerHTML='';card.appendChild(el('div','gk',st[0]));card.appendChild(el('b','',st[1]));var sy=el('div','say');var wv=el('div','wv');for(var i=0;i<12;i++){var b=el('i');b.style.animationDelay=(i*.08)+'s';wv.appendChild(b)}sy.appendChild(wv);sy.appendChild(document.createTextNode(st[2]));card.appendChild(sy);card.className='gcard'},700);
        k++;setTimeout(stop,3400)}
      // First from the air down to where the story starts (the rooms are in the long building in the middle).
      setTimeout(function(){gz.style.transform='translate3d('+(540-.442*1081*2.3)+'px,'+(380-.482*760*2.3)+'px,0) scale(2.3)'},700);
      setTimeout(stop,2600)}],
    // 4. Places that already do it
    [13,function(s){var L=D.wall;if(L.length<3)return false;var w=el('div','wall');var cols=[[],[],[]];for(var i=0;i<L.length;i++)cols[i%3].push(L[i]);
      for(var c=0;c<3;c++){var items=cols[c];if(!items.length)continue;
        // Enough pictures to more than fill the column, then all of them twice, so the line glides on without an end.
        var seq=[];while(seq.length*320<1000||seq.length<items.length)seq=seq.concat(items);seq=seq.concat(seq);
        var col=el('div','wcol');col.style.left=(c*33.8)+'%';var strip=el('div','strip'+(c===1?' dn':''));
        for(var j=0;j<seq.length;j++){var tl=el('div','tile');tl.appendChild(bg('im',seq[j].img));tl.appendChild(el('div','cap',seq[j].title));strip.appendChild(tl)}
        strip.style.animationDuration=(seq.length/2*5.5)+'s';strip.style.animationDelay=(-c*2.2)+'s';col.appendChild(strip);w.appendChild(col)}
      s.appendChild(w);s.appendChild(words(el('div','wall-txt'),'Lavet af os','Online nu hos rigtige kunder',null))}],
    // 5. Every kind of place (the film's turning list)
    [10,function(s){s.appendChild(words(el('div','head'),'Til alle slags steder','Hvad er jeres?',null));var wh=el('div','wheel');var col=el('div','col');var x=['Efterskole','Restaurant','Fitnesscenter','Hotel','Showroom','Camping','Butik','Oplevelsespark','Konferencecenter','Depotrum','Friskole','Museum','Feriecenter','Selskabslokale'];for(var i=0;i<x.length;i++)col.appendChild(el('div','w',x[i]));wh.appendChild(col);s.appendChild(wh);var i2=0;function turn(){if(i2>=x.length)return;var ws=col.children;for(var j=0;j<ws.length;j++)ws[j].className=j===i2?'w on':'w';col.style.transform='translateY('+(300-i2*100)+'px)';i2++;setTimeout(turn,650)}turn()}],
    // 6. How it works
    [10,function(s){s.appendChild(words(el('div','head'),'Sådan gør vi','Vi står for hele processen',null));var st=el('div','steps');var x=[['1','Vi kommer ud','Og scanner hele stedet.'],['2','Vi producerer indholdet','Menu, tekster, billeder og sprog.'],['3','I får en tour, der sælger','Kunderne har set det hele, før de ringer.']];for(var i=0;i<x.length;i++){var r=delay(el('div','step'),1+i*1.2);r.appendChild(el('div','n',x[i][0]));var d=el('div');d.appendChild(el('b','',x[i][1]));d.appendChild(el('span','',x[i][2]));r.appendChild(d);st.appendChild(r)}s.appendChild(st)}],
    // 7. What the tour can do
    [14,function(s){s.className+=' navy';s.appendChild(words(el('div','head'),'Mere end en rundvisning','Bygget til at <em>sælge</em>',null));
      var o=el('div','orb');for(var r=0;r<4;r++)o.appendChild(el('i','ring r'+r));var core=el('div','core');core.appendChild(bg('im','/skaerm/hook-tour.jpg'));o.appendChild(core);
      var F=[['Vis mig rundt','Fortalt med speak','#e8532a'],['Knapper der sælger','Book, bliv elev, køb nu','#2563eb'],['Menu med alle rum','Alt er ét tryk væk','#0f766e'],['Flere sprog','Dansk, engelsk, tysk','#7c3aed'],['Live data','Ledige pladser og priser','#16a34a'],['Kort fra luften','Tryk på et sted','#d97706'],['Se hvad der virker','Besøg og bookinger','#db2777'],['Vi forbedrer den','Hver eneste måned','#0891b2']];
      var P=[[-300,-330],[300,-330],[-330,-90],[330,-90],[-330,150],[330,150],[-300,390],[300,390]];
      for(var i=0;i<F.length;i++){var b=delay(el('div','bub'),1.3+i*.85);b.style.left=P[i][0]+'px';b.style.top=P[i][1]+'px';var ic=el('i','',(i<9?'0':'')+(i+1));ic.style.background=F[i][2];b.appendChild(ic);var d=el('div');d.appendChild(el('b','',F[i][0]));d.appendChild(el('span','',F[i][1]));b.appendChild(d);o.appendChild(b)}
      s.appendChild(o)}],
    // 8. How many already do it
    [7,function(s){var c=el('div','count');var n=el('div','num','0');c.appendChild(n);c.appendChild(el('div','small','viser allerede deres virksomhed frem med Nextview360'));s.appendChild(c);var i=0;var iv=setInterval(function(){i++;n.textContent=Math.round(100*Math.min(1,i/40))+(i>=40?'+':'');if(i>=40)clearInterval(iv)},40)}],
    // 9. The film's last words, and the ask
    [10,function(s){var e=el('div','end');var lg=document.createElement('img');lg.src='/logo.png';e.appendChild(lg);words(e,'','Vi viser jeres virksomhed frem. <em>Online.</em>','Scan koden og se, hvad vi kan gøre for jer.',false);s.appendChild(e);s.appendChild(el('div','arrow'))}]
  ];

  var n=0, cur=null;
  function next(){
    var sc=scenes[n%scenes.length]; n++;
    var s=el('div','sc');
    if(sc[1](s)===false)return next();
    scene.appendChild(s);
    setTimeout(function(){s.className+=' on'},30);
    // The old scene stays whole underneath while the new one fades in on top - two half-faded scenes let the light background through (a blink).
    var old=cur; cur=s;
    if(old)setTimeout(function(){old.parentNode&&old.parentNode.removeChild(old)},1000);
    setTimeout(next,sc[0]*1000);
  }
  // The first picture fetched and unpacked before the story starts (kept, so it stays unpacked for every round).
  var hookPic=new Image(), storyOn=false;
  function start(){if(storyOn)return;storyOn=true;next()}
  hookPic.src='/skaerm/hook-tour.jpg';
  if(hookPic.decode)hookPic.decode().then(start,start);else{hookPic.onload=start;hookPic.onerror=start}
  setTimeout(start,4000);

  // The customers along the bottom: logos (or names), twice, so the line never ends.
  var run=document.getElementById('run');
  function pill(t){var r=el('span','r');if(t.logo){var im=document.createElement('img');im.src=t.logo;im.alt='';if(t.bg)im.style.background=t.bg;r.appendChild(im)}r.appendChild(document.createTextNode(t.title));return r}
  if(D.refs.length){
    var nextRef=0,refsOn=false;
    // Enough names to fill the width and one more coming in from the right.
    var fill=function(){while(run.offsetWidth<1080*1.6){run.appendChild(pill(D.refs[nextRef]));nextRef=(nextRef+1)%D.refs.length}};
    var step=function(){
      var first=run.firstChild;if(!first){return}
      var w=first.offsetWidth+22;
      run.style.transition='transform .9s cubic-bezier(.45,0,.2,1)';run.style.transform='translate3d(-'+w+'px,0,0)';
      // A timer, not transitionend: some TV browsers don't send it.
      setTimeout(function(){
        run.style.transition='none';run.removeChild(first);fill();run.style.transform='translate3d(0,0,0)';
        void run.offsetWidth;setTimeout(step,2300)},950)};
    // Every logo loaded and decoded first, so nothing changes size or costs a frame while it moves.
    var go=function(){if(refsOn)return;refsOn=true;fill();setTimeout(step,2300)};
    var left=D.refs.length,one=function(){if(--left<=0)go()};
    D.refs.forEach(function(t){if(!t.logo){one();return}var im=new Image();im.src=t.logo;var p=im.decode?im.decode():null;if(p)p.then(one,one);else{im.onload=one;im.onerror=one}});
    fill();setTimeout(go,6000)}
  else document.getElementById('refs').style.display='none';

  // Days on end on a screen: a fresh page every 6 hours, and when the network is back after being gone.
  setTimeout(function(){location.reload()},6*3600*1000);
  var wasOff=false;
  window.addEventListener('offline',function(){wasOff=true});
  window.addEventListener('online',function(){if(wasOff)setTimeout(function(){location.reload()},3000)});
})();
</script>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
