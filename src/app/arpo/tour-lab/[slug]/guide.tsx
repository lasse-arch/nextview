"use client";

import { RichText, airyParagraphs } from "./rich-text";
import { CardPhotos } from "./cards";
import { PointVideo } from "./point-video";

import { useT } from "../tours/i18n-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// The stops live with the other shared helpers (the server's "Tjek touren" needs them too).
import { stopVoice, type GuideStop } from "../tours/places";
import { TourLink } from "./links";
export { guideStops, type GuideStop } from "../tours/places";

/**
 * "Vis mig rundt": the caption card and progress bars while the tour flies
 * from stop to stop by itself. Each stop shows for `seconds`, then the next
 * one comes; the visitor can pause, step or stop whenever they like.
 */
export function GuidePlayer({
  stops,
  size = "mellem",
  sizeMobile,
  index,
  seconds,
  manual = false,
  voiceDelay = 0,
  held = false,
  walkHint = false,
  walkHintStops = 2,
  onResume,
  end,
  onGo,
  onClose,
  onEvent,
  stopLabel,
  onPhotos,
  openProfiles = true,
  kids = false,
  tapKids = false,
}: {
  /** "Følg barnet": the small children on the floor are how to walk - said on the first stop's card. */
  tapKids?: boolean;
  /** "Barnets tur" (GuideSetup.kids): a big, friendly card - the stop's picture-sign large, short words in big letters, a big Næste. */
  kids?: boolean;
  /** A tap on a person on the stop opens their profile in "Mød os" (TourConfig.team.openFromFaces). */
  openProfiles?: boolean;
  /** A tap on one of the stop's photos: show them big, from that one. */
  onPhotos?: (images: string[], at: number) => void;
  /** The stop button's words (default "Gå selv rundt"). */
  stopLabel?: string;
  stops: GuideStop[];
  /** The card's size (see guideCardSize). */
  size?: "lille" | "mellem" | "stor";
  /** Its size on a phone, when it differs (see guideCardSizeMobile). */
  sizeMobile?: "lille" | "mellem" | "stor";
  index: number;
  seconds: number;
  /** No timer - the visitor presses Næste (a calm voice tour). */
  manual?: boolean;
  /** Seconds before the stop's voice starts (the tour's voiceDelay). */
  voiceDelay?: number;
  /** The visitor took over (walked on or looked around) - the guide waits until they press Fortsæt or Næste. */
  held?: boolean;
  /** In the 3D tour: tell the visitor (on the first stops) that they may look around and walk themselves. */
  walkHint?: boolean;
  /** On how many of the first stops the hint shows (Infinity = all). */
  walkHintStops?: number;
  onResume?: () => void;
  /** Shown on the last stop - the next step for the visitor (e.g. book a visit). */
  end?: React.ReactNode;
  onGo: (index: number) => void;
  onClose: (completed: boolean) => void;
  onEvent: (name: string, params: Record<string, string | number>) => void;
}) {
  const tr = useT();
  // A phone (as the card's own CSS counts one) - its own size, when one is chosen for phones.
  const phone = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(max-width: 760px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 760px)").matches,
    () => false
  );
  const [paused, setPaused] = useState(false);
  const stop = stops[index];
  const hasVoice = stops.some((s) => stopVoice(s));
  const voice = stopVoice(stop);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem("tour-guide-muted") === "1";
    } catch {
      return false;
    }
  });
  // The stop's voice: plays when the stop comes (the visitor started the tour, so sound is allowed).
  useEffect(() => {
    audio.current?.pause();
    if (!voice || muted) return;
    const a = new Audio(voice);
    audio.current = a;
    // Without "Man trykker selv videre", the next stop comes when the voice is done.
    if (!manual) a.onended = () => step(index + 1, "auto");
    // After the tour's chosen pause (seconds), so the visitor sees the place first.
    const start = setTimeout(() => {
      // The films in Virtual staging go quiet while the guide speaks.
      window.dispatchEvent(new Event("hv-voice"));
      a.play().catch(() => {});
      onEvent("guide_audio", { stop: index + 1, title: stop.title });
    }, Math.max(0, voiceDelay) * 1000);
    return () => {
      clearTimeout(start);
      a.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, muted]);
  // A stop with a film waits for Næste - it mustn't be cut off by the timer.
  const timed = !manual && !voice && !stop.video;
  // How long they stay at each stop (for Resultater) - when they go on, close it or leave the page.
  useEffect(() => {
    const at = Date.now();
    let sent = false;
    const send = () => {
      if (sent) return;
      sent = true;
      const seconds = (Date.now() - at) / 1000;
      if (seconds >= 1) onEvent("guide_stop_time", { seconds: Math.min(3600, seconds), title: stop.title, stop: index + 1 });
    };
    window.addEventListener("pagehide", send);
    return () => {
      window.removeEventListener("pagehide", send);
      send();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  function step(to: number, how: string) {
    if (to >= stops.length) return onClose(true);
    if (to < 0) return;
    onEvent("guide_step", { how, stop: to + 1, title: stops[to].title });
    setPaused(false);
    onGo(to);
  }

  return (
    <div className="gd">
      <div className="gd-bars">
        {stops.map((s, i) => (
          <span key={s.title + i} className={i < index ? "done" : ""}>
            {i === index && timed && (
              <i key={index} style={{ animationDuration: `${seconds}s`, animationPlayState: paused || held ? "paused" : "running" }} onAnimationEnd={() => step(index + 1, "auto")} />
            )}
            {i === index && !timed && <i key={index} className="gd-here" />}
          </span>
        ))}
      </div>
      {/* A new card slides up at each stop; a child's card stays put and only its words change (sliding again and again made it hop). */}
      <div className={`gd-card ${kids ? `gd-kids ${stop.grown ? "gd-voksen" : ""}` : `gd-${phone && sizeMobile ? sizeMobile : size}`}`} key={kids ? "barn" : index}>
        {stop.video?.src && (
          <div className="gd-video">
            <PointVideo key={stop.video.src} video={stop.video} name={stop.title} />
          </div>
        )}
        <div className="gd-count">
          {index + 1} / {stops.length}
        </div>
        {kids && !stop.grown && stop.icon?.trim() && (
          <div className="gd-ikon" aria-hidden key={`i${index}`}>
            {stop.icon.trim()}
          </div>
        )}
        <h3 key={`t${index}`}>{stop.title}</h3>
        {/* The card's own short text when it has one - the voice still reads `text`. A child's card shows it all, big (it is short). */}
        {(stop.short || stop.text) && (kids && !stop.grown ? <p className="gd-barn-txt" key={`p${index}`}>{stop.short || stop.text}</p> : <StopText text={stop.short || stop.text} onOpen={() => timed && setPaused(true)} />)}
        {stop.images?.length ? <CardPhotos key={`f${index}`} images={stop.images} onOpen={(at) => onPhotos?.(stop.images!, at)} /> : null}
        {/* Who you meet here (the stop's own people, or the place card's at the same spot). */}
        {(stop.people ?? []).filter((p) => p.image).length > 0 && (
          <div className="gd-folk">
            {stop.people!.filter((p) => p.image).slice(0, 3).map((p, i) => {
              const face = (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image} alt="" loading="lazy" />
                  {(p.name?.trim() || p.role?.trim()) && (
                    <figcaption>
                      {p.name?.trim() && <b>{p.name}</b>}
                      {p.role?.trim() && <span>{p.role}</span>}
                    </figcaption>
                  )}
                </>
              );
              // Picked from "Personer": a tap opens their profile in "Mød os".
              return p.id && openProfiles ? (
                <figure key={i} className="gd-folk-mod">
                  <button type="button" aria-label={tr("Mød {navn}", { navn: p.name ?? "" })} onClick={() => window.dispatchEvent(new CustomEvent("hv-mod", { detail: p.id }))}>
                    {face}
                  </button>
                </figure>
              ) : (
                <figure key={i}>{face}</figure>
              );
            })}
          </div>
        )}
        {held && timed && <div className="gd-next">{tr("På pause - du kigger selv rundt")}</div>}
        {kids && tapKids && index === 0 && (
          <div className="gd-barn-hint">
            <span aria-hidden>🧒</span> {tr("Tryk på et barn for at gå derhen")}
          </div>
        )}
        {walkHint && !kids && !held && index < walkHintStops && (
          <div className="gd-selv">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.6-2.2L4.6 15a1.5 1.5 0 0 1 2.3-1.9L9 15" />
              <path d="M3 5h3M3 5l1.5-1.5M3 5l1.5 1.5M21 5h-3m3 0-1.5-1.5M21 5l-1.5 1.5" />
            </svg>
            {tr("Træk i billedet for at se dig omkring, og tryk for at gå - guiden venter på dig.")}
          </div>
        )}
        {(stop.button?.label && stop.button.href) || (stop.button2?.label && stop.button2.href) ? (
          // The stop's own buttons - on the last stop they take the place of the tour's main one.
          <div className="gd-end gd-knapper">
            {[stop.button, stop.button2].map((b, i) =>
              b?.label && b.href ? (
                <TourLink key={i} href={b.href} label={b.label} className={`hv-btn ${i === 0 ? "hv-primary" : "hv-secondary"}`} onClick={() => onEvent("cta_click", { label: b.label, link_url: b.href, place: "guide_stop" })}>
                  {b.label}
                </TourLink>
              ) : null
            )}
          </div>
        ) : null}
        {index < stops.length - 1 ? <div className="gd-next">{tr("Næste: {sted}", { sted: stops[index + 1].title })}</div> : !stop.button?.label && !stop.button2?.label && end && <div className="gd-end">{end}</div>}
        <div className="gd-ctrl">
          <button type="button" aria-label={tr("Forrige")} disabled={index === 0} onClick={() => step(index - 1, "back")}>
            ‹
          </button>
          {timed ? (
            <>
              {/* Pause is there, but small - the way on ("Næste") is what the eye goes to. */}
              <button
                type="button"
                className={`gd-pause ${paused || held ? "paa" : ""}`}
                aria-label={paused || held ? tr("Fortsæt") : tr("Pause")}
                title={paused || held ? tr("Fortsæt") : tr("Pause")}
                onClick={() => {
                  if (held) return onResume?.();
                  setPaused((p) => !p);
                }}
              >
                {paused || held ? "▶" : "❚❚"}
              </button>
              <button type="button" className="gd-play" onClick={() => step(index + 1, "next")}>
                {index === stops.length - 1 ? tr("Afslut") : tr("Næste ›")}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="gd-play" onClick={() => step(index + 1, "next")}>
                {index === stops.length - 1 ? tr("Afslut") : tr("Næste ›")}
              </button>
              {voice && !muted && (
                <button
                  type="button"
                  aria-label={tr("Hør igen")}
                  title={tr("Hør igen")}
                  onClick={() => {
                    if (!audio.current) return;
                    audio.current.currentTime = 0;
                    audio.current.play().catch(() => {});
                    onEvent("guide_replay", { stop: index + 1 });
                  }}
                >
                  ↺
                </button>
              )}
            </>
          )}
          {hasVoice && (
            <button
              type="button"
              className="gd-sound"
              aria-label={muted ? tr("Slå lyd til") : tr("Slå lyd fra")}
              onClick={() => {
                const next = !muted;
                setMuted(next);
                onEvent("guide_sound", { on: next ? 0 : 1 });
                try {
                  localStorage.setItem("tour-guide-muted", next ? "1" : "0");
                } catch {}
              }}
            >
              {muted ? "🔇" : "🔊"}
            </button>
          )}
          <button type="button" className="gd-stop" aria-label={stopLabel ?? tr("Gå selv rundt")} title={stopLabel ?? tr("Gå selv rundt")} onClick={() => onClose(false)}>
            <span className="gd-stop-tekst">{stopLabel ?? tr("Gå selv rundt")}</span>
            <span className="gd-stop-x" aria-hidden>
              ✕
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The stop's text, a few lines at most (3 on a computer, 2 on a phone) - "Læs mere" opens the rest in the card and
 * pauses the timer, so nobody is carried on mid-sentence. The card is re-made per stop, so it starts short each time.
 */
function StopText({ text, onOpen }: { text: string; onOpen: () => void }) {
  const tr = useT();
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    const check = () => setCut(p.scrollHeight > p.clientHeight + 2);
    const ro = new ResizeObserver(check);
    ro.observe(p);
    return () => ro.disconnect();
  }, [text]);
  return (
    <>
      <p ref={ref} className={`gd-txt ${open ? "aaben" : ""}`}>
        <RichText text={open ? airyParagraphs(text) : text} fold />
      </p>
      {(cut || open) && (
        <button
          type="button"
          className="gd-mere"
          onClick={() => {
            if (!open) onOpen();
            setOpen(!open);
          }}
        >
          {open ? tr("Vis mindre") : tr("Læs mere")}
        </button>
      )}
    </>
  );
}

export const GUIDE_CSS = `
.gd-bars .gd-here{animation:none!important;width:100%;opacity:.55}
.gd-sound{width:36px;border:0;border-radius:50%;background:rgba(0,0,0,.06);font-size:16px;cursor:pointer}
.gd{position:absolute;inset:0;z-index:11;pointer-events:none}
.gd>*{pointer-events:auto}
.gd-bars{position:absolute;top:calc(10px + env(safe-area-inset-top,0px));left:50%;translate:-50% 0;width:min(560px,calc(100% - 200px));display:flex;gap:4px}
.gd-bars span{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.4);overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.gd-bars span.done{background:#fff}
.gd-bars i{display:block;height:100%;background:#fff;transform-origin:left;animation:hvStoryGuide linear forwards}
@keyframes hvStoryGuide{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.gd-card{position:absolute;left:24px;bottom:24px;width:min(400px,calc(100% - 48px));padding:18px 20px 14px;border-radius:18px;background:rgba(255,255,255,.96);color:#1d2a30;box-shadow:0 16px 44px rgba(0,0,0,.32);animation:hvUp .45s cubic-bezier(.2,.7,.2,1) both}
.gd-count{font-size:11px;font-weight:800;letter-spacing:.14em;color:var(--c-accent)}
.gd-card h3{margin:4px 0 6px;font-family:var(--font-heading);font-size:24px;line-height:1.1;font-weight:800;color:var(--c-main)}
.gd-knapper{display:flex;flex-wrap:wrap;gap:8px}
.gd-knapper .hv-btn{margin:0}
.gd-video{margin:-4px -4px 12px}
.gd-video .hv-pvideo{margin:0;border-radius:12px}
.gd-card p{margin:0 0 14px;font-size:15px;line-height:1.5;color:#3d4a50}
/* A few lines, then "Læs mere" - the whole text in the card only when asked for. */
.gd-card p.gd-txt{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.gd-card p.gd-txt:has(+.gd-mere){margin-bottom:4px}
.gd-card p.gd-txt.aaben{display:block!important;-webkit-line-clamp:unset!important;max-height:min(42vh,320px);overflow:auto!important;overscroll-behavior:contain}
.gd-card p.gd-txt.aaben .rt-afsnit+.rt-afsnit{margin-top:.8em}
.gd-card p.gd-txt.aaben{text-wrap:pretty}
.gd-mere{display:block;margin:0 0 12px;padding:2px 0;border:0;background:none;font:inherit;font-size:13px;font-weight:800;color:var(--c-accent);cursor:pointer}
.gd-mere:hover{text-decoration:underline}
/* A text with a table of times ("Se tiderne") is never cut off after a few lines - the table would be hidden under the cut. It folds away itself instead. */
.gd-card p:has(.rt-tider){display:block!important;-webkit-line-clamp:unset!important;overflow:visible!important}
.gd-folk-mod button{display:flex;flex-direction:inherit;align-items:inherit;gap:inherit;min-width:0;max-width:100%;border:0;background:none;padding:0;text-align:inherit;cursor:pointer;font:inherit;color:inherit}
.gd-folk{display:flex;gap:12px;margin:-4px 0 14px}
.gd-folk figure{margin:0;display:flex;align-items:center;gap:10px;min-width:0}
.gd-folk img{flex:none;width:44px;height:44px;border-radius:50%;object-fit:cover;object-position:50% 20%;background:#eef2f2;box-shadow:0 0 0 2px #fff,0 0 0 3.5px color-mix(in srgb,var(--c-accent) 55%,transparent)}
.gd-folk figcaption{display:flex;flex-direction:column;min-width:0;line-height:1.25}
.gd-folk b{font-size:13px;font-weight:800;color:var(--c-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gd-folk span{font-size:12px;color:#5d7177;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gd-folk:has(figure+figure) figure{flex-direction:column;gap:5px;text-align:center;flex:1 1 0;max-width:150px}
/* Two or three people: each its share of the width, and a long name on two lines - never over the next one's. */
.gd-folk:has(figure+figure) figcaption{width:100%;align-items:center}
.gd-folk:has(figure+figure) b,.gd-folk:has(figure+figure) span{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.gd-next{margin:-6px 0 12px;font-size:12.5px;font-weight:700;color:#7a8589}
.gd-end{margin:-4px 0 12px}
.gd-selv{display:flex;align-items:center;gap:8px;margin:-4px 0 12px;font-size:12.5px;line-height:1.35;font-weight:600;color:#56636a}
.gd-selv svg{flex:none;width:22px;height:22px;fill:none;stroke:var(--c-accent);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;animation:gdSelv 2.4s ease-in-out infinite}
@keyframes gdSelv{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px)}}
.gd-end .hv-btn{display:inline-flex;padding:10px 16px;font-size:14px}
.gd-knapper .hv-btn{padding:8px 15px;font-size:13.5px;min-height:0;line-height:1.2}
.gd-ctrl{display:flex;align-items:center;gap:6px}
.gd-ctrl button{white-space:nowrap;flex:none;height:36px;min-width:36px;border:0;border-radius:999px;background:#eef1f2;color:var(--c-main);font:inherit;font-weight:800;font-size:15px;cursor:pointer;padding:0 12px}
.gd-ctrl button:disabled{opacity:.35;cursor:default}
.gd-ctrl .gd-play{background:var(--c-main);color:#fff;font-size:13px}
.gd-ctrl .gd-pause{font-size:11px;letter-spacing:-1px}
.gd-ctrl .gd-pause.paa{background:var(--c-main);color:#fff;letter-spacing:0}
.gd-ctrl .gd-stop{margin-left:auto;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;background:none;font-size:13px;font-weight:700;color:#56636a;padding:0 4px}
.gd-stop-x{display:none}
/* "Barnets tur": one big, calm card - the picture-sign on top, few words in big letters, a big Næste. */
.gd-kids{width:min(440px,calc(100% - 48px));padding:18px 22px 16px;border-radius:26px;text-align:center;background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(16px) saturate(1.4);backdrop-filter:blur(16px) saturate(1.4);border:1px solid rgba(255,255,255,.6)}
.gd-kids .gd-ikon{font-size:72px;line-height:1;margin:2px 0 8px}
.gd-kids :is(.gd-ikon,h3,p.gd-barn-txt,.gd-count){animation:gdSkift .35s ease both}
@keyframes gdSkift{from{opacity:0}to{opacity:1}}
.gd-kids h3{font-size:30px;margin:2px 0 8px}
.gd-kids p.gd-barn-txt{margin:0 0 14px;font-size:20px;line-height:1.45;color:#2b383e;text-wrap:pretty}
.gd-kids .gd-next{display:none}
.gd-kids.gd-voksen{text-align:left}
.gd-kids.gd-voksen h3{font-size:21px;margin:2px 0 6px}
.gd-kids.gd-voksen .gd-ctrl{justify-content:flex-start}
.gd-kids .gd-barn-hint{margin:-6px 0 12px;font-size:16px;font-weight:600;color:var(--c-accent,#0e7a8a)}
.gd-kids .gd-ctrl{justify-content:center;gap:10px}
.gd-kids .gd-ctrl button{height:48px;min-width:48px;font-size:20px}
.gd-kids .gd-ctrl .gd-play{flex:1;max-width:220px;font-size:20px;border-radius:999px}
.gd-kids .gd-ctrl .gd-stop{flex:none;margin-left:0;width:48px;padding:0;background:#eef1f2;font-size:16px}
.gd-kids .gd-stop-tekst{display:none}.gd-kids .gd-stop-x{display:inline}
.hv-guide-knap{display:flex;align-items:center;gap:10px;width:calc(100% - 44px);margin:14px 22px 4px;padding:12px 16px;border:0;border-radius:14px;background:var(--c-accent);color:var(--c-on-accent,#fff);font:inherit;font-weight:800;font-size:15px;cursor:pointer;text-align:left}
.hv-guide-knap small{display:block;font-weight:600;font-size:12px;opacity:.85}
.hv-wel-guide{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;margin-top:14px;border:0;border-radius:999px;background:var(--c-main);color:#fff;padding:11px 18px;font:inherit;font-weight:800;font-size:14px;cursor:pointer}
.hv-guiding .hv-room,.hv-guiding .hv-stories,.hv-guiding .hv-luften,.hv-guiding .dz-dock,.hv-guiding .dz-here,.hv-guiding .hv-intro,.hv-guiding .hv-filtre{display:none}
@media (max-width:760px){
  .hv-guiding .hv-logo{display:none}
  .gd-bars{width:calc(100% - 120px);left:12px;translate:none}
  /* Stor: the whole width (as it was). Mellem (default) and lille leave the tour visible beside them. */
  .gd-card{left:10px;right:10px;width:auto;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:14px 16px 12px}
  .gd-card h3{font-size:20px}
  .gd-card p{font-size:14px;margin-bottom:10px}
  /* On a phone: two lines and "Læs mere", the buttons side by side in one row. */
  .gd-card p.gd-txt{-webkit-line-clamp:2}
  .gd-card p.gd-txt:has(+.gd-mere){margin-bottom:2px}
  .gd-mere{margin-bottom:9px;font-size:12.5px}
  .gd-knapper{flex-wrap:nowrap;gap:6px}
  .gd-knapper .hv-btn{flex:1 1 0;min-width:0;justify-content:center;padding:8px 10px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .gd-folk{margin:-2px 0 10px}
  .gd-folk img{width:38px;height:38px}
  /* People in one low row on a phone: a small photo with the name and role beside it (as on the place cards). */
  .gd-folk{gap:10px}
  .gd-folk figure,.gd-folk:has(figure+figure) figure{flex:1 1 0;max-width:none;min-width:0;flex-direction:row;align-items:center;gap:8px;text-align:left}
  .gd-folk:has(figure+figure) img{width:34px;height:34px}
  .gd-folk:has(figure+figure) figcaption{align-items:flex-start}
  .gd-folk:has(figure+figure) b{font-size:12px;line-height:1.2}
  .gd-folk:has(figure+figure) span{font-size:11px;line-height:1.2;-webkit-line-clamp:1}
  /* A card with people on it is full: the hint to drag and walk goes (it's on the first stops only anyway). */
  .gd-card:has(.gd-folk) .gd-selv{display:none}
  /* A child's card on a phone: small and see-through, so the room shows - the picture-sign beside the words. */
  .gd-kids{display:grid;grid-template-columns:auto 1fr;column-gap:12px;align-items:center;padding:10px 12px 10px;border-radius:22px;text-align:left}
  .gd-kids>*{grid-column:1/-1}
  .gd-kids .gd-count{margin-bottom:2px}
  .gd-kids .gd-ikon{grid-column:1;grid-row:span 2;font-size:40px;margin:0}
  .gd-kids h3{grid-column:2;font-size:20px;margin:0 0 2px}
  .gd-kids p.gd-barn-txt{grid-column:2;font-size:16px;line-height:1.35;margin:0;min-height:2.7em}
  .gd-kids:not(:has(.gd-ikon)){display:block}
  .gd-kids.gd-voksen h3{font-size:18px}
  .gd-kids .gd-ctrl{margin-top:10px}
  .gd-kids .gd-barn-hint{margin:8px 0 0;font-size:14px}
  .gd-kids .gd-ctrl button{height:42px;min-width:42px;font-size:18px}
  .gd-kids .gd-ctrl .gd-play{font-size:18px}
  .gd-kids .gd-ctrl .gd-stop{width:42px}
  .gd-mellem{right:auto;width:min(84vw,340px);padding:11px 14px 10px;border-radius:15px}
  .gd-mellem h3{font-size:clamp(16px,4.6vw,18px);margin:2px 0 4px}
  .gd-mellem p{font-size:clamp(12.5px,3.5vw,13.5px);line-height:1.45;margin-bottom:8px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
  .gd-mellem .gd-next{margin:-4px 0 8px;font-size:11.5px}
  .gd-mellem .gd-ctrl button{height:32px;min-width:32px;font-size:13.5px;padding:0 10px}
  .gd-lille{right:auto;width:min(74vw,290px);padding:9px 12px 8px;border-radius:13px}
  .gd-lille .gd-count{font-size:10px}
  .gd-lille h3{font-size:clamp(14.5px,4.1vw,16px);margin:1px 0 3px}
  .gd-lille p{font-size:clamp(12px,3.3vw,12.5px);line-height:1.4;margin-bottom:6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .gd-lille .gd-next,.gd-lille .gd-selv{display:none}
  .gd-lille .gd-ctrl{gap:5px}
  .gd-lille .gd-ctrl button{height:30px;min-width:30px;font-size:12.5px;padding:0 9px}
  /* The small card: "Gå selv rundt" as a round ✕ - the words don't fit beside the buttons. */
  .gd-lille .gd-ctrl .gd-stop{flex:none;width:30px;padding:0;background:#eef1f2;font-size:12px}
  .gd-lille .gd-stop-tekst{display:none}.gd-lille .gd-stop-x{display:inline}
  .gd-mellem .gd-stop,.gd-lille .gd-stop{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46%;font-size:12px}
}
/* iPad and other touch tablets: a little bigger card, finger-sized buttons, and "Gå selv rundt" never cut off. */
@media (min-width:761px){.gd-card{margin-bottom:env(safe-area-inset-bottom,0px)}}
@media (min-width:761px) and (hover:none) and (pointer:coarse){
  .gd-card{width:min(440px,calc(100% - 48px))}
  .gd-stor{width:min(500px,calc(100% - 48px))}
  .gd-ctrl{gap:8px}
  .gd-ctrl button{height:44px;min-width:44px}
  .gd-ctrl .gd-stop{flex:none;padding:0 6px}
  .gd-card p{font-size:16px}
}
@media (min-width:761px){
  .gd-lille{width:min(320px,calc(100% - 48px));padding:14px 16px 12px}.gd-lille h3{font-size:20px}.gd-lille p{font-size:14px}
  .gd-stor{width:min(460px,calc(100% - 48px))}.gd-stor h3{font-size:26px}.gd-stor p{font-size:16px}
  .gd-stor p.gd-txt{-webkit-line-clamp:4}.gd-lille p.gd-txt{-webkit-line-clamp:2}
}
`;
