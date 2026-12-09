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

(function(){document.querySelectorAll('.tour-embed').forEach(function(w){var bt=w.querySelector('button');if(bt)bt.addEventListener('click',function(){var f=document.createElement('iframe');f.src=w.getAttribute('data-src');f.title='Virtuel rundvisning';f.allow='fullscreen; xr-spatial-tracking';f.setAttribute('allowfullscreen','');w.innerHTML='';w.appendChild(f);w.classList.add('on');});});try{if('scrollRestoration' in history)history.scrollRestoration='manual';}catch(e){}if(!location.hash){window.scrollTo(0,0);window.addEventListener('load',function(){window.scrollTo(0,0);});}var q=document.getElementById('bq');if(q){var ts=document.querySelectorAll('#btiles .btile'),c=document.getElementById('bcount');q.addEventListener('input',function(){var v=q.value.trim().toLowerCase(),n=0;ts.forEach(function(t){var d=t.getAttribute('data-name');var on=!v||d==='*'||d.indexOf(v)>-1;t.hidden=!on;if(on&&d!=='*')n++;});c.textContent=n?'Står din branche ikke her, så kontakt os.':'Ingen match. Kontakt os, så hjælper vi dig.';});}document.querySelectorAll('[role=tab]').forEach(function(t){t.addEventListener('click',function(){var tabs=t.closest('[role=tablist]').querySelectorAll('[role=tab]');tabs.forEach(function(o){var on=o===t;o.setAttribute('aria-selected',on);o.tabIndex=on?0:-1;var p=document.getElementById(o.getAttribute('aria-controls'));if(p)p.hidden=!on;});});});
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
    if (reduce) { v.removeAttribute('autoplay'); v.pause(); }
    else { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    var watch = function () {
      if (playing) return;
      playing = true;
      hero.classList.add('fh-full');
      sb.hidden = true;
      // I fuld kvalitet på store skærme.
      if (big && v.dataset.hd && v.currentSrc !== new URL(v.dataset.hd, location.href).href) v.src = v.dataset.hd;
      v.loop = false; v.controls = true; v.muted = false; v.currentTime = 0;
      var q = v.play(); if (q && q.catch) q.catch(function () {});
    };
    var back = function () {
      playing = false;
      hero.classList.remove('fh-full');
      v.controls = false; v.muted = true; v.loop = true; v.currentTime = BG_FROM; sb.hidden = false;
      var q = v.play(); if (q && q.catch) q.catch(function () {});
    };
    sb.addEventListener('click', watch);
    v.addEventListener('click', function (e) { if (!playing) { e.preventDefault(); watch(); } });
    // Uden lyd kører et udsnit i ring (uden de første sekunders titelbokse og slutlogoet).
    var BG_FROM = 4, BG_TO = 64;
    v.addEventListener('loadedmetadata', function () { if (!playing && v.currentTime < BG_FROM) v.currentTime = BG_FROM; });
    v.addEventListener('timeupdate', function () { if (!playing && (v.currentTime < BG_FROM || v.currentTime > BG_TO)) v.currentTime = BG_FROM; });
    v.addEventListener('ended', function () { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); back(); });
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

  // Branchefanerne: skifter selv hvert 9. sekund, indtil man selv vælger (eller holder musen over).
  var bar = document.querySelector('.bt');
  if (bar) {
    var tabs = [].slice.call(bar.querySelectorAll('[role=tab]')), timer = null, stopped = reduce;
    var show = function (t, focus) {
      tabs.forEach(function (x) {
        var on = x === t, pn = document.getElementById(x.getAttribute('aria-controls'));
        x.setAttribute('aria-selected', on ? 'true' : 'false'); x.tabIndex = on ? 0 : -1;
        if (pn) pn.hidden = !on;
      });
      if (focus) t.focus();
      if (!stopped) { bar.classList.remove('stopped'); void t.offsetWidth; }
    };
    var stop = function () { stopped = true; bar.classList.add('stopped'); clearInterval(timer); };
    if (stopped) bar.classList.add('stopped');
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { stop(); show(t); });
      t.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (n === null) return; e.preventDefault(); stop(); show(tabs[(n + tabs.length) % tabs.length], true);
      });
    });
    var sec = document.getElementById('brancher');
    sec.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') stop(); });
    var next = function () { var i = tabs.findIndex(function (x) { return x.getAttribute('aria-selected') === 'true'; }); show(tabs[(i + 1) % tabs.length]); };
    if (!stopped && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          clearInterval(timer);
          if (e.isIntersecting && !stopped) { show(tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0]); timer = setInterval(next, 9000); }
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

/* "Kontakt os" (ContactDock.astro): shows after the first screen, opens and closes, and steps aside while a form or the footer is in view. */
(function(){var kd=document.querySelector('[data-kd]');if(!kd)return;var bt=kd.querySelector('.kd-btn'),pn=kd.querySelector('.kd-panel'),busy=0;
function set(open){pn.hidden=!open;bt.setAttribute('aria-expanded',open?'true':'false');}
function upd(){var on=window.scrollY>window.innerHeight*0.6&&!busy;kd.classList.toggle('on',on);if(!on)set(false);}
bt.addEventListener('click',function(){set(pn.hidden);});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!pn.hidden){set(false);bt.focus();}});
document.addEventListener('click',function(e){if(!pn.hidden&&!kd.contains(e.target))set(false);});
if('IntersectionObserver' in window){var seen=new Set();var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)seen.add(e.target);else seen.delete(e.target);});busy=seen.size;upd();});document.querySelectorAll('main form, footer.foot').forEach(function(el){io.observe(el);});}
window.addEventListener('scroll',upd,{passive:true});upd();})();

/* The reference band: the same calm speed (about 38 px a second) however many customers it holds, as on wilmo.ai. */
(function(){function fit(){document.querySelectorAll('.rf-track').forEach(function(t){var w=t.scrollWidth/2;if(w>0)t.style.setProperty('--rf-dur',Math.round(w/38)+'s');});}
if(document.readyState==='complete')fit();else window.addEventListener('load',fit);window.addEventListener('resize',fit,{passive:true});})();
