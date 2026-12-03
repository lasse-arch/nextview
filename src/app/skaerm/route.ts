import QRCode from "qrcode";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * "Showroom-skærmen": the page for the Samsung OM55B standing in the showroom window (its URL Launcher app opens it) -
 * one address, no login. The screen's browser can't run the 3D tours, so it tells our ad film's story with animation,
 * read from the street through the glass: does your website live up to your place? - a phone walking through a real
 * tour (Jalsa Aalborg, from the tour's own 360° scans) - clips of real tours from the film - the places we've made
 * tours for - every kind of place - we do it all - "Vi viser jeres virksomhed frem. Online." - and a QR code. The
 * customers' logos run along the bottom the whole time.
 *
 * Public and read-only: the published tours' names, logos and Matterport's own picture of them, and the number of
 * live customers, nothing else. Plain HTML with a little JavaScript (no framework) so the screen's own browser (Tizen)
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

type ShowTour = { title: string; images: string[]; logo: string | null };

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
 * The walk through Jalsa Indisk Restaurant Aalborg in the phone: 360° panoramas made from the tour's own scans
 * (public/skaerm/jalsa/<scan>.jpg, cylindrical, 4.49 x as wide as high), each turned from `from` to `to` (share of the
 * width at the left edge) before stepping on to the next - like walking through the tour.
 */
const WALK = {
  title: "Jalsa Indisk Restaurant Aalborg",
  logo: "https://cnmkylzq5aszc2jh.public.blob.vercel-storage.com/tours/jalsa-indisk-aalborg/Jalsa-Logo-el8cyJgCU6GkkvxiqSC6OSZFQdXbri.png",
  steps: [
    { src: "/skaerm/jalsa/0.jpg", name: "Indgangen", from: 0.36, to: 0.53 },
    { src: "/skaerm/jalsa/2.jpg", name: "Restauranten", from: 0.1, to: 0.3 },
    { src: "/skaerm/jalsa/5.jpg", name: "Baren", from: 0.26, to: 0.46 },
    { src: "/skaerm/jalsa/9.jpg", name: "Ved køkkenet", from: 0.46, to: 0.66 },
    { src: "/skaerm/jalsa/13.jpg", name: "Salen", from: 0.3, to: 0.5 },
    { src: "/skaerm/jalsa/15.jpg", name: "Den røde sal", from: 0.34, to: 0.54 },
  ],
};

export async function GET(req: Request) {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  if (tooMany(ip)) return new Response("Prøv igen om lidt.", { status: 429 });

  const q = new URL(req.url).searchParams;
  const wanted = (q.get("tours") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,80}$/.test(s)).slice(0, 30);

  // The tours whose pictures we show (the owner's pick - all published and online), plus any marked "Kan sendes som
  // eksempel"; and every published tour with a logo for the band of references along the bottom (they are all public).
  const rows = await prisma.tour.findMany({
    where: { published: true },
    select: { slug: true, name: true, config: true, showcase: true },
    orderBy: { name: "asc" },
    take: 300,
  });
  const pick = wanted.length ? wanted : FEATURED;
  const shown = (t: (typeof rows)[number]) => pick.includes(t.slug) || (!wanted.length && t.showcase);
  const all: (ShowTour & { show: boolean; order: number })[] = rows.map((t) => {
    const c = (t.config ?? {}) as unknown as TourConfig;
    const text = JSON.stringify(c);
    const modelId = c.modelId && /^[a-zA-Z0-9]{11}$/.test(c.modelId) ? c.modelId : (text.match(/[?&]m=([a-zA-Z0-9]{11})\b/)?.[1] ?? null);
    // A picture from inside the tour itself (Matterport's own view of the place) - never the setup's other pictures,
    // which can be portraits of staff.
    const images = modelId ? [`https://my.matterport.com/api/v2/player/models/${modelId}/thumb?width=1600&dpr=1`] : [];
    const logo = typeof c.logo === "string" && /^(\/tours\/|https:\/\/)/.test(c.logo) ? c.logo : null;
    const order = pick.indexOf(t.slug);
    return { title: c.title || t.name, images, logo, show: shown(t), order: order < 0 ? 99 : order };
  });
  const tours: ShowTour[] = all.filter((t) => t.show && t.images.length).sort((a, b) => a.order - b.order).map(({ title, images, logo }) => ({ title, images, logo }));
  // One card per logo (several tours of one customer share it).
  const seen = new Set<string>();
  const refs: ShowTour[] = all.filter((t) => t.logo && !seen.has(t.logo) && seen.add(t.logo)).map(({ title, logo }) => ({ title, logo, images: [] }));
  const liveCustomers = await prisma.deal.count({ where: { stage: "LIVE", churnedAt: null } }).catch(() => 0);
  const live = liveCustomers >= 20 ? `${Math.floor(liveCustomers / 10) * 10}+` : liveCustomers >= 5 ? `${liveCustomers}` : "";

  const site = `${getAppBaseUrl().replace(/\/+$/, "")}/?utm_source=showroom&utm_medium=skaerm`;
  const qr = await QRCode.toString(site, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });
  const data = JSON.stringify({ tours, refs, live, walk: WALK }).replace(/</g, "\\u003c");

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
  #top img{height:58px;filter:brightness(0)}
  #top span{font-size:26px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#2563eb}
  /* The scenes */
  #scene{position:absolute;left:0;right:0;top:160px;height:1300px;overflow:hidden}
  .sc{position:absolute;left:0;top:0;right:0;bottom:0;opacity:0;transition:opacity .9s}
  .sc.on{opacity:1}
  .bgimg{position:absolute;left:-6%;top:-6%;right:-6%;bottom:-6%;background-size:cover;background-position:center;animation:kb 11s ease-out both}
  .veil{position:absolute;left:0;top:0;right:0;bottom:0;background:linear-gradient(180deg,rgba(245,248,252,0) 0%,rgba(245,248,252,.1) 35%,rgba(245,248,252,.88) 62%,#f5f8fc 80%)}
  .veil.soft{background:linear-gradient(180deg,rgba(245,248,252,.93) 0%,rgba(245,248,252,.8) 55%,rgba(245,248,252,.6) 100%)}
  .txt{position:absolute;left:72px;right:72px;bottom:90px}
  .k{font-size:30px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#2563eb;animation:up .8s .2s both}
  .big{font-size:96px;line-height:1.02;font-weight:800;letter-spacing:-.03em;margin-top:18px;animation:up .9s .4s both}
  .big em{font-style:normal;color:#2563eb}
  .small{font-size:44px;line-height:1.22;font-weight:600;color:#475569;margin-top:26px;animation:up .9s 1.1s both}
  .late{animation-delay:3.2s}
  /* The phone: a real tour picture panning like someone turning around in 360° */
  .phone{position:absolute;left:50%;top:60px;width:430px;height:860px;margin-left:-215px;border-radius:64px;background:#000;border:14px solid #0b1220;box-shadow:0 40px 100px rgba(15,35,80,.28),0 0 0 2px #334155;overflow:hidden;animation:pop 1s .2s both}
  .phone .pan{position:absolute;left:0;top:0;bottom:0;width:300%;background-size:cover;background-position:center;animation:pan 9s ease-in-out 1s both}
  .phone .notch{position:absolute;left:50%;top:14px;width:130px;height:34px;margin-left:-65px;border-radius:20px;background:#000;z-index:2}
  .chip{position:absolute;z-index:2;padding:12px 22px;border-radius:99px;font-size:24px;font-weight:800;box-shadow:0 6px 20px rgba(0,0,0,.35)}
  .chip.menu{right:20px;top:64px;background:#fff;color:#0b1220;animation:pop .6s 2.2s both}
  .chip.guide{left:50%;bottom:40px;margin-left:-120px;width:240px;text-align:center;background:#2563eb;color:#fff;animation:pop .6s 3s both}
  .chip.card{left:20px;right:20px;bottom:120px;padding:20px 22px;border-radius:26px;background:rgba(255,255,255,.95);color:#0b1220;font-size:24px;font-weight:600;animation:pop .6s 4.4s both}
  .chip.card b{display:block;font-size:28px;font-weight:800;margin-bottom:4px}
  .finger{position:absolute;z-index:3;width:84px;height:84px;border-radius:50%;background:rgba(255,255,255,.35);border:4px solid rgba(255,255,255,.85);left:60%;top:46%;animation:swipe 3.4s 1s ease-in-out 2 both}
  .phone-txt{position:absolute;left:72px;right:72px;top:960px;text-align:center}
  .phone-txt .big{font-size:76px}
  .phone-txt .small{font-size:40px}
  /* The places we've made tours for: a wall of pictures popping in */
  .wall{position:absolute;left:40px;right:40px;top:40px;height:880px}
  .tile{position:absolute;border-radius:30px;overflow:hidden;background:#e2e8f0;box-shadow:0 20px 50px rgba(15,35,80,.18);animation:pop .8s both}
  .tile .im{position:absolute;left:-5%;top:-5%;right:-5%;bottom:-5%;background-size:cover;background-position:center;animation:kb 12s ease-out both}
  .tile .cap{position:absolute;left:0;right:0;bottom:0;padding:50px 22px 18px;background:linear-gradient(0deg,rgba(6,11,22,.85),rgba(6,11,22,0));color:#fff;font-size:26px;font-weight:800;line-height:1.15}
  .wall-txt{position:absolute;left:72px;right:72px;top:960px}
  .wall-txt .big{font-size:80px}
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
  /* The walk: a 360° panorama of the tour turning in the phone, then a step forward into the next one */
  .walk .phone .pano{position:absolute;left:0;top:0;height:100%;width:auto;max-width:none;will-change:transform}
  .walk .phone .pano.go{transition:transform 5s cubic-bezier(.45,.05,.55,.95)}
  .walk .phone .pano.step{transition:transform 1s ease-in,opacity 1s ease-in}
  .walk .room{position:absolute;left:20px;top:64px;z-index:2;padding:12px 20px;border-radius:99px;background:rgba(11,18,32,.72);color:#fff;font-size:24px;font-weight:800;transition:opacity .4s}
  .walk .bar{position:absolute;left:26px;right:26px;bottom:100px;height:8px;border-radius:9px;background:rgba(255,255,255,.35);z-index:2;overflow:hidden}
  .walk .bar i{display:block;height:100%;width:0;background:#fff;border-radius:9px;transition:width .6s}
  .walk .who{position:absolute;left:0;right:0;top:0;text-align:center;font-size:30px;font-weight:800;color:#0b1220;animation:up .8s .2s both}
  .walk .who img{height:56px;max-width:300px;object-fit:contain;vertical-align:middle;margin-right:16px;filter:brightness(0);opacity:.85}
  .walk .phone{top:90px;height:880px}
  .walk .phone-txt{top:1010px}
  .walk .phone-txt .big{font-size:64px}
  .cap2{transition:opacity .6s}
  /* Clips of real tours from our film */
  .film{position:absolute;left:40px;right:40px;top:400px;height:563px;border-radius:34px;overflow:hidden;background:#0b1220;box-shadow:0 30px 80px rgba(15,35,80,.3);animation:pop .9s .3s both}
  .film video{width:100%;height:100%;object-fit:cover;display:block}
  .film-txt{position:absolute;left:72px;right:72px;top:1020px}
  .film-txt .big{font-size:76px}
  /* Every kind of place - the film's turning list of words */
  .wheel{position:absolute;left:0;right:0;top:360px;height:700px;overflow:hidden}
  .wheel .col{position:absolute;left:0;right:0;top:0;text-align:center;transition:transform .7s cubic-bezier(.3,.7,.3,1)}
  .wheel .w{height:100px;line-height:100px;font-size:72px;font-weight:800;letter-spacing:-.02em;color:#94a3b8;opacity:.35;transition:opacity .5s,color .5s,transform .5s}
  .wheel .w.on{color:#0b1220;opacity:1;transform:scale(1.25)}
  .wheel:before,.wheel:after{content:"";position:absolute;left:0;right:0;height:220px;z-index:2;pointer-events:none}
  .wheel:before{top:0;background:linear-gradient(#f7f9fc,rgba(247,249,252,0))}
  .wheel:after{bottom:0;background:linear-gradient(rgba(247,249,252,0),#f7f9fc)}
  .end{position:absolute;left:72px;right:72px;top:330px;text-align:center}
  .end img{height:120px;filter:brightness(0);margin-bottom:60px;animation:pop .9s .2s both}
  .end .big{font-size:104px}
  /* Bottom: the customers running past, and the QR code - always there */
  #refs{position:absolute;left:0;right:0;top:1480px;height:190px;border-top:2px solid rgba(11,18,32,.07)}
  #refs .lbl{position:absolute;left:72px;top:26px;font-size:26px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#2563eb}
  #refs .rail{position:absolute;left:0;right:0;top:76px;height:96px;overflow:hidden}
  #refs .run{position:absolute;left:0;top:0;height:96px;white-space:nowrap;animation:run linear infinite}
  #refs .r{display:inline-block;vertical-align:top;height:96px;margin-right:22px;padding:0 34px;border-radius:24px;background:#fff;border:2px solid #e2e8f0;box-shadow:0 6px 18px rgba(15,35,80,.06);color:#0b1220;font-size:30px;font-weight:800;line-height:92px}
  /* Every logo as the same dark silhouette - they come in every colour (white ones too), and must all read on white. */
  #refs .r img{height:60px;max-width:240px;margin-top:16px;object-fit:contain;display:block;filter:brightness(0);opacity:.8}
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
  @keyframes run{from{transform:translateX(0)}to{transform:translateX(-50%)}}
</style></head>
<body>
<div id="c">
  <div id="top"><img src="/logo.png" alt="Nextview360"><span>Virtuelle 360°-tours</span></div>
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
  var scenes=[
    // 1. The question (the film's opening)
    [9,function(s){var b=bg('bgimg',W.steps[0].src);b.style.backgroundPosition='57% center';s.appendChild(b);s.appendChild(el('div','veil'));s.appendChild(words(el('div','txt'),'Før de står i døren','Lever jeres hjemmeside op til <em>jeres sted</em>?','For mange virksomheder viser den ikke, hvad kunderne møder ude hos jer.',false))}],
    // 2. The penny drops: a phone walking through a real tour, room by room
    [W.steps.length*6+2,function(s){s.className+=' walk';
      var who=el('div','who');if(W.logo){var lg=document.createElement('img');lg.src=W.logo;who.appendChild(lg)}who.appendChild(document.createTextNode(W.title));s.appendChild(who);
      var p=el('div','phone');p.appendChild(el('div','notch'));var room=el('div','room',W.steps[0].name);p.appendChild(room);var bar=el('div','bar');var bi=el('i');bar.appendChild(bi);p.appendChild(bar);p.appendChild(el('div','chip menu','Menu'));p.appendChild(el('div','chip guide','Vis mig rundt'));s.appendChild(p);
      var tx=el('div','phone-txt');var cap=el('div','cap2');words(cap,'','Vi gør jeres sted til en <em>virtuel rundvisning</em>',null);tx.appendChild(cap);s.appendChild(tx);
      var lines=['Kunderne kan <em>gå rundt</em> hos jer','... finde det, der er <em>vigtigt</em> for dem','... og <em>opleve stedet</em> - når som helst'];
      var k=0,cur=null,H=852;
      function show(){if(k>=W.steps.length)return;var st=W.steps[k];var im=document.createElement('img');im.className='pano';im.src=st.src;var w=H*4.49;im.style.transform='translateX('+(-st.from*w)+'px) scale(1.12)';im.style.opacity='0';im.style.transformOrigin='center';p.insertBefore(im,room);
        // The step forward: the old room grows and fades, the new one settles in.
        if(cur){var o=cur;o.className='pano step';var m=o.style.transform.replace(/ scale\([^)]*\)/,'');o.style.transform=m+' scale(1.6)';o.style.opacity='0';setTimeout(function(){o.parentNode&&o.parentNode.removeChild(o)},1100)}
        cur=im;room.style.opacity='0';
        setTimeout(function(){im.className='pano step';im.style.opacity='1';im.style.transform='translateX('+(-st.from*w)+'px) scale(1)';room.textContent=st.name;room.style.opacity='1';bi.style.width=((k+1)/W.steps.length*100)+'%'},60);
        setTimeout(function(){im.className='pano go';im.style.transform='translateX('+(-st.to*w)+'px) scale(1)'},1100);
        if(k===1||k===3||k===5){var line=lines[(k-1)/2];cap.style.opacity='0';setTimeout(function(){cap.innerHTML='';words(cap,'',line,null);cap.style.opacity='1'},600)}
        k++;setTimeout(show,6000)}
      setTimeout(show,700)}],
    // 3. Real tours from our film
    [16,function(s){var f=el('div','film');var v=document.createElement('video');v.src='/skaerm/film.mp4';v.muted=true;v.autoplay=true;v.loop=true;v.setAttribute('muted','');v.setAttribute('playsinline','');v.onerror=function(){f.style.display='none'};f.appendChild(v);s.appendChild(f);try{var pr=v.play();if(pr&&pr.catch)pr.catch(function(){})}catch(e){}s.appendChild(words(el('div','head'),'Rigtige tours','Sådan ser det ud hos vores kunder',null));s.appendChild(words(el('div','film-txt'),'','Skoler, fitness, restauranter og meget mere',null))}],
    // 4. Places that already do it
    [10,function(s){if(T.length<2)return false;var w=el('div','wall');var n=Math.min(6,T.length);var pos=n>=6?[[0,0,48,32],[52,0,48,32],[0,34,48,32],[52,34,48,32],[0,68,48,32],[52,68,48,32]]:n>=4?[[0,0,48,48],[52,0,48,48],[0,52,48,48],[52,52,48,48]]:[[0,0,100,48],[0,52,48,48],[52,52,48,48]];for(var i=0;i<pos.length&&i<n;i++){var t=tour();var tl=delay(el('div','tile'),.2+i*.3);var p=pos[i];tl.style.left=p[0]+'%';tl.style.top=p[1]+'%';tl.style.width=p[2]+'%';tl.style.height=p[3]+'%';tl.appendChild(bg('im',t.images[0]));tl.appendChild(el('div','cap',t.title));w.appendChild(tl)}s.appendChild(w);s.appendChild(words(el('div','wall-txt'),'Lavet af os','Online nu - hos rigtige kunder',null))}],
    // 5. Every kind of place (the film's turning list)
    [10,function(s){s.appendChild(words(el('div','head'),'Til alle slags steder','Hvad er jeres?',null));var wh=el('div','wheel');var col=el('div','col');var x=['Efterskole','Restaurant','Fitnesscenter','Hotel','Showroom','Camping','Butik','Oplevelsespark','Konferencecenter','Depotrum','Friskole','Museum','Feriecenter','Selskabslokale'];for(var i=0;i<x.length;i++)col.appendChild(el('div','w',x[i]));wh.appendChild(col);s.appendChild(wh);var i2=0;function turn(){if(i2>=x.length)return;var ws=col.children;for(var j=0;j<ws.length;j++)ws[j].className=j===i2?'w on':'w';col.style.transform='translateY('+(300-i2*100)+'px)';i2++;setTimeout(turn,650)}turn()}],
    // 6. How it works
    [10,function(s){s.appendChild(words(el('div','head'),'Sådan gør vi','Vi står for hele processen',null));var st=el('div','steps');var x=[['1','Vi kommer ud','Og scanner hele stedet.'],['2','Vi producerer indholdet','Menu, tekster, billeder og sprog.'],['3','I får en tour, der sælger','Kunderne har set det hele, før de ringer.']];for(var i=0;i<x.length;i++){var r=delay(el('div','step'),1+i*1.2);r.appendChild(el('div','n',x[i][0]));var d=el('div');d.appendChild(el('b','',x[i][1]));d.appendChild(el('span','',x[i][2]));r.appendChild(d);st.appendChild(r)}s.appendChild(st)}],
    // 7. What the tour can do
    [10,function(s){s.appendChild(words(el('div','head'),'Det kan touren','Mere end bare 360°',null));var f=el('div','feats');var x=['Vis mig rundt - touren viser selv vej','Menu med alle rum','Tekst og fotos, hvor man står','Book og kontakt direkte','Dansk, engelsk, tysk og flere','Besøgstal hver måned'];for(var i=0;i<x.length;i++){var r=delay(el('div','feat'),.8+i*.6);r.appendChild(el('i'));r.appendChild(document.createTextNode(x[i]));f.appendChild(r)}s.appendChild(f)}],
    // 8. How many already do it
    [7,function(s){if(!D.live)return false;var c=el('div','count');var n=el('div','num','0');c.appendChild(n);c.appendChild(el('div','small','steder viser sig allerede frem med en tour fra os'));s.appendChild(c);var end=parseInt(D.live,10),plus=D.live.indexOf('+')>0?'+':'',i=0;var iv=setInterval(function(){i++;n.textContent=Math.round(end*Math.min(1,i/40))+(i>=40?plus:'');if(i>=40)clearInterval(iv)},40)}],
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
    var old=cur; cur=s;
    if(old){old.className=old.className.replace(' on','');setTimeout(function(){old.parentNode&&old.parentNode.removeChild(old)},1000)}
    setTimeout(next,sc[0]*1000);
  }
  next();

  // The customers along the bottom: logos (or names), twice, so the line never ends.
  var run=document.getElementById('run');
  function refs(){var f=document.createDocumentFragment();for(var i=0;i<D.refs.length;i++){var r=el('span','r');var t=D.refs[i];if(t.logo){var im=document.createElement('img');im.src=t.logo;im.alt=t.title;r.appendChild(im)}else{r.textContent=t.title}f.appendChild(r)}return f}
  if(D.refs.length){run.appendChild(refs());run.appendChild(refs());run.style.animationDuration=Math.max(20,D.refs.length*4)+'s'}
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
