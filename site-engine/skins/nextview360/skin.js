/*
 * nextview360.dk's own scripts (the skin, site.skin = "nextview360"): the old site's site.js and forside.js. The menu,
 * the forms, counting and consent are the engine's own (src/scripts/site.ts).
 */
(function(){document.querySelectorAll('.manim').forEach(function(root){
var view=root.querySelector('.ma-view'),sc=root.querySelector('.ma-scroll'),dot=root.querySelector('.ma-dot');
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){root.querySelector('[data-g="3"]').classList.add('open');dot.style.display='none';return;}
var y=0;function q(s){return root.querySelector(s);}
function go(el,dx){var r=root.getBoundingClientRect(),e=el.getBoundingClientRect();dot.style.transform='translate('+(e.left-r.left+(dx||e.width*.45))+'px,'+(e.top-r.top+e.height/2)+'px)';}
function tap(){dot.classList.remove('tap');void dot.offsetWidth;dot.classList.add('tap');}
function scroll(to){to=Math.max(0,Math.min(to,sc.scrollHeight-view.clientHeight));y=to;sc.style.transform='translateY('+(-y)+'px)';}
function clear(){root.querySelectorAll('.open,.hl').forEach(function(e){e.classList.remove('open','hl');});}
var steps=[
 [600,function(){clear();scroll(0);dot.style.opacity=1;go(q('[data-g="0"] .mh'));}],
 [900,function(){go(q('[data-g="3"] .mh'));}],
 [700,function(){tap();q('[data-g="3"]').classList.add('open');q('[data-g="3"] .mh').classList.add('hl');}],
 [1100,function(){go(q('[data-s="3-3"]'));}],
 [600,function(){tap();q('[data-s="3-3"]').classList.add('hl');}],
 [1100,function(){scroll(Math.min(q('[data-g="4"]').offsetTop-40,9999));setTimeout(function(){go(q('[data-g="4"] .mh'));},450);}],
 [1000,function(){tap();q('[data-g="4"]').classList.add('open');q('[data-g="4"] .mh').classList.add('hl');}],
 [1100,function(){go(q('[data-s="4-1"]'));}],
 [600,function(){tap();q('[data-s="4-1"]').classList.add('hl');}],
 [1100,function(){scroll(q('[data-g="5"]').offsetTop-40);setTimeout(function(){go(q('[data-g="5"] .mh'));},450);}],
 [1000,function(){tap();q('[data-g="5"]').classList.add('open');q('[data-g="5"] .mh').classList.add('hl');}],
 [1100,function(){go(q('[data-s="5-3"]'));}],
 [600,function(){tap();q('[data-s="5-3"]').classList.add('hl');}],
 [1300,function(){var m=sc.scrollHeight-view.clientHeight;scroll(Math.max(0,m));setTimeout(function(){go(q('.ma-cta'));},450);}],
 [1100,function(){tap();q('.ma-cta').classList.add('hl');}],
 [1600,function(){dot.style.opacity=0;}],
 [600,function(){clear();scroll(0);}]
];
var i=0,run=false;function next(){if(!run)return;var s=steps[i];s[1]();i=(i+1)%steps.length;setTimeout(next,steps[i][0]+300);}
if('IntersectionObserver' in window){new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting&&!run){run=true;next();}else if(!e.isIntersecting){run=false;}});},{threshold:.3}).observe(root);}else{run=true;next();}
});})();(function(){document.querySelectorAll('[data-tprev]').forEach(function(w){var s=w.querySelectorAll('.tp-s'),t=w.querySelectorAll('.tp-tabs button'),i=0,tm=null,vis=false;
function show(n){i=n;s.forEach(function(e,k){e.classList.toggle('on',k===n);if(e.tagName==='VIDEO'){if(k===n){e.preload='auto';e.currentTime=0;var p=e.play();if(p&&p.catch)p.catch(function(){});}else e.pause();}});t.forEach(function(b,k){b.setAttribute('aria-selected',k===n);b.classList.toggle('on',k===n);});var c=w.querySelector('.tp-cap');if(c){c.innerHTML='<b>'+t[n].getAttribute('data-tag')+'</b><p>'+t[n].getAttribute('data-cap')+'</p>';}
clearTimeout(tm);if(vis)tm=setTimeout(function(){show((i+1)%s.length);},s[n].tagName==='VIDEO'?9000:4500);}
t.forEach(function(b,k){b.addEventListener('click',function(){show(k);});});t[0].classList.add('on');
if('IntersectionObserver' in window){new IntersectionObserver(function(es){es.forEach(function(e){vis=e.isIntersecting;if(vis)show(i);else clearTimeout(tm);});},{threshold:.4}).observe(w);}
});})();
(function(){var f=document.querySelector('.wk-filter');if(!f)return;var bs=f.querySelectorAll('button'),cs=document.querySelectorAll('.wk-grid .wk');
bs.forEach(function(b){b.addEventListener('click',function(){var k=b.getAttribute('data-f');bs.forEach(function(o){o.setAttribute('aria-pressed',o===b);});cs.forEach(function(c){c.hidden=!(k==='all'||c.getAttribute('data-kind')===k);});});});})();

(function(){document.querySelectorAll('.tour-embed').forEach(function(w){var bt=w.querySelector('button');if(bt)bt.addEventListener('click',function(){var f=document.createElement('iframe');f.src=w.getAttribute('data-src');f.title='Virtuel rundvisning';f.allow='fullscreen; xr-spatial-tracking';f.setAttribute('allowfullscreen','');w.innerHTML='';w.appendChild(f);w.classList.add('on');});});try{if('scrollRestoration' in history)history.scrollRestoration='manual';}catch(e){}if(!location.hash){var nxMoved=false,nxMark=function(){nxMoved=true;};['wheel','touchstart','keydown','mousedown'].forEach(function(e){window.addEventListener(e,nxMark,{once:true,passive:true});});window.addEventListener('load',function(){if(!nxMoved)window.scrollTo(0,0);});}var q=document.getElementById('bq');if(q){var ts=document.querySelectorAll('#btiles .btile'),c=document.getElementById('bcount');q.addEventListener('input',function(){var v=q.value.trim().toLowerCase(),n=0;ts.forEach(function(t){var d=t.getAttribute('data-name');var on=!v||d==='*'||d.indexOf(v)>-1;t.hidden=!on;if(on&&d!=='*')n++;});c.textContent=n?'Står din branche ikke her, så kontakt os.':'Ingen match. Kontakt os, så hjælper vi dig.';});}document.querySelectorAll('[role=tab]').forEach(function(t){t.addEventListener('click',function(){var tabs=t.closest('[role=tablist]').querySelectorAll('[role=tab]');tabs.forEach(function(o){var on=o===t;o.setAttribute('aria-selected',on);o.tabIndex=on?0:-1;var p=document.getElementById(o.getAttribute('aria-controls'));if(p)p.hidden=!on;});});});
})();
(function(){document.querySelectorAll('.film').forEach(function(w){var v=w.querySelector('video'),p=w.querySelector('.f-play'),end=w.querySelector('.f-end'),again=w.querySelector('.f-again');if(!v||!p)return;
function play(){w.classList.add('spiller');if(end)end.hidden=true;v.controls=true;v.currentTime=0;var r=v.play();if(r&&r.catch)r.catch(function(){});}
p.addEventListener('click',play);if(again)again.addEventListener('click',play);
v.addEventListener('ended',function(){v.controls=false;if(document.fullscreenElement&&document.exitFullscreen)document.exitFullscreen().catch(function(){});if(end)end.hidden=false;});});})();

/* Forsiden: filmen i hero (uden lyd, tryk for lyd), branchefanerne og funktionerne. */
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Hero-filmen kører uden lyd i baggrunden. Et tryk på filmen (eller "Slå lyd til") starter den forfra med lyd
  // som en almindelig videoafspiller (pause, spol, lyd, fuld skærm). Når den er færdig, kører den igen uden lyd.
  var hero = document.querySelector('.hf'), v = hero && hero.querySelector('video'), sb = hero && hero.querySelector('.fh-sound');
  if (v && sb) {
    var big = window.matchMedia('(min-width: 761px)').matches;
    var playing = false;
    // Uden lyd kører et udsnit i ring fra det sted, der er valgt i Arpo (data-start), til lige før slutlogoet.
    var BG_FROM = Number(v.dataset.start) >= 0 ? Number(v.dataset.start) : 4, BG_TO = BG_FROM + 60;
    if (reduce) { v.removeAttribute('autoplay'); v.pause(); }
    else { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    var hook = function (el) {
      el.addEventListener('click', function (e) { if (!playing) { e.preventDefault(); watch(); } });
      el.addEventListener('loadedmetadata', function () { if (!playing && el.currentTime < BG_FROM) el.currentTime = BG_FROM; });
      el.addEventListener('timeupdate', function () { if (!playing && (el.currentTime < BG_FROM || el.currentTime > Math.min(BG_TO, Math.max(BG_FROM + 3, (el.duration || 1e9) - 6)))) el.currentTime = BG_FROM; });
      el.addEventListener('ended', function () { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); if (el.webkitDisplayingFullscreen && el.webkitExitFullscreen) el.webkitExitFullscreen(); back(); });
    };
    // Den skarpe udgave hentes, når musen kommer ind over filmen (før man trykker), og byttes kun ind i selve
    // trykket, mens filmen alligevel starter forfra. Er den ikke klar, kører filmen videre i den udgave, den har,
    // så billedet aldrig hakker midt i afspilningen.
    var hd = null;
    var prep = function () {
      if (hd || !big || !v.dataset.hd) return;
      var url = new URL(v.dataset.hd, location.href).href;
      if (v.currentSrc === url) return;
      hd = document.createElement('video');
      hd.className = v.className; hd.playsInline = true; hd.preload = 'auto'; hd.muted = true;
      hd.setAttribute('aria-label', v.getAttribute('aria-label') || 'Film');
      hd.src = url;
      hd.load();
    };
    hero.addEventListener('pointerenter', prep);
    sb.addEventListener('focus', prep);
    var watch = function () {
      if (playing) return;
      playing = true;
      hero.classList.add('fh-full');
      sb.hidden = true;
      if (hd && hd.readyState >= 3 && v !== hd) {
        var old = v; old.pause(); old.replaceWith(hd); v = hd; hook(hd); old.removeAttribute('src'); old.load();
      }
      v.loop = false; v.controls = true; v.muted = false; v.currentTime = 0;
      var q = v.play(); if (q && q.catch) q.catch(function () {});
      // På telefonen er filmen for lille inde på siden (og menubjælken ligger over den): den åbner i fuld skærm,
      // og når man lukker den, kører den igen uden lyd. iPhone kan kun gøre selve videoen fuld skærm.
      if (!big) {
        try {
          if (v.requestFullscreen) v.requestFullscreen().then(function () { try { screen.orientation.lock('landscape').catch(function () {}); } catch (e) {} }).catch(function () {});
          else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
        } catch (e) {}
      }
    };
    var back = function () {
      playing = false;
      hero.classList.remove('fh-full');
      v.controls = false; v.muted = true; v.loop = true; v.currentTime = BG_FROM; sb.hidden = false;
      var q = v.play(); if (q && q.catch) q.catch(function () {});
    };
    sb.addEventListener('click', watch);
    hook(v);
    // "Se filmen (1 min)": filmens længde, når den kendes.
    var lbl = sb.querySelector('.fh-lbl');
    var says = function () { if (lbl && isFinite(v.duration) && v.duration > 0) lbl.textContent = 'Se filmen (' + Math.max(1, Math.round(v.duration / 60)) + ' min)'; };
    v.addEventListener('loadedmetadata', says); says();
    if (!big) {
      var shut = function () { if (playing) back(); };
      v.addEventListener('webkitendfullscreen', shut);
      document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement) shut(); });
    }
  }

  // De flyvende kort i hero følger musen en smule.
  var band = document.querySelector('.hx-band');
  if (band && !reduce && window.matchMedia('(pointer: fine)').matches) {
    band.addEventListener('pointermove', function (e) {
      var r = band.getBoundingClientRect();
      band.style.setProperty('--mx', ((e.clientX - r.left) / r.width - .5).toFixed(3));
      band.style.setProperty('--my', ((e.clientY - r.top) / r.height - .5).toFixed(3));
    });
    band.addEventListener('pointerleave', function () { band.style.setProperty('--mx', 0); band.style.setProperty('--my', 0); });
  }

  // Branchefanerne: skifter selv hvert 11,5. sekund (en hel fingertur, se TapPhone nederst), indtil man selv vælger (eller holder musen over).
  var bar = document.querySelector('.bt');
  if (bar) {
    // On a phone the panels are cards to swipe (skin.css), so nothing changes by itself there.
    var phone = window.matchMedia && matchMedia('(max-width: 760px)').matches;
    var tabs = [].slice.call(bar.querySelectorAll('[role=tab]')), timer = null, stopped = reduce || phone;
    var show = function (t, focus) {
      tabs.forEach(function (x) {
        var on = x === t, pn = document.getElementById(x.getAttribute('aria-controls'));
        x.setAttribute('aria-selected', on ? 'true' : 'false'); x.tabIndex = on ? 0 : -1;
        if (pn) { pn.hidden = !on; pn.classList.toggle('cur', on); }
      });
      if (focus) t.focus();
      if (!stopped) { bar.classList.remove('stopped'); void t.offsetWidth; }
    };
    var stop = function () { stopped = true; bar.classList.add('stopped'); clearTimeout(timer); };
    if (stopped) bar.classList.add('stopped');
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { stop(); show(t); });
      t.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (n === null) return; e.preventDefault(); stop(); show(tabs[(n + tabs.length) % tabs.length], true);
      });
    });
    var sec = document.getElementById('brancher');
    // Swiping the cards: the dots follow the card in the middle, a dot scrolls to its card.
    var track = sec.querySelector('.bp-track'), dots = [].slice.call(sec.querySelectorAll('.bp-dots button'));
    if (track && dots.length) {
      var cards = [].slice.call(track.children), raf = 0;
      var mark = function () {
        raf = 0; var mid = track.scrollLeft + track.clientWidth / 2, best = 0;
        cards.forEach(function (c, i) { if (Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(cards[best].offsetLeft + cards[best].offsetWidth / 2 - mid)) best = i; });
        cards.forEach(function (c, i) { c.classList.toggle('cur', i === best); });
        dots.forEach(function (d, i) { d.classList.toggle('on', i === best); });
      };
      track.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(mark); }, { passive: true });
      dots.forEach(function (d, i) { d.addEventListener('click', function () { track.scrollTo({ left: cards[i].offsetLeft - (track.clientWidth - cards[i].offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' }); }); });
    }
    sec.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') stop(); });
    // A tab with an animation (StoryPhone) or a recording (ReelPhone) stays until it has played once; the bar under the tab runs as long.
    var length = function () {
      var t = tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0], pn = t && document.getElementById(t.getAttribute('aria-controls'));
      var st = pn && pn.querySelector('[data-story]'), rl = pn && pn.querySelector('[data-reel]'), ms = 11500;
      if (rl) ms = (parseFloat(rl.getAttribute('data-dur')) || 11) * 1000 + 1200;
      else if (st) { try { ms = JSON.parse(st.getAttribute('data-story')).reduce(function (a, x) { return a + x.ms + (x.tap ? 1250 : 0); }, 900); } catch (e) {} }
      return ms;
    };
    var plan = function () { if (stopped) return; var ms = length(); bar.style.setProperty('--bt-dur', ms / 1000 + 's'); timer = setTimeout(next, ms); };
    var next = function () { var i = tabs.findIndex(function (x) { return x.getAttribute('aria-selected') === 'true'; }); show(tabs[(i + 1) % tabs.length]); plan(); };
    if (!stopped && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          clearTimeout(timer);
          if (e.isIntersecting && !stopped) { show(tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0]); plan(); }
        });
      }, { threshold: .35 }).observe(sec);
    }
  }

  // Funktionernes små animationer starter, når man ser dem.
  var grid = document.querySelector('.fp-grid');
  if (grid) {
    if (!('IntersectionObserver' in window)) grid.classList.add('seen');
    else new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { grid.classList.add('seen'); o.disconnect(); } }, { threshold: .25 }).observe(grid);
  }
})();

/* "Kontakt os" (ContactDock.astro): the button shows after the first screen and steps aside while a form or the footer is in view; it and every link to #kontakt open the pop-up with the Kontakt os box. */
(function(){var kd=document.querySelector('[data-kd]'),dlg=document.getElementById('kontakt');if(!dlg||typeof dlg.showModal!=='function')return;var bt=kd&&kd.querySelector('.kd-btn'),busy=0;
function open(){if(dlg.open)return;dlg.showModal();var f=dlg.querySelector('.nx-box>input:checked~.nx-p1 input[name=navn]');if(f&&matchMedia('(pointer:fine)').matches)f.focus();}
function upd(){if(kd)kd.classList.toggle('on',window.scrollY>window.innerHeight*0.6&&!busy);}
if(bt)bt.addEventListener('click',open);
document.querySelectorAll('a[href="#kontakt"],a[href="/#kontakt"]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();open();});});
dlg.querySelector('.kd-x').addEventListener('click',function(){dlg.close();});
dlg.addEventListener('click',function(e){if(e.target===dlg)dlg.close();});
dlg.addEventListener('close',function(){if(location.hash==='#kontakt')history.replaceState(null,'',location.pathname+location.search);});
if(location.hash==='#kontakt')open();
if(kd&&'IntersectionObserver' in window){var seen=new Set();var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)seen.add(e.target);else seen.delete(e.target);});busy=seen.size;upd();});document.querySelectorAll('main form, footer.foot').forEach(function(el){io.observe(el);});}
window.addEventListener('scroll',upd,{passive:true});upd();})();

/* The reference band: the same calm speed (about 38 px a second) however many customers it holds, as on wilmo.ai. */
(function(){function fit(){document.querySelectorAll('.rf-track').forEach(function(t){var w=t.scrollWidth/2;if(w>0)t.style.setProperty('--rf-dur',Math.round(w/38)+'s');});}
if(document.readyState==='complete')fit();else window.addEventListener('load',fit);window.addEventListener('resize',fit,{passive:true});})();

/* "Det kan jeres tour" (sections/Scenes.astro): each scene loops while it is on screen and stops when scrolled past.
   Reduced motion: the scenes stand still in their end state. */
(function(){
var roots=document.querySelectorAll('.scn [data-scene]');if(!roots.length)return;
var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var wait=function(ms){return new Promise(function(r){setTimeout(r,ms);});};
function kit(root){
 var k=function(n){return root.querySelector('[data-k="'+n+'"]');},f=k('finger'),ring=k('ring');
 return {k:k,
  move:function(x,y){if(!f)return wait(0);f.classList.add('on');f.style.left=x+'%';f.style.top=y+'%';return wait(950);},
  tap:async function(){f.classList.add('tap');ring.style.left=f.style.left;ring.style.top=f.style.top;ring.classList.remove('go');void ring.offsetWidth;ring.classList.add('go');await wait(160);f.classList.remove('tap');await wait(250);},
  hide:function(){if(f){f.classList.remove('on');f.style.left='60%';f.style.top='95%';}},
  on:function(n,v){var e=k(n);if(e)e.classList.toggle('on',v!==false);}};
}
var scenes={
 book:async function(root,s){
  s.on('sheet',false);s.on('toast',false);s.on('hl',false);s.k('c1').classList.remove('sel');s.k('send').classList.remove('done');s.k('send').textContent='Send';s.k('f1').textContent='';
  await wait(700);s.on('hl');await s.move(27,73);await s.tap();s.on('hl',false);s.on('sheet');await wait(700);
  await s.move(22,76);await s.tap();s.k('c1').classList.add('sel');await wait(300);
  var f1=s.k('f1'),t='Navn og telefon';for(var i=0;i<t.length;i++){f1.textContent+=t[i];await wait(45);}
  await s.move(50,95);await s.tap();s.k('send').classList.add('done');s.k('send').textContent='Tak. Skolen ringer i dag.';s.hide();
  await wait(600);s.on('toast');await wait(3200);
 },
 walk:async function(root,s){
  var w1=s.k('w1'),w2=s.k('w2'),dots=root.querySelectorAll('.scn-gdots i');
  w1.style.transition='none';w2.style.transition='none';w1.style.opacity=1;w1.style.transform='scale(1)';w2.style.opacity=0;w2.style.transform='scale(1.12)';
  s.on('guide',false);s.on('dot',false);s.on('tag',false);s.k('gstep').textContent='Stop 1 af 8';
  dots.forEach(function(d,i){d.classList.toggle('on',i===0);});
  void w1.offsetWidth;w1.style.transition='';w2.style.transition='';
  await wait(400);s.on('tag');w1.style.transform='scale(1.12)';await wait(1400);s.on('dot');
  await s.move(50,80);await s.tap();s.hide();s.on('dot',false);
  w1.style.transition='transform .8s ease-in,opacity .8s';w1.style.transform='scale(1.7)';w1.style.opacity=0;
  w2.style.transition='transform 3.5s ease-out,opacity .8s';w2.style.opacity=1;w2.style.transform='scale(1)';
  await wait(1100);s.on('guide');await wait(900);
  s.k('gstep').textContent='Stop 2 af 8';dots.forEach(function(d,i){d.classList.toggle('on',i<=1);});
  await wait(3000);
 },
 live:async function(root,s){
  var k=s.k,fa=k('fingera'),ra=k('ringa');
  ['hla','hl1','tag','taga'].forEach(function(n){s.on(n,false);});k('p1').classList.remove('dim');k('p2').classList.add('dim');
  fa.classList.remove('on');fa.style.left='60%';fa.style.top='95%';
  await wait(500);s.on('taga');s.on('hla');await wait(400);
  fa.classList.add('on');fa.style.left='53.6%';fa.style.top='63.8%';await wait(950);
  fa.classList.add('tap');ra.style.left='53.6%';ra.style.top='63.8%';ra.classList.remove('go');void ra.offsetWidth;ra.classList.add('go');await wait(200);fa.classList.remove('tap');
  await wait(900);fa.classList.remove('on');s.on('hla',false);
  k('p1').classList.add('dim');k('p2').classList.remove('dim');s.on('taga',false);s.on('tag');s.on('hl1');
  await wait(300);await s.move(9.3,32.3);await s.tap();s.hide();await wait(2600);
 },
 data:async function(root,s){
  var nums=root.querySelectorAll('[data-n]'),bars=root.querySelectorAll('.scn-bars i'),rows=[].slice.call(root.querySelectorAll('.scn-row'));
  s.on('sug',false);s.on('k19',false);nums.forEach(function(n){n.textContent='0'+(n.dataset.u||'');});bars.forEach(function(b){b.style.height='0';});
  rows.forEach(function(r){r.classList.remove('hot');r.style.top=(+r.dataset.i*28)+'px';r.querySelector('.scn-bar').style.width='0';});
  await wait(500);
  var t0=performance.now();await new Promise(function(res){var step=function(t){var p=Math.min(1,(t-t0)/1100),e=1-Math.pow(1-p,3);nums.forEach(function(n){n.textContent=Math.round(+n.dataset.n*e)+(n.dataset.u||'');});p<1?requestAnimationFrame(step):res();};requestAnimationFrame(step);});
  bars.forEach(function(b,i){setTimeout(function(){b.style.height=(+b.dataset.h/54*100)+'%';},i*70);});
  await wait(900);rows.forEach(function(r){r.querySelector('.scn-bar').style.width=(+r.dataset.v/130*70)+'%';});
  await wait(600);s.on('k19');await wait(1200);s.on('k19',false);if(rows[4])rows[4].classList.add('hot');s.on('sug');await wait(1600);
  [0,4,1,2,3,5].forEach(function(i,pos){if(rows[i])rows[i].style.top=(pos*28)+'px';});
  await wait(3000);
 }
};
roots.forEach(function(root){
 var run=scenes[root.dataset.scene];if(!run)return;
 if(reduce){root.querySelectorAll('.scn-sheet,.scn-toast,.scn-tag,.scn-sug,.scn-guide').forEach(function(e){e.classList.add('on');});return;}
 var s=kit(root),visible=false,running=false;
 var loop=async function(){if(running)return;running=true;try{while(visible)await run(root,s);}catch(e){}running=false;};
 if(!('IntersectionObserver' in window))return;
 new IntersectionObserver(function(es){visible=es[0].isIntersecting;if(visible)loop();},{threshold:.3}).observe(root);
});
})();

/* Branchefanerne (TapPhone.astro): in the tab that is shown, a finger presses the features on the customer's pictures,
   and the phone slides on to the next picture, which shows what the press opens. Plays only while the tabs are on screen; reduced motion leaves the picture. */
(function(){
var sec=document.querySelector('.fgp[data-taps]')&&document.getElementById('brancher');if(!sec)return;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
if(!('IntersectionObserver' in window))return;
var wait=function(ms){return new Promise(function(r){setTimeout(r,ms);});};
var visible=false,running=false;
async function play(tp,alive){
 var taps=[],caps=[];try{taps=JSON.parse(tp.dataset.taps||'[]');caps=JSON.parse(tp.dataset.caps||'[]');}catch(e){}
 var scr=tp.querySelector('.fgp-scr'),f=tp.querySelector('.fgp-finger'),ring=tp.querySelector('.fgp-ring'),cap=tp.querySelector('.fgp-cap');
 var setCap=async function(t){if(!cap||!t||cap.textContent===t)return;cap.style.opacity=0;await wait(250);cap.textContent=t;cap.style.opacity=1;};
 var imgs=[].slice.call(scr.querySelectorAll('img'));
 var go=function(n){imgs.forEach(function(im,k){im.classList.toggle('on',k===n);im.classList.toggle('past',k<n);});setCap(caps[n]);};
 f.classList.remove('on');go(0);await wait(600);
 for(var n=0;n<imgs.length;n++){
  if(!alive())return;
  if(n>0){f.classList.remove('on');go(n);await wait(1100);if(!alive())return;}
  var mine=taps.filter(function(t){return (t.screen||0)===n;});
  if(!mine.length){await wait(n===imgs.length-1?2600:2000);continue;}
  for(var i=0;i<mine.length;i++){
   if(!alive())return;var t=mine[i];
   f.classList.add('on');f.style.left=t.x+'%';f.style.top=t.y+'%';await wait(1000);if(!alive())return;
   f.classList.add('tap');ring.style.left=t.x+'%';ring.style.top=t.y+'%';ring.classList.remove('go');void ring.offsetWidth;ring.classList.add('go');await wait(180);f.classList.remove('tap');await wait(500);
  }
 }
 f.classList.remove('on');await wait(1600);
}
async function loop(){
 if(running)return;running=true;
 try{while(visible){
  var panel=sec.querySelector('[role=tabpanel].cur'),tp=panel&&panel.querySelector('.fgp[data-taps]');
  if(!tp){await wait(500);continue;}
  await play(tp,function(){return visible&&panel.classList.contains('cur');});
 }}catch(e){}
 running=false;
}
new IntersectionObserver(function(es){visible=es[0].isIntersecting;if(visible)loop();},{threshold:.3}).observe(sec);
})();

/* Forsiden: ting glider ind, når man scroller, og telefonerne læner sig lidt mod musen. */
(function () {
  if (!document.querySelector('.hx')) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  // Ikke for robotter (skærmbilleder, mobiltjek), så de ser hele siden.
  if (reduce || navigator.webdriver || !('IntersectionObserver' in window)) return;
  var items = document.querySelectorAll('main .scn-card, main .links-cloud a, main .fq3-list details, main .bp-txt, main .sec .head');
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  items.forEach(function (el, i) {
    var r = el.getBoundingClientRect();
    if (r.top < innerHeight) return; // det, man allerede ser, bliver stående
    el.classList.add('rv');
    el.style.transitionDelay = (el.matches('.links-cloud a, .fq3-list details') ? (i % 3) * 80 : 0) + 'ms';
    io.observe(el);
  });
  document.documentElement.classList.add('rv-on');
  if (!fine) return;
  document.querySelectorAll('main .fgp-phone, main .bj-phone, main .scn-stage').forEach(function (el) {
    el.classList.add('tilt');
    var host = el.closest('.scn-card, .bp') || el;
    host.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      var x = (e.clientX - (r.left + r.width / 2)) / innerWidth, y = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      el.style.setProperty('--tx', (Math.max(-1, Math.min(1, x)) * 8).toFixed(2) + 'deg');
      el.style.setProperty('--ty', (Math.max(-1, Math.min(1, -y)) * 6).toFixed(2) + 'deg');
    });
    host.addEventListener('pointerleave', function () { el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg'); });
  });
})();

/* Logobåndet: et logo, der ikke kan hentes, skjules i alle sine kopier, så båndet ikke får et tomt hul. */
(() => {
  const track = document.querySelector(".lb-track");
  if (!track) return;
  const hide = (img) => {
    const src = img.getAttribute("src");
    track.querySelectorAll("img").forEach((i) => { if (i.getAttribute("src") === src) { const li = i.closest("li"); if (li) li.hidden = true; } });
  };
  track.querySelectorAll("img").forEach((img) => {
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) hide(img);
    else img.addEventListener("error", () => hide(img), { once: true });
  });
})();

/* Hjemmeside "Sådan bliver den til": the step nearest the middle of the screen is the one you are at (above the first
   it is the first, below the last the last), and the window beside the steps (on a phone: above them) shows its drawing. */
document.querySelectorAll(".hs").forEach((r) => {
  const st = [...r.querySelectorAll(".hs-step")], sc = [...r.querySelectorAll(".hs-view .hs-sc")];
  if (!st.length) return;
  let cur = -1, queued = false;
  const set = (n) => { if (n === cur) return; cur = n; st.forEach((s, i) => { s.classList.toggle("on", i === n); s.classList.toggle("done", i < n); }); sc.forEach((s, i) => s.classList.toggle("on", i === n)); };
  const pick = () => {
    queued = false;
    // On a phone the window stays at the top, so the step you are at is the one nearest the middle of what is left below it.
    const w = r.querySelector(".hs-stick"), wb = w && w.offsetParent ? w.getBoundingClientRect() : null;
    const top = wb && wb.bottom < innerHeight * 0.7 && getComputedStyle(w).order === "-1" ? wb.bottom : 0;
    const mid = (top + innerHeight) / 2;
    let best = 0, gap = Infinity;
    st.forEach((s, i) => { const b = s.getBoundingClientRect(), d = Math.abs((b.top + b.bottom) / 2 - mid); if (d < gap) { gap = d; best = i; } });
    set(best);
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(pick); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  pick();
});

/* The screen recordings in "Det kan jeres tour": play while on screen, pause when scrolled past. Reduced motion: the still. */
(function(){var vs=document.querySelectorAll('video[data-scn-film]');if(!vs.length||!('IntersectionObserver' in window))return;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var io=new IntersectionObserver(function(es){es.forEach(function(e){var v=e.target;if(e.isIntersecting){var p=v.play();if(p&&p.catch)p.catch(function(){});}else v.pause();});},{threshold:.25});
vs.forEach(function(v){io.observe(v);});})();

/* Animationer af rigtige tours (StoryPhone.astro): billederne afløser hinanden, en finger trykker, hvor det næste kommer fra.
   Spiller kun, mens telefonen er på skærmen og synlig (i fanerne kun den fane, der vises); reduceret bevægelse lader første billede stå. */
(function(){
var all=document.querySelectorAll('[data-story]');if(!all.length)return;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
if(!('IntersectionObserver' in window))return;
var wait=function(ms){return new Promise(function(r){setTimeout(r,ms);});};
all.forEach(function(el){
 var steps=[];try{steps=JSON.parse(el.getAttribute('data-story')||'[]');}catch(e){}
 var imgs=[].slice.call(el.querySelectorAll('.sp-scr img'));if(imgs.length<2||steps.length!==imgs.length)return;
 var f=el.querySelector('.fgp-finger'),ring=el.querySelector('.fgp-ring'),cap=el.querySelector('.fgp-cap');
 var seen=false,running=false,gen=0;
 var alive=function(g){return g===gen&&seen&&el.offsetParent!==null&&!document.hidden;};
 var setCap=async function(t){if(!cap||!t||cap.textContent===t)return;cap.style.opacity=0;await wait(220);cap.textContent=t;cap.style.opacity=1;};
 var show=function(i){imgs.forEach(function(im,k){var on=k===i;if(on){im.style.setProperty('--sp-ms',(steps[i].ms+(steps[i].tap?1250:0))+'ms');im.classList.toggle('zoom',!!steps[i].zoom);}else if(im.classList.contains('on')){var old=im;setTimeout(function(){if(!old.classList.contains('on'))old.classList.remove('zoom');},450);}im.classList.toggle('on',on);});setCap(steps[i].cap);
  var nx=imgs[i+1]||imgs[0];if(nx.loading==='lazy'){nx.loading='eager';}};
 async function play(g){
  if(running)return;running=true;
  try{while(alive(g)){
   for(var i=0;i<imgs.length;i++){
    if(!alive(g))return;show(i);var s=steps[i];await wait(s.ms);
    if(s.tap&&alive(g)){f.classList.add('on');f.style.left=s.tap[0]+'%';f.style.top=s.tap[1]+'%';await wait(900);if(!alive(g))return;
     f.classList.add('tap');ring.style.left=s.tap[0]+'%';ring.style.top=s.tap[1]+'%';ring.classList.remove('go');void ring.offsetWidth;ring.classList.add('go');await wait(170);f.classList.remove('tap');await wait(180);f.classList.remove('on');}
   }
   await wait(400);
  }}finally{running=false;if(g!==gen&&alive(gen))setTimeout(function(){if(!running)play(gen);},60);}
 }
 var kick=function(){gen++;var g=gen;if(alive(g))setTimeout(function(){if(g===gen&&!running)play(g);},60);};
 new IntersectionObserver(function(es){seen=es[0].isIntersecting;kick();},{threshold:.3}).observe(el);
 // A branch tab that becomes the shown one starts its animation from the start.
 var pn=el.closest('[role=tabpanel]');if(pn&&'MutationObserver' in window)new MutationObserver(function(){if(pn.classList.contains('cur')&&!pn.hidden){imgs.forEach(function(im,k){im.classList.toggle('on',k===0);});kick();}}).observe(pn,{attributes:true,attributeFilter:['class','hidden']});
 document.addEventListener('visibilitychange',kick);
});
})();

/* Optagelser af rigtige tours (ReelPhone.astro): filmen spiller uden lyd i telefonen, og fingeren og linjen under følger
   filmens tid (data-reel: t i sekunder, tap i % af skærmen, cap). Spiller kun, mens telefonen er på skærmen og synlig
   (i fanerne kun den fane, der vises, og forfra, når fanen skifter); reduceret bevægelse lader første billede stå. */
(function(){
var all=document.querySelectorAll('[data-reel]');if(!all.length)return;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
if(!('IntersectionObserver' in window))return;
all.forEach(function(el){
 var marks=[];try{marks=JSON.parse(el.getAttribute('data-reel')||'[]');}catch(e){}
 marks.sort(function(a,b){return a.t-b.t;});
 var v=el.querySelector('video'),f=el.querySelector('.fgp-finger'),ring=el.querySelector('.fgp-ring'),cap=el.querySelector('.fgp-cap');if(!v)return;
 var taps=marks.filter(function(m){return m.tap;}),caps=marks.filter(function(m){return m.cap;});
 var seen=false,raf=0,last=0,fired={},aimed=-1,capNow=caps.length?caps[0].cap:'';
 var setCap=function(t){if(!cap||!t||t===capNow)return;capNow=t;cap.style.opacity=0;setTimeout(function(){if(capNow===t){cap.textContent=t;cap.style.opacity=1;}},200);};
 var reset=function(){fired={};aimed=-1;if(f)f.classList.remove('on','tap');};
 var tick=function(){raf=0;if(v.paused)return;var t=v.currentTime;if(t+0.5<last)reset();last=t;
  var c='';for(var i=0;i<caps.length;i++){if(caps[i].t<=t+0.05)c=caps[i].cap;}if(c)setCap(c);
  for(var k=0;k<taps.length;k++){var m=taps[k];if(fired[k])continue;
   if(t>=m.t-0.9&&t<m.t+0.6){if(aimed!==k){aimed=k;if(!f.classList.contains('on')){f.style.transition='none';f.style.left=(m.tap[0]+6)+'%';f.style.top=Math.min(m.tap[1]+10,96)+'%';void f.offsetWidth;f.style.transition='';}f.classList.add('on');f.style.left=m.tap[0]+'%';f.style.top=m.tap[1]+'%';}
    if(t>=m.t){fired[k]=1;f.classList.add('tap');ring.style.left=m.tap[0]+'%';ring.style.top=m.tap[1]+'%';ring.classList.remove('go');void ring.offsetWidth;ring.classList.add('go');
     setTimeout(function(){f.classList.remove('tap');},170);setTimeout(function(){var nx=taps.some(function(o,j){return !fired[j]&&o.t-v.currentTime<1.1;});if(!nx)f.classList.remove('on');},420);}
    break;}
   if(t>=m.t+0.6)fired[k]=1;}
  raf=requestAnimationFrame(tick);};
 var shown=function(){return seen&&el.offsetParent!==null&&!document.hidden;};
 var go=function(){if(shown()){if(v.preload!=='auto')v.preload='auto';var p=v.play();if(p&&p.catch)p.catch(function(){});}else if(!v.paused)v.pause();};
 v.addEventListener('playing',function(){if(!raf)raf=requestAnimationFrame(tick);});
 new IntersectionObserver(function(es){seen=es[0].isIntersecting;go();},{threshold:.3}).observe(el);
 // A branch tab that becomes the shown one starts its recording from the start.
 var pn=el.closest('[role=tabpanel]');if(pn&&'MutationObserver' in window)new MutationObserver(function(){if(pn.classList.contains('cur')&&!pn.hidden){try{v.currentTime=0;}catch(e){}last=0;reset();if(caps.length){capNow='';setCap(caps[0].cap);}}go();}).observe(pn,{attributes:true,attributeFilter:['class','hidden']});
 document.addEventListener('visibilitychange',go);
});
})();

/* A case's opening with only a picture (Hero.astro .cpic): a picture on its end gets the phone frame, a wide one keeps the browser frame. */
document.querySelectorAll(".cpic").forEach((f) => {
  const img = f.querySelector("img");
  if (!img) return;
  const set = () => { if (img.naturalWidth) f.classList.toggle("tall", img.naturalHeight > img.naturalWidth); };
  if (img.complete) set(); else img.addEventListener("load", set, { once: true });
});
