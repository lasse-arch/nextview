import QRCode from "qrcode";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";
import { guideStops } from "@/app/arpo/tour-lab/tours/places";

/*
 * "Showroom-skærmen": the page for the Samsung OM55B in the showroom window (its URL Launcher) - one address, no login.
 * It plays our customers' tours on their own (Matterport's guided tour, looping) between big selling slides, with a QR
 * code to the website - read from the street, through the glass, without anyone touching it.
 *
 * Public and read-only: only tours that are published AND marked "Kan sendes som eksempel" (the customer has agreed to
 * them being shown to others), the number of live customers, nothing else. Plain HTML with a little JavaScript (no
 * framework) so the screen's own browser (Tizen) runs it for days: it reloads itself every 6 hours and when the
 * network comes back. Each address may open it a limited number of times a minute.
 *
 * Each tour runs in our own engine with "Vis mig rundt" playing by itself (?rundvisning) - so it shows walking around,
 * the menu, the place cards and the guide - and never counts in the customer's numbers (?skaerm). Beside it, a box
 * names the tour's features one at a time. ?visning=matterport shows Matterport's own player instead (lighter).
 *
 * ?tours=slug,slug picks the tours (still only showcase ones), ?tid=90 the seconds per tour.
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

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function GET(req: Request) {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  if (tooMany(ip)) return new Response("Prøv igen om lidt.", { status: 429 });

  const q = new URL(req.url).searchParams;
  const wanted = (q.get("tours") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,80}$/.test(s)).slice(0, 20);
  const seconds = Math.min(300, Math.max(30, Number(q.get("tid")) || 75));

  const rows = await prisma.tour.findMany({
    where: { published: true, showcase: true, ...(wanted.length ? { slug: { in: wanted } } : {}) },
    select: { slug: true, name: true, config: true },
    orderBy: { name: "asc" },
    take: 20,
  });
  const tours = rows
    .map((t) => {
      const c = t.config as unknown as TourConfig;
      // The model: the setup's own, else the first Matterport link in it (?m=…) - never a bare word that happens to be 11 letters.
      const modelId = c?.modelId && /^[a-zA-Z0-9]{11}$/.test(c.modelId) ? c.modelId : (JSON.stringify(c ?? {}).match(/[?&]m=([a-zA-Z0-9]{11})\b/)?.[1] ?? null);
      if (!modelId) return null;
      // Only tours that can show themselves: "Vis mig rundt" with stops (the screen has no touch - a menu would just wait).
      if (!c || !(guideStops(c, null).length || (c.guides ?? []).some((g) => guideStops(c, g.id).length))) return null;
      // Its own pictures (not logos or icons) for the slides - else Matterport's own picture of the model.
      const text = JSON.stringify(c ?? {});
      const own = [...text.matchAll(/"((?:\/tours\/|https:\/\/)[^"\s]+\.(?:jpe?g|webp|png))"/g)].map((m) => m[1]).filter((u) => !/logo|favicon|icon/i.test(u));
      const thumb = `https://my.matterport.com/api/v2/player/models/${modelId}/thumb?width=1600&dpr=1`;
      const logo = typeof c?.logo === "string" && /^(\/tours\/|https:\/\/)/.test(c.logo) ? c.logo : null;
      return { title: c?.title || t.name, modelId, slug: t.slug, images: [...new Set([...own.slice(0, 4), thumb])], logo };
    })
    .filter((t): t is { title: string; modelId: string; slug: string; images: string[]; logo: string | null } => Boolean(t));
  const engine = q.get("visning") !== "matterport";
  const liveCustomers = await prisma.deal.count({ where: { stage: "LIVE", churnedAt: null } }).catch(() => 0);

  const site = `${getAppBaseUrl().replace(/\/+$/, "")}/?utm_source=showroom&utm_medium=skaerm`;
  const qr = await QRCode.toString(site, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });
  const roundDown = (n: number) => (n >= 20 ? `${Math.floor(n / 10) * 10}+` : n >= 5 ? `${n}` : "");
  const slides = [
    ["Lad kunderne gå rundt hos jer", "før de kommer."],
    ["Virtuelle 360°-tours", "til skoler, hoteller, butikker og erhverv."],
    ["Det, du ser på skærmen,", "er en rigtig tour - lavet af os."],
    ...(roundDown(liveCustomers) ? [[`${roundDown(liveCustomers)} steder`, "viser sig allerede frem med Nextview360."]] : []),
    ["Vi filmer, bygger og hjælper", "- I får en tour, der sælger."],
  ];
  // What a tour from us can do - named one at a time beside the tour.
  const features = [
    ["Gå rundt i 360°", "Hele stedet, rum for rum - som at være der."],
    ["Vis mig rundt", "Touren viser selv vej og fortæller undervejs."],
    ["Menu med alle steder", "Ét tryk, og man står i det rum, man vil se."],
    ["Stedkort med tekst og fotos", "Det vigtigste om hvert sted, lige hvor man står."],
    ["Book og kontakt i touren", "Gæsten tager kontakt, mens lysten er der."],
    ["På flere sprog", "Dansk, engelsk, tysk og flere."],
    ["Besøgstal hver måned", "I kan se, hvad gæsterne kigger på."],
  ];
  const data = JSON.stringify({ tours, slides, seconds, features, engine }).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nextview360 - showroom</title>
<meta name="robots" content="noindex">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;overflow:hidden;background:#0b1220;color:#fff;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;cursor:none;-webkit-user-select:none;user-select:none}
  /* The tour in its own frame - our words beside it, never on top of the tour's own menu and cards. */
  #stage{position:absolute;left:0;top:0;bottom:0;right:34vw;background:#000;overflow:hidden}
  #stage iframe{position:absolute;inset:0;width:100%;height:100%;border:0;opacity:0;transition:opacity 1.2s}
  #stage iframe.on{opacity:1}
  #stage .pics{position:absolute;inset:0;overflow:hidden;background:#0b1220}
  #stage .pics div{position:absolute;inset:-4%;background-size:cover;background-position:center;opacity:0;transition:opacity 1.2s}
  #stage .pics div.on{opacity:1;animation:kb 8s ease-out both}
  .live{position:absolute;left:1.6vw;top:2.4vh;display:flex;align-items:center;gap:.8vw;font-size:2.1vh;font-weight:600;background:rgba(11,18,32,.72);padding:1vh 1.4vw;border-radius:99px;pointer-events:none;z-index:3}
  .live i{width:1.3vh;height:1.3vh;border-radius:50%;background:#34c759;animation:p 2s infinite}
  @keyframes p{0%{opacity:1}50%{opacity:.35}100%{opacity:1}}
  #panel{position:absolute;top:0;right:0;bottom:0;width:34vw;padding:4.5vh 2.6vw;display:flex;flex-direction:column;gap:3vh;background:radial-gradient(120% 70% at 100% 0%,#1e3a8a 0%,#0b1220 62%)}
  .logo{height:5vh;width:auto;align-self:flex-start;filter:brightness(0) invert(1)}
  .kicker{font-size:2vh;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#7cc4ff;margin-bottom:1vh}
  .h1{font-size:5.6vh;line-height:1.05;font-weight:800;letter-spacing:-.02em}
  .h2{font-size:3.2vh;line-height:1.2;font-weight:600;color:#cbd5e1;margin-top:1vh}
  .fade{transition:opacity .8s}
  .feat{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:2vh;padding:2.2vh 1.6vw;transition:opacity .8s}
  .feat .k{font-size:1.8vh;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#7cc4ff}
  .feat .t{font-size:3.4vh;font-weight:800;margin-top:.8vh;line-height:1.1}
  .feat .d{font-size:2.3vh;color:#cbd5e1;margin-top:.6vh;line-height:1.3}
  .feat .dots{display:flex;gap:.5vw;margin-top:1.4vh}.feat .dots i{width:1vh;height:1vh;border-radius:50%;background:rgba(255,255,255,.25)}.feat .dots i.on{background:#7cc4ff}
  .grow{flex:1}
  .qr{background:#fff;color:#0b1220;border-radius:2.2vh;padding:2vh;display:flex;align-items:center;gap:1.4vw}
  .qr svg{width:16vh;height:16vh;display:block;flex:none}
  .qr b{display:block;font-size:2.8vh;line-height:1.15;font-weight:800}
  .qr span{display:block;font-size:2.1vh;color:#475569;margin-top:.8vh}
  .qr .short{display:none}
  /* Slides between the tours: animated - pictures from the tours slowly zooming, words sliding in. */
  #slide{position:absolute;inset:0;overflow:hidden;background:#0b1220;opacity:0;transition:opacity 1s;pointer-events:none;z-index:5}
  #slide.on{opacity:1}
  #slide .bg{position:absolute;inset:-4%;background-size:cover;background-position:center;opacity:.55;animation:kb 14s ease-out both}
  #slide .veil{position:absolute;inset:0;background:linear-gradient(90deg,rgba(11,18,32,.95) 0%,rgba(11,18,32,.75) 45%,rgba(11,18,32,.2) 100%)}
  #slide .txt{position:absolute;left:7vw;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;max-width:62vw}
  #slide .big{font-size:10vh;line-height:1.02;font-weight:800;letter-spacing:-.03em;animation:up 1s .2s both}
  #slide .small{font-size:5vh;line-height:1.15;font-weight:600;color:#c7d7f0;margin-top:2.4vh;animation:up 1s .7s both}
  #slide .site{position:absolute;left:7vw;bottom:6vh;font-size:3.2vh;font-weight:700;color:#7cc4ff;animation:up 1s 1.2s both}
  #slide .logo2{position:absolute;right:5vw;bottom:5vh;height:6vh;filter:brightness(0) invert(1);opacity:.9;animation:up 1s 1.4s both}
  #slide .mont{position:absolute;inset:0;padding:7vh 5vw;display:flex;flex-direction:column}
  #slide .mont h2{font-size:6.4vh;font-weight:800;letter-spacing:-.02em;animation:up .9s .1s both}
  #slide .mont p{font-size:3vh;color:#c7d7f0;margin-top:1vh;animation:up .9s .3s both}
  #slide .cards{flex:1;display:flex;gap:2vw;margin-top:4vh}
  #slide .card{flex:1;position:relative;border-radius:2.4vh;overflow:hidden;background:#111a2e;animation:pop .9s both}
  #slide .card .im{position:absolute;inset:0;background-size:cover;background-position:center;animation:kb 14s ease-out both}
  #slide .card .cap{position:absolute;left:0;right:0;bottom:0;padding:5vh 1.4vw 2vh;background:linear-gradient(0deg,rgba(11,18,32,.92),rgba(11,18,32,0))}
  #slide .card .cap img{height:4.4vh;max-width:70%;object-fit:contain;display:block;margin-bottom:1vh}
  #slide .card .cap b{font-size:2.6vh;line-height:1.2;font-weight:700}
  @keyframes kb{from{transform:scale(1.02) translate(0,0)}to{transform:scale(1.14) translate(-2%,-1.5%)}}
  @keyframes up{from{opacity:0;transform:translateY(4vh)}to{opacity:1;transform:none}}
  @keyframes pop{from{opacity:0;transform:translateY(6vh) scale(.96)}to{opacity:1;transform:none}}
  @media (orientation:portrait){
    /* Standing (the showroom window): the tour on top, our words and the QR always at the bottom - slides cover only the tour. */
    #stage{right:0;bottom:40vh}
    .live{top:6.2vh;left:2vw;font-size:1.7vh}
    #panel{top:60vh;width:100%;padding:2.4vh 5vw 2.6vh;gap:1.6vh;display:grid;grid-template-columns:1fr auto;grid-template-rows:auto auto minmax(0,1fr);align-items:start}
    .logo{grid-column:1/3;height:3vh}
    #msg{grid-column:1/3}
    .kicker{font-size:1.5vh;margin-bottom:.5vh}
    .h1{font-size:3.3vh}.h2{font-size:2.1vh;margin-top:.5vh}
    .feat{grid-column:1;grid-row:3;align-self:stretch;overflow:hidden;padding:1.6vh 3vw;display:flex;flex-direction:column;justify-content:center}
    .feat .k{font-size:1.4vh}.feat .t{font-size:2.6vh}.feat .d{font-size:1.8vh}
    .grow{display:none}
    .qr{grid-column:2;grid-row:3;align-self:start;flex-direction:column;justify-content:flex-start;text-align:center;gap:.8vh;padding:1.4vh 1.6vw;max-width:26vw}
    .qr svg{width:11vh;height:11vh}.qr b{font-size:1.8vh}.qr .long{display:none}.qr .short{display:block}.qr span{display:none}
    #slide{bottom:40vh}
    #slide .txt{left:6vw;right:6vw;max-width:none}
    #slide .big{font-size:6.4vh}#slide .small{font-size:3.4vh}
    #slide .site{display:none}
    #slide .logo2{height:4vh;right:6vw;bottom:3vh}
    #slide .mont{padding:4vh 5vw}
    #slide .mont h2{font-size:4.6vh}#slide .mont p{font-size:2.2vh}
    #slide .cards{flex-wrap:wrap;gap:1.6vh 3vw;margin-top:2.6vh}
    #slide .card{flex:1 1 44%}
    #slide .card .cap b{font-size:2.1vh}#slide .card .cap img{height:3.4vh}
  }
</style></head>
<body>
<div id="stage"><div class="live" id="live" style="display:none"><i></i><span id="liveText">Rigtig kundetour</span></div></div>
<div id="panel">
  <img class="logo" src="/logo.png" alt="Nextview360">
  <div class="fade" id="msg"><div class="kicker" id="kicker">Virtuelle 360°-tours</div><div class="h1" id="h1"></div><div class="h2" id="h2"></div></div>
  <div class="feat" id="feat"><div class="k">Det kan touren</div><div class="t" id="fT"></div><div class="d" id="fD"></div><div class="dots" id="fDots"></div></div>
  <div class="grow"></div>
  <div class="qr">${qr}<div><b class="long">Scan og få en tour til jeres sted</b><b class="short">Scan og få en tour</b><span>nextview360.dk</span></div></div>
</div>
<div id="slide"></div>
<script>
(function(){
  var D=${data};
  var stage=document.getElementById('stage'), slide=document.getElementById('slide');
  var msg=document.getElementById('msg'), h1=document.getElementById('h1'), h2=document.getElementById('h2'), kicker=document.getElementById('kicker');
  var live=document.getElementById('live'), liveText=document.getElementById('liveText');
  var t=0, s=0, m=0;
  function setMsg(a,b){msg.style.opacity=0;setTimeout(function(){h1.textContent=a;h2.textContent=b||'';msg.style.opacity=1},800)}
  function src(tour){return D.engine?'/t/'+encodeURIComponent(tour.slug)+'?skaerm=1&rundvisning&afspil=1&sprog=da':'https://my.matterport.com/show/?m='+tour.modelId+'&play=1&qs=1&ts=2&lp=1&title=0&brand=0&help=0&hr=0&gt=0&search=0&mt=0&f=0&vr=0&dh=1&nozoom=1'}
  var fT=document.getElementById('fT'), fD=document.getElementById('fD'), fDots=document.getElementById('fDots'), feat=document.getElementById('feat'), fi=0;
  for(var i=0;i<D.features.length;i++){fDots.appendChild(document.createElement('i'))}
  function nextFeature(){var n=fi%D.features.length, x=D.features[n];feat.style.opacity=0;setTimeout(function(){fT.textContent=x[0];fD.textContent=x[1];var d=fDots.children;for(var j=0;j<d.length;j++){d[j].className=j===n?'on':''}feat.style.opacity=1},800);fi++}
  nextFeature(); setInterval(nextFeature,7000);
  // A screen whose browser can't run the 3D tour (no WebGL, or it never gets ready): the tour's own pictures instead,
  // turning slowly - never a "Gør touren klar" that just stays.
  var no3d=(function(){try{var c=document.createElement('canvas');return !(c.getContext('webgl')||c.getContext('experimental-webgl'))}catch(e){return true}})();
  function pictures(tour){
    var w=el('div','pics');var list=tour.images.length?tour.images:[];var k=0;
    function next(){if(!w.parentNode)return;var d=bg(list[k%list.length]);d.className='on';w.appendChild(d);k++;while(w.children.length>2)w.removeChild(w.firstChild);setTimeout(next,7000)}
    if(list.length)setTimeout(next,0);
    return w;
  }
  function stuck(f){try{var d=f.contentDocument;return !d||!d.body||!!d.querySelector('.hv-vent,.hv-holder')||!d.querySelector('iframe')}catch(e){return true}}
  function showTour(){
    if(!D.tours.length){showSlide(true);return}
    var tour=D.tours[t%D.tours.length]; t++;
    var old=stage.querySelector('iframe,.pics');
    if(no3d){var p=pictures(tour);stage.appendChild(p);if(old&&old.parentNode)setTimeout(function(){old.parentNode&&old.parentNode.removeChild(old)},1200);}
    else{
    var f=document.createElement('iframe');
    f.setAttribute('allow','xr-spatial-tracking; fullscreen; autoplay');
    f.src=src(tour);
    stage.appendChild(f);
    setTimeout(function(){f.className='on'},2500);
    setTimeout(function(){if(old&&old.parentNode)old.parentNode.removeChild(old)},4000);
    // Still not ready after 30 seconds (the engine's own page only - Matterport's can't be looked into): pictures, and
    // from then on always pictures on this screen.
    if(D.engine)setTimeout(function(){if(f.parentNode&&stuck(f))setTimeout(function(){if(f.parentNode&&stuck(f)){no3d=true;var p=pictures(tour);stage.appendChild(p);setTimeout(function(){f.parentNode&&f.parentNode.removeChild(f)},1200)}},5000)},30000);
    }
    slide.className='';
    live.style.display='flex'; liveText.textContent='Rigtig kundetour: '+tour.title;
    var sl=D.slides[m%D.slides.length]; m++;
    setMsg(sl[0],sl[1]);
    var half=setTimeout(function(){var x=D.slides[m%D.slides.length];m++;setMsg(x[0],x[1])},D.seconds*500);
    setTimeout(function(){clearTimeout(half);showSlide(false)},D.seconds*1000);
  }
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e}
  function bg(url){var e=el('div','bg');e.style.backgroundImage='url("'+url.replace(/"/g,'')+'")';return e}
  var pic=0;
  function anyPicture(){var all=[];for(var i=0;i<D.tours.length;i++){all=all.concat(D.tours[i].images)}return all.length?all[(pic++)%all.length]:null}
  // Every other slide: the tours themselves - cards with their pictures, logos and names.
  function montage(){
    var w=el('div','mont');w.appendChild(el('h2','','Rigtige tours - lavet af os'));w.appendChild(el('p','','Et udpluk af stederne, der viser sig frem med Nextview360.'));
    var cards=el('div','cards');var n=Math.min(4,D.tours.length);
    for(var i=0;i<n;i++){var tr=D.tours[(s+i)%D.tours.length];var c=el('div','card');c.style.animationDelay=(0.4+i*0.25)+'s';var im=el('div','im');im.style.backgroundImage='url("'+tr.images[i%tr.images.length].replace(/"/g,'')+'")';im.style.animationDelay=(i*0.5)+'s';c.appendChild(im);var cap=el('div','cap');if(tr.logo){var lg=document.createElement('img');lg.src=tr.logo;cap.appendChild(lg)}cap.appendChild(el('b','',tr.title));c.appendChild(cap);cards.appendChild(c)}
    w.appendChild(cards);return w;
  }
  function words(sl){
    var f=document.createDocumentFragment();var p=anyPicture();if(p)f.appendChild(bg(p));f.appendChild(el('div','veil'));
    var tx=el('div','txt');tx.appendChild(el('div','big',sl[0]));tx.appendChild(el('div','small',sl[1]));f.appendChild(tx);
    f.appendChild(el('div','site','nextview360.dk'));var lg=document.createElement('img');lg.className='logo2';lg.src='/logo.png';f.appendChild(lg);return f;
  }
  function showSlide(only){
    slide.innerHTML='';
    if(D.tours.length>1&&s%2===1){slide.appendChild(montage())}else{slide.appendChild(words(D.slides[Math.floor(s/2)%D.slides.length]))}
    s++;
    slide.className='on';
    setTimeout(only?function(){showSlide(true)}:showTour,13000);
  }
  showTour();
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
