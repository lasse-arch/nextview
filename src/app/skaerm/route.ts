import QRCode from "qrcode";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * "Showroom-skærmen": the page for the Samsung OM55B standing in the showroom window (its URL Launcher app opens it) -
 * one address, no login. The screen's browser can't run the 3D tours, so it plays an animated story instead, read
 * from the street through the glass: the question every customer has ("what does it look like?"), a phone walking
 * around in a real tour, the places we've made tours for, how it works, and a QR code to the website. The customers'
 * logos run along the bottom the whole time.
 *
 * Public and read-only: only tours that are published AND marked "Kan sendes som eksempel" (the customer has agreed to
 * them being shown to others) - their name, logo and pictures - and the number of live customers, nothing else. Plain
 * HTML with a little JavaScript (no framework) so the screen's own browser (Tizen) runs it for days: it reloads itself
 * every 6 hours and when the network comes back. Each address may open it a limited number of times a minute.
 *
 * Drawn on a fixed 1080x1920 canvas scaled to the screen (standing); lying down, the same canvas sits in the middle.
 * ?tours=slug,slug picks the tours (still only showcase ones).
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

export async function GET(req: Request) {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  if (tooMany(ip)) return new Response("Prøv igen om lidt.", { status: 429 });

  const q = new URL(req.url).searchParams;
  const wanted = (q.get("tours") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,80}$/.test(s)).slice(0, 30);

  const rows = await prisma.tour.findMany({
    where: { published: true, showcase: true, ...(wanted.length ? { slug: { in: wanted } } : {}) },
    select: { name: true, config: true },
    orderBy: { name: "asc" },
    take: 30,
  });
  const tours: ShowTour[] = rows.map((t) => {
    const c = (t.config ?? {}) as unknown as TourConfig;
    const text = JSON.stringify(c);
    const modelId = c.modelId && /^[a-zA-Z0-9]{11}$/.test(c.modelId) ? c.modelId : (text.match(/[?&]m=([a-zA-Z0-9]{11})\b/)?.[1] ?? null);
    // Its own pictures (not logos or icons) - and Matterport's own wide picture of the model, which the phone pans across.
    const own = [...text.matchAll(/"((?:\/tours\/|https:\/\/)[^"\s]+\.(?:jpe?g|webp|png))"/g)].map((m) => m[1]).filter((u) => !/logo|favicon|icon/i.test(u));
    const thumb = modelId ? [`https://my.matterport.com/api/v2/player/models/${modelId}/thumb?width=1600&dpr=1`] : [];
    const logo = typeof c.logo === "string" && /^(\/tours\/|https:\/\/)/.test(c.logo) ? c.logo : null;
    return { title: c.title || t.name, images: [...new Set([...thumb, ...own.slice(0, 4)])], logo };
  });
  const liveCustomers = await prisma.deal.count({ where: { stage: "LIVE", churnedAt: null } }).catch(() => 0);
  const live = liveCustomers >= 20 ? `${Math.floor(liveCustomers / 10) * 10}+` : liveCustomers >= 5 ? `${liveCustomers}` : "";

  const site = `${getAppBaseUrl().replace(/\/+$/, "")}/?utm_source=showroom&utm_medium=skaerm`;
  const qr = await QRCode.toString(site, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });
  const data = JSON.stringify({ tours: tours.filter((t) => t.images.length), refs: tours, live }).replace(/</g, "\\u003c");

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
  .spot .badge{position:absolute;left:72px;top:60px;display:flex;align-items:center;padding:16px 26px;border-radius:99px;background:#fff;color:#0b1220;box-shadow:0 10px 30px rgba(15,35,80,.18);font-size:30px;font-weight:700;animation:pop .7s .6s both}
  .spot .badge i{width:18px;height:18px;border-radius:50%;background:#34c759;margin-right:16px;animation:blink 2s infinite}
  .spot .lg{height:130px;max-width:460px;object-fit:contain;object-position:left center;display:block;margin-bottom:34px;filter:brightness(0);opacity:.85;animation:pop .8s .3s both}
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
  var scenes=[
    // 1. The question every customer asks
    [9,function(s){s.appendChild(bg('bgimg',pic()));s.appendChild(el('div','veil'));s.appendChild(words(el('div','txt'),'Inden de kommer','Hvordan ser der <em>ud</em> hos jer?','Det spørger jeres kunder sig selv om - på mobilen, før de vælger.',false))}],
    // 2. The penny drops: a phone walking around in a real tour
    [11,function(s){if(!T.length)return false;var t=tour();var p=el('div','phone');p.appendChild(el('div','notch'));p.appendChild(bg('pan',t.images[0]));p.appendChild(el('div','chip menu','Menu'));var c=el('div','chip card');c.appendChild(el('b','',t.title));c.appendChild(document.createTextNode('Tryk og gå videre til næste rum'));p.appendChild(c);p.appendChild(el('div','chip guide','Vis mig rundt'));p.appendChild(el('div','finger'));s.appendChild(p);s.appendChild(words(el('div','phone-txt'),'','Nu kan de <em>gå rundt</em> hos jer','- i 360°, når som helst, hvor som helst.',true))}],
    // 3. Places that already do it
    [10,function(s){if(T.length<2)return false;var w=el('div','wall');var n=Math.min(6,T.length);var pos=n>=6?[[0,0,48,32],[52,0,48,32],[0,34,48,32],[52,34,48,32],[0,68,48,32],[52,68,48,32]]:n>=4?[[0,0,48,48],[52,0,48,48],[0,52,48,48],[52,52,48,48]]:[[0,0,100,48],[0,52,48,48],[52,52,48,48]];for(var i=0;i<pos.length&&i<n;i++){var t=tour();var tl=delay(el('div','tile'),.2+i*.3);var p=pos[i];tl.style.left=p[0]+'%';tl.style.top=p[1]+'%';tl.style.width=p[2]+'%';tl.style.height=p[3]+'%';tl.appendChild(bg('im',t.images[i%t.images.length]));tl.appendChild(el('div','cap',t.title));w.appendChild(tl)}s.appendChild(w);s.appendChild(words(el('div','wall-txt'),'Lavet af os','Skoler, hoteller, fitness, butikker og erhverv',null))}],
    // 4. How it works
    [10,function(s){s.appendChild(words(el('div','head'),'Sådan gør vi','Vi klarer det hele',null));var st=el('div','steps');var x=[['1','Vi kommer og scanner','Hele stedet på få timer.'],['2','Vi bygger touren','Menu, tekster, billeder og sprog.'],['3','I får flere henvendelser','Kunderne har set det hele, før de ringer.']];for(var i=0;i<x.length;i++){var r=delay(el('div','step'),1+i*1.2);r.appendChild(el('div','n',x[i][0]));var d=el('div');d.appendChild(el('b','',x[i][1]));d.appendChild(el('span','',x[i][2]));r.appendChild(d);st.appendChild(r)}s.appendChild(st)}],
    // 5. One customer up close
    [9,function(s){if(!T.length)return false;var t=tour();s.className+=' spot';s.appendChild(bg('bgimg',t.images[t.images.length>1?1:0]));s.appendChild(el('div','veil'));var b=el('div','badge');b.appendChild(el('i'));b.appendChild(document.createTextNode('Online nu'));s.appendChild(b);var tx=el('div','txt');if(t.logo){var l=document.createElement('img');l.className='lg';l.src=t.logo;tx.appendChild(l)}s.appendChild(words(tx,'Kunde hos os',t.title.replace(/[&<>]/g,''),'Gæsterne går rundt hos dem hver dag.',false))}],
    // 6. What the tour can do
    [10,function(s){s.appendChild(words(el('div','head'),'Det kan touren','Mere end bare 360°',null));var f=el('div','feats');var x=['Vis mig rundt - touren viser selv vej','Menu med alle rum','Tekst og fotos, hvor man står','Book og kontakt direkte','Dansk, engelsk, tysk og flere','Besøgstal hver måned'];for(var i=0;i<x.length;i++){var r=delay(el('div','feat'),.8+i*.6);r.appendChild(el('i'));r.appendChild(document.createTextNode(x[i]));f.appendChild(r)}s.appendChild(f)}],
    // 7. How many already do it
    [8,function(s){if(!D.live)return false;var c=el('div','count');var n=el('div','num','0');c.appendChild(n);c.appendChild(el('div','small','steder viser sig allerede frem med en tour fra os'));s.appendChild(c);var end=parseInt(D.live,10),plus=D.live.indexOf('+')>0?'+':'',i=0;var iv=setInterval(function(){i++;n.textContent=Math.round(end*Math.min(1,i/40))+(i>=40?plus:'');if(i>=40)clearInterval(iv)},40)}],
    // 8. The ask
    [8,function(s){if(pic())s.appendChild(bg('bgimg',pic()));s.appendChild(el('div','veil soft'));var a=words(el('div','ask'),'Jeres tur','Skal jeres sted <em>også</em> kunne ses?','Scan koden herunder.',false);s.appendChild(a);s.appendChild(el('div','arrow'))}]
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
