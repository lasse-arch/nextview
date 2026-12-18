"use client";

import { TourLogo } from "./tour-logo";
import { useT } from "../tours/i18n-react";
import { useEffect, useRef, useState } from "react";
import { TourLink } from "./links";
import type { AvailableUnit } from "@/lib/availability/boxdepotet";
import type { DockIcon, TourConfig, TourPlace } from "../tours/types";
import { shownGuides, guideStops } from "../tours/places";
import { darker } from "../tours/contrast";

/*
 * Designs a tour can pick besides the classic ones (tile welcome, side menu):
 * the "cover" welcome - the place's own photo full-screen, its name big, and
 * its real spots to choose from - and the "dock" menu - a floating bar at the
 * bottom with what a guest actually came for (places, menu, book, order).
 */

const DOCK_ICONS: Record<DockIcon, string> = {
  places: '<path d="M6 19v-6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6M6 15h12M8 11V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v5"/>',
  menu: '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 8h6M8 12h6M8 16h4"/>',
  book: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M9 15l2 2 4-4"/>',
  order: '<path d="M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0"/>',
  map: '<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
};

function Icon({ name }: { name: DockIcon }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: DOCK_ICONS[name] }} />
  );
}

function PlaceCards({ places, current, onPick }: { places: TourPlace[]; current?: string | null; onPick: (p: TourPlace) => void }) {
  return (
    <div className="dz-places">
      {places.map((p, i) => (
        <button key={p.name} type="button" className={`dz-place ${p.name === current ? "nu" : ""}`} style={{ animationDelay: `${0.25 + i * 0.07}s` }} onClick={() => onPick(p)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.image} alt="" loading="lazy" />
          <span>
            {p.kicker && <i>{p.kicker}</i>}
            <b>{p.name}</b>
          </span>
        </button>
      ))}
    </div>
  );
}

const filmType = (src: string) => (/\.webm(\?|#|$)/i.test(src) ? "video/webm" : "video/mp4");

/**
 * A silent, looping film filling its box behind the welcome tiles (welcome.video)
 * - it fades in once it plays; visitors saving data get no film (the dark
 * background shows instead), and motion turned off hides it (CSS).
 */
/** The classes of tiles over a film: size and place on computers (wf-) and phones (wfm-). */
export function welcomeFilmClass(v: NonNullable<TourConfig["welcome"]>["video"]): string {
  if (!v?.src) return "";
  const size = v.size ?? "medium";
  return `wel-med-film wf-${size} wf-p-${v.place ?? "bottom"} wfm-${v.sizeMobile ?? size} wfm-p-${v.placeMobile ?? "bottom"}`;
}

/**
 * A silent background film that really starts: on an iPhone a film may only
 * start by itself when it is muted from the very start - and React sets
 * "muted" only after the page has loaded, so autoPlay alone worked now and
 * then. So it's muted here and started by hand - again when it's ready, and
 * when the visitor comes back to the page. Still not let start (power
 * saving): the photo behind it stays.
 */
function useSilentAutoplay(onPlaying: () => void, hold?: { current: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const playing = useRef(onPlaying);
  useEffect(() => {
    playing.current = onPlaying;
  });
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // Already playing before the page listened (autoplay can start while the page is still being set up).
    if (!v.paused && v.readyState > 2) playing.current();
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    const go = () => {
      if (hold?.current) return;
      if (v.paused && document.visibilityState === "visible") void v.play().catch(() => {});
    };
    go();
    v.addEventListener("canplay", go);
    v.addEventListener("loadeddata", go);
    document.addEventListener("visibilitychange", go);
    return () => {
      v.removeEventListener("canplay", go);
      v.removeEventListener("loadeddata", go);
      document.removeEventListener("visibilitychange", go);
    };
  }, [hold]);
  return ref;
}

/**
 * A film that can't keep up (an old computer or graphics card, or a slow line):
 * it stalls for more than a second, stops moving, or drops a quarter of its
 * frames. Checked while it plays; `onWeak` once.
 */
function watchFilm(v: HTMLVideoElement, onWeak: () => void): () => void {
  let done = false;
  let waitingSince = 0;
  let lastTime = -1;
  let stuck = 0;
  let base: { dropped: number; total: number } | null = null;
  const weak = () => {
    if (done) return;
    done = true;
    onWeak();
  };
  const onWaiting = () => {
    if (!waitingSince) waitingSince = performance.now();
  };
  const onPlaying = () => void (waitingSince = 0);
  v.addEventListener("waiting", onWaiting);
  v.addEventListener("stalled", onWaiting);
  v.addEventListener("playing", onPlaying);
  const timer = window.setInterval(() => {
    if (document.visibilityState !== "visible" || v.readyState === 0) return;
    // Waiting for data for over a second after it had started: the "2 seconds and stops".
    if (waitingSince && v.currentTime > 0 && performance.now() - waitingSince > 1200) return weak();
    if (v.paused) return;
    // Not moving although it plays.
    stuck = v.currentTime === lastTime ? stuck + 1 : 0;
    lastTime = v.currentTime;
    if (stuck >= 3) return weak();
    // Frames the computer couldn't draw in time (counted from the second second - the first can stutter anywhere).
    const q = v.getVideoPlaybackQuality?.();
    if (!q || v.currentTime < 1) return;
    if (!base) base = { dropped: q.droppedVideoFrames, total: q.totalVideoFrames };
    const total = q.totalVideoFrames - base.total;
    if (total >= 90 && (q.droppedVideoFrames - base.dropped) / total > 0.25) weak();
  }, 500);
  return () => {
    done = true;
    window.clearInterval(timer);
    v.removeEventListener("waiting", onWaiting);
    v.removeEventListener("stalled", onWaiting);
    v.removeEventListener("playing", onPlaying);
  };
}

/** Back to the film's first picture (just after 0, so every browser draws it). */
function toStart(v: HTMLVideoElement) {
  if (v.currentTime > 0.2) v.currentTime = 0.05;
}

/**
 * A silent background film (the cover's, or behind the welcome tiles). On a
 * computer that can't play it smoothly ("Let tilstand", or it stutters while
 * it plays) it shows the film's first picture instead, still, with a slow zoom
 * - never a film that runs two seconds and stops.
 */
function BgFilm({ film, className, lite, onWeak }: { film: { src: string; srcMobile?: string }; className: string; lite?: boolean; onWeak?: () => void }) {
  const [on, setOn] = useState(false);
  const [weak, setWeak] = useState(false);
  const still = Boolean(lite) || weak;
  const hold = useRef(still);
  /** Held from the start (Let tilstand known already): it never starts by itself. */
  const [heldAtStart] = useState(still);
  const video = useSilentAutoplay(() => setOn(true), hold);
  const weakRef = useRef(onWeak);
  useEffect(() => {
    weakRef.current = onWeak;
  });
  useEffect(() => {
    hold.current = still;
    const v = video.current;
    if (!v) return;
    if (!still) {
      return watchFilm(v, () => {
        setWeak(true);
        weakRef.current?.();
      });
    }
    // The first picture, held: shown as soon as it is there.
    v.pause();
    const show = () => {
      toStart(v);
      setOn(true);
    };
    if (v.readyState >= 2) show();
    else v.addEventListener("loadeddata", show, { once: true });
    toStart(v);
    return () => v.removeEventListener("loadeddata", show);
  }, [still, video]);
  return (
    <video
      className={`dz-film ${className} ${on ? "kører" : ""} ${still ? "dz-still" : ""}`}
      autoPlay={!heldAtStart}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden
      onPlaying={() => setOn(true)}
      ref={video}
    >
      {film.srcMobile && <source src={film.srcMobile} media="(max-width: 760px)" type={filmType(film.srcMobile)} />}
      <source src={film.src} type={filmType(film.src)} />
    </video>
  );
}

export function WelcomeFilm({ film, lite, onWeak }: { film: { src: string; srcMobile?: string }; lite?: boolean; onWeak?: () => void }) {
  const [saveData] = useState(() => typeof navigator !== "undefined" && Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData));
  if (saveData) return null;
  return <BgFilm film={film} className="wel-film" lite={lite} onWeak={onWeak} />;
}

/** The cover's buttons in their order (cover.buttons, else: into the tour, Vis mig rundt, the tour's own) - only those it has. */
export function coverButtons(C: NonNullable<TourConfig["cover"]>, guide: boolean): ("enter" | "guide" | "cta")[] {
  const order = C.buttons?.length ? C.buttons : (["enter", "guide", "cta"] as const);
  const all = [...new Set([...order, "enter", "guide", "cta"] as const)];
  return all.filter((b) => b !== "guide" || guide);
}

/** The cover welcome: the place's own photo (or film), its name, and where you'd like to sit. */
export function CoverWelcome({
  T,
  onEnter,
  onPlace,
  onGuide,
  onCta,
  waiting,
  instant,
  lite,
  onWeak,
}: {
  T: TourConfig;
  waiting?: boolean;
  /** "Let tilstand": the film's first picture instead of the film. */
  lite?: boolean;
  /** The film stutters here - the tour turns on Let tilstand. */
  onWeak?: () => void;
  /** Shown from the first picture - no fade in over what's behind. */
  instant?: boolean;
  onEnter: () => void;
  onPlace: (p: TourPlace) => void;
  onGuide?: () => void;
  onCta: (label: string, href: string) => void;
}) {
  const tr = useT();
  const C = T.cover!;
  const film = C.video?.src ? C.video : null;
  // No film for visitors saving data - the photo instead (motion turned off is handled in the CSS).
  const [saveData] = useState(() => typeof navigator !== "undefined" && Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData));
  return (
    <div className={`dz-cover ${C.logoBg ? `dz-logo-${C.logoBg}` : ""} ${instant ? "dz-cover-nu" : ""} ${film && !saveData ? "dz-cover-film" : ""} ${T.places?.length ? "" : "dz-cover-ene"}`} style={{ "--cover": `url(${C.image})`, "--cover-m": `url(${C.imageMobile ?? C.image})`, "--logo-plade": darker(T.colors.main, 0.62) } as React.CSSProperties}>
      {film && !saveData && (
        // Silent, looping, behind everything: it fades in over the photo once it actually plays.
        <BgFilm film={film} className="" lite={lite} onWeak={onWeak} />
      )}
      <div className="dz-cover-text">
        {C.logoBg === "light" || C.logoBg === "dark" ? (
          <span className="dz-cover-plade">
            <TourLogo T={T} spot="welcome" className="dz-cover-logo" />
          </span>
        ) : (
          <TourLogo T={T} spot="welcome" className="dz-cover-logo" />
        )}
        <div className="dz-kicker">{C.kicker}</div>
        <h1>{C.title}</h1>
        <p>{C.lead}</p>
        <div className="dz-cover-actions">
          {coverButtons(C, Boolean(onGuide)).map((b, i) => {
            const style = i === 0 ? "dz-gold" : "dz-line";
            if (b === "enter")
              return (
                <button key="enter" type="button" className={`dz-btn ${style} ${waiting ? "dz-venter" : ""}`} onClick={onEnter} disabled={waiting}>
                  {waiting ? "Åbner…" : C.enter} <span aria-hidden>{waiting ? "" : "→"}</span>
                </button>
              );
            if (b === "guide")
              return (
                <button key="guide" type="button" className={`dz-btn ${style}`} onClick={onGuide}>
                  ▶ {tr("Vis mig rundt")}
                </button>
              );
            return T.cta.map((c, j) => (
              <TourLink key={`cta-${c.label}`} className={`dz-btn ${i === 0 && j === 0 ? "dz-gold" : "dz-line"}`} href={c.href} label={c.label} onClick={() => onCta(c.label, c.href)}>
                {c.label}
              </TourLink>
            ));
          })}
        </div>
      </div>
      {T.places && T.places.length > 0 && (
        <div className="dz-cover-places">
          <div className="dz-kicker">{C.placesTitle}</div>
          <PlaceCards places={T.places} onPick={onPlace} />
        </div>
      )}
    </div>
  );
}

/** The dock menu: a floating bar at the bottom; "places" opens the photo cards above it. */
export function DockMenu({
  T,
  room,
  onPlace,
  onGuide,
  onItem,
}: {
  T: TourConfig;
  room: string | null;
  onGuide: () => void;
  onPlace: (p: TourPlace) => void;
  onItem: (label: string, href: string) => void;
}) {
  const tr = useT();
  const [sheet, setSheet] = useState(false);
  // The bar's buttons: the tour's own - or, when none are set up (the editor has no list for them), made from what the tour has.
  const dock: NonNullable<TourConfig["dock"]> = T.dock?.length
    ? T.dock
    : [
        ...(T.places?.length ? [{ label: T.cover?.placesTitle || tr("Steder"), icon: "places" as const, go: "places" as const }] : []),
        ...(shownGuides(T).some((g) => guideStops(T, g.id).length) ? [{ label: tr("Vis mig rundt"), icon: "play" as const, go: "guide" as const }] : []),
        ...T.cta
          .filter((c) => c.primary)
          .slice(0, 1)
          .map((c) => ({ label: c.label, icon: "book" as const, go: { href: c.href }, primary: true })),
      ];
  const primary = dock.find((d) => d.primary && typeof d.go !== "string");
  const atPlace = room && T.places?.some((p) => p.name === room);
  // The bar's real height (a long label can take two lines on a phone) - cards and sheets keep above it (--dock-h).
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = bar.current;
    const root = el?.closest<HTMLElement>(".hv");
    if (!el || !root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => root.style.setProperty("--dock-h", `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--dock-h");
    };
  }, []);
  return (
    <>
      {sheet && T.places && (
        <div className="dz-sheet">
          <div className="dz-sheet-head">
            <span className="dz-kicker">{T.cover?.placesTitle ?? tr("Steder")}</span>
            <button type="button" aria-label={tr("Luk")} onClick={() => setSheet(false)}>
              ×
            </button>
          </div>
          <PlaceCards
            places={T.places}
            current={room}
            onPick={(p) => {
              setSheet(false);
              onPlace(p);
            }}
          />
        </div>
      )}
      {!sheet && atPlace && primary && typeof primary.go !== "string" && (
        <TourLink className="dz-here" href={primary.go.href} label={primary.label} onClick={() => onItem(`${primary.label} (${room})`, (primary.go as { href: string }).href)}>
          <span>{room}</span>
          <b>{primary.label} her →</b>
        </TourLink>
      )}
      <nav ref={bar} className="dz-dock">
        {dock.map((d) =>
          d.go === "guide" ? (
            <button key={d.label} type="button" onClick={onGuide}>
              <Icon name={d.icon} />
              <span>{d.label}</span>
            </button>
          ) : d.go === "places" ? (
            <button key={d.label} type="button" className={sheet ? "aaben" : ""} onClick={() => setSheet((s) => !s)}>
              <Icon name={d.icon} />
              <span>{d.label}</span>
            </button>
          ) : (
            <TourLink key={d.label} className={d.primary ? "dz-primary" : ""} href={d.go.href} label={d.label} onClick={() => onItem(d.label, (d.go as { href: string }).href)}>
              <Icon name={d.icon} />
              <span>{d.label}</span>
            </TourLink>
          )
        )}
      </nav>
    </>
  );
}

/**
 * The room picker: the menu's groups on one row (e.g. the sizes), the chosen
 * group's rooms on the next (e.g. empty / with boxes) - for comparing rooms
 * side by side without walking. Starts on the room the tour starts in.
 */
export function PickerMenu({
  T,
  units = [],
  onGo,
  onCta,
}: {
  T: TourConfig;
  units?: AvailableUnit[];
  onGo: (name: string, group: string, href: string) => void;
  onCta: (label: string, href: string) => void;
}) {
  const tr = useT();
  const groups = T.menu.filter((m): m is { title: string; items: [string, string][] } => "items" in m);
  const startSs = new URL(T.start).searchParams.get("ss");
  const ssOf = (href: string) => new URL(href).searchParams.get("ss");
  const first = groups.flatMap((g) => g.items.map((i) => [g.title, i[0]] as const)).find(([g, n]) => ssOf(groups.find((x) => x.title === g)!.items.find((i) => i[0] === n)![1]) === startSs);
  const [group, setGroup] = useState(first?.[0] ?? groups[0]?.title);
  const [item, setItem] = useState<string | null>(first?.[1] ?? null);
  const current = groups.find((g) => g.title === group);
  const cta = T.cta.find((c) => c.primary);
  const [showFree, setShowFree] = useState(false);
  const [open, setOpen] = useState(true);
  /** The live available rooms that fit a group's size range - available now first, then by price. */
  const freeIn = (title: string) => {
    const r = T.availability?.ranges[title];
    if (!r) return [];
    return units
      .filter((u) => u.m3 >= r[0] && u.m3 < r[1])
      .sort((a, b) => Number(a.from != null) - Number(b.from != null) || a.price - b.price);
  };
  const free = group ? freeIn(group) : [];
  const kr = (n: number) => n.toLocaleString("da-DK");
  function pick(g: string, name: string, href: string) {
    setGroup(g);
    setItem(name);
    onGo(name, g, href);
  }
  if (!open) {
    return (
      <button type="button" className="pk-mini" onClick={() => setOpen(true)}>
        <span>{group?.replace(/^[^:]*:\s*/, "")}</span>
        {item && <span className="pk-mini-item">{item}</span>}
        <b>{tr("Skift rum ▴")}</b>
      </button>
    );
  }
  return (
    <div className={`pk ${T.design?.pickerSize === "compact" ? "pk-kompakt" : T.design?.pickerSize === "wide" ? "pk-kompakt pk-aflang" : ""}`}>
      <button type="button" className="pk-luk" aria-label={tr("Skjul rumvælgeren")} onClick={() => (setOpen(false), setShowFree(false))}>
        ▾
      </button>
      {showFree && free.length > 0 && (
        <div className="pk-free">
          {free.map((u) => (
            <div key={u.no} className="pk-unit">
              <b>#{u.no}</b>
              <span>{u.m3.toLocaleString("da-DK")} m³</span>
              <span className={u.from ? "" : "nu"}>{u.from ? tr("Ledig fra {dato}", { dato: u.from.slice(0, 5).replace("-", "/") }) : tr("Ledig nu")}</span>
              <span className="pk-pris">{kr(u.price)} kr./md.</span>
              <TourLink className="pk-book" href={u.bookUrl} label={tr("Book #{nr}", { nr: u.no })} onClick={() => onCta(`Book #${u.no}`, u.bookUrl)}>
                Book
              </TourLink>
            </div>
          ))}
        </div>
      )}
      {T.availability && group && (
        <button type="button" className={`pk-ledige ${showFree ? "aaben" : ""}`} onClick={() => setShowFree((v) => !v)} disabled={!free.length}>
          {free.length
            ? tr("{antal} ledige i denne størrelse, fra {pris} kr./md.", { antal: free.length, pris: kr(Math.min(...free.map((u) => u.price))) })
            : tr("Ingen ledige i denne størrelse lige nu")}
          {free.length > 0 && <i>{showFree ? "▾" : "▴"}</i>}
        </button>
      )}
      <div className="pk-row pk-groups">
        {groups.map((g) => (
          <button
            key={g.title}
            type="button"
            className={g.title === group ? "nu" : ""}
            onClick={() => {
              // A new size opens in the room chosen in the editor (e.g. "Tomt"), else its first - never in whatever kind was open before.
              const first = g.items.find((i) => i[0] === T.design?.first) ?? g.items[0];
              pick(g.title, first[0], first[1]);
            }}
          >
            {g.title.replace(/^[^:]*:\s*/, "")}
            {T.availability && <span className={`pk-badge ${freeIn(g.title).length ? "" : "tom"}`}>{freeIn(g.title).length}</span>}
          </button>
        ))}
      </div>
      {current && (
        <div className="pk-foot">
          <div className="pk-row pk-items">
            {current.items.map(([name, href]) => (
              <button key={name} type="button" className={name === item ? "nu" : ""} onClick={() => pick(current.title, name, href)}>
                {name}
              </button>
            ))}
          </div>
          {cta && (
            <TourLink className="pk-cta" href={cta.href} label={cta.label} onClick={() => onCta(cta.label, cta.href)}>
              {cta.label}
            </TourLink>
          )}
        </div>
      )}
    </div>
  );
}

export const DESIGNS_CSS = `
/* ---- Room picker ---- */
.pk{position:absolute;left:50%;bottom:18px;translate:-50% 0;z-index:9;display:flex;flex-direction:column;gap:8px;max-width:calc(100% - 24px);padding:10px;border-radius:22px;background:rgba(255,255,255,.94);box-shadow:0 14px 40px rgba(0,0,0,.3);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);animation:hvUp .5s cubic-bezier(.2,.7,.2,1) both}
.pk-row{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
.pk-row::-webkit-scrollbar{display:none}
.pk-row button{flex:none;border:0;border-radius:999px;padding:9px 16px;font:inherit;font-weight:700;font-size:14px;cursor:pointer;background:#eef1f2;color:var(--c-main);transition:background .15s,color .15s}
.pk-groups button{font-size:16px;font-weight:800;padding:10px 18px}
.pk-items{flex-wrap:wrap;max-width:720px}
/* The kinds of room and the main button: one line on a computer (the button at the end). */
.pk-foot{display:flex;align-items:center;gap:6px}
.pk-foot .pk-items{flex:1;min-width:0}
.pk-luk{position:absolute;top:-14px;right:14px;width:30px;height:30px;border:0;border-radius:50%;background:#fff;color:var(--c-main);font-size:14px;font-weight:800;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.25)}
.pk-mini{position:absolute;left:50%;bottom:18px;translate:-50% 0;z-index:9;display:flex;align-items:center;gap:10px;border:0;border-radius:999px;padding:8px 8px 8px 18px;background:rgba(255,255,255,.95);color:var(--c-main);font:inherit;font-weight:800;font-size:15px;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.3);white-space:nowrap;animation:hvUp .35s ease both}
.pk-mini-item{font-weight:600;color:#56636a}
.pk-mini b{padding:8px 14px;border-radius:999px;background:var(--c-accent);color:var(--c-on-accent,#fff);font-size:13px}
.pk-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;margin-left:7px;padding:0 6px;border-radius:999px;background:var(--c-accent);color:var(--c-on-accent,#fff);font-size:11px;font-weight:800;vertical-align:2px}
.pk-groups button.nu .pk-badge{background:#fff;color:var(--c-main)}
.pk-badge.tom{background:#c9cfd2}
.pk-ledige{display:flex;align-items:center;justify-content:space-between;gap:10px;border:0;border-radius:12px;padding:10px 14px;background:color-mix(in srgb,var(--c-accent) 12%,#fff);color:var(--c-accent-dark);font:inherit;font-weight:800;font-size:14px;cursor:pointer;text-align:left}
.pk-ledige:disabled{background:#f1f2f3;color:#7b878c;cursor:default}
.pk-free{display:flex;flex-direction:column;gap:6px;max-height:min(46vh,360px);overflow-y:auto;padding:2px}
.pk-unit{display:grid;grid-template-columns:auto 1fr auto auto auto;align-items:center;gap:12px;padding:9px 10px 9px 14px;border-radius:12px;background:#f6f7f7;font-size:14px;color:#3d4a50}
.pk-unit b{color:var(--c-main);font-size:15px}
.pk-unit .nu{color:var(--c-accent-dark);font-weight:800}
.pk-pris{font-weight:800;color:var(--c-main);white-space:nowrap}
.pk-book{border-radius:999px;padding:7px 14px;background:var(--c-accent);color:var(--c-on-accent,#fff);font-weight:800;font-size:13px;text-decoration:none}
.pk-row button.nu{background:var(--c-main);color:#fff}
.pk-items button.nu{background:var(--c-accent);color:var(--c-on-accent,#fff)}
.pk-cta{flex:none;margin-left:auto;border-radius:999px;padding:9px 16px;background:var(--c-accent);color:var(--c-on-accent,#fff);font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap}
.hv:has(.pk) .hv-room,.hv:has(.pk-mini) .hv-room{display:none} /* the picker already shows where you are */
/* Kompakt: smaller buttons and text - the same layout, less of the tour covered. */
.pk-kompakt{gap:5px;padding:7px;border-radius:18px}
.pk-kompakt .pk-row button{padding:6px 12px;font-size:13px}
.pk-kompakt .pk-groups button{padding:7px 13px;font-size:14px}
.pk-kompakt .pk-badge{min-width:17px;height:17px;font-size:10px;margin-left:5px}
.pk-kompakt .pk-ledige{padding:6px 11px;font-size:12.5px;border-radius:10px}
.pk-kompakt .pk-cta{padding:7px 13px;font-size:13px}
.pk-kompakt .pk-luk{width:26px;height:26px;top:-12px;font-size:12px}
/* Aflang (a computer): one low line - the sizes, the kinds and the main button side by side; the free rooms open above it. */
@media (min-width:761px){
  .pk-aflang{flex-direction:row;align-items:center;gap:8px;padding:6px 8px;border-radius:999px;width:max-content;max-width:calc(100% - 24px)}
  .pk-aflang .pk-groups{flex:0 1 auto;min-width:0}
  .pk-aflang .pk-foot{flex:0 1 auto;min-width:0}
  .pk-aflang .pk-items{flex-wrap:nowrap;padding-left:8px;border-left:1px solid #e3e7e8}
  .pk-aflang .pk-ledige{flex:none;order:3;border-radius:999px;white-space:nowrap}
  .pk-aflang .pk-free{position:absolute;left:0;right:0;bottom:calc(100% + 8px);padding:8px;border-radius:16px;background:rgba(255,255,255,.97);box-shadow:0 14px 40px rgba(0,0,0,.3)}
  .pk-aflang .pk-luk{top:50%;right:-12px;translate:0 -50%}
}
@media (max-width:760px){
  .pk{left:8px;right:8px;translate:none;max-width:none;bottom:calc(8px + env(safe-area-inset-bottom,0px));border-radius:18px;padding:8px}
  .pk-mini{bottom:calc(10px + env(safe-area-inset-bottom,0px));max-width:calc(100% - 20px)}
  .pk-groups button{font-size:15px;padding:9px 14px}
  .pk-row button{font-size:13px;padding:8px 13px}
  .pk-cta{margin-left:0}
  /* On a phone: the kinds in one line to swipe (as the sizes), the main button on its own line underneath - never mixed up with a kind. */
  .pk-foot{flex-direction:column;align-items:stretch;gap:8px}
  .pk-items{flex-wrap:nowrap;max-width:none}
  .pk-items button{white-space:nowrap}
  .pk-items button.nu{background:color-mix(in srgb,var(--c-accent) 16%,#fff);color:var(--c-main);box-shadow:inset 0 0 0 2px var(--c-accent)}
  .pk-foot .pk-cta{display:block;text-align:center;padding:11px 16px;font-size:15px}
  .pk-unit{grid-template-columns:auto 1fr auto;gap:4px 10px;font-size:13px}
  .pk-unit .pk-pris{grid-column:2}
  .pk-unit .pk-book{grid-column:3;grid-row:1 / span 2}
}
.dz-kicker{font-size:11px;font-weight:600;letter-spacing:.22em;text-transform:uppercase;color:var(--c-accent)}
.hv h1,.dz-cover h1{font-family:var(--font-heading)}
/* ---- Cover welcome ---- */
.dz-cover{position:absolute;inset:0;z-index:12;display:flex;flex-direction:column;justify-content:space-between;padding:calc(56px + env(safe-area-inset-top,0px)) 64px 40px;background:linear-gradient(100deg,rgba(12,9,6,.92) 0%,rgba(12,9,6,.72) 38%,rgba(12,9,6,.12) 70%),var(--cover) center/cover;color:#f6efe2;animation:hvFade .6s ease;overflow-y:auto}
.dz-cover.ude{opacity:0;pointer-events:none;transition:opacity .6s}
.dz-cover-nu{animation:none}
.dz-cover-film{isolation:isolate}
.dz-film{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2;opacity:0;transition:opacity .8s ease;pointer-events:none}
.dz-film.kører{opacity:1}
.dz-cover-film::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(100deg,rgba(12,9,6,.82) 0%,rgba(12,9,6,.55) 38%,rgba(12,9,6,.05) 70%),linear-gradient(180deg,rgba(12,9,6,0) 55%,rgba(12,9,6,.6))}
/* Let tilstand: the film's first picture, held, drifting slowly closer. */
.dz-film.dz-still{animation:dzStill 28s ease-in-out infinite alternate;will-change:transform}
@keyframes dzStill{from{transform:scale(1)}to{transform:scale(1.07)}}
@media (prefers-reduced-motion:reduce){.dz-film:not(.dz-still){display:none}.dz-film.dz-still{animation:none}}
/* A low frame (the tour in a box on a website, ~420 px): smaller, the text cut short - the buttons always in view. */
@media (max-width:760px) and (max-height:600px){
  .dz-cover{padding:16px 16px 14px;overflow-y:auto}
  .dz-cover-logo{width:64px;margin-bottom:8px}
  .dz-cover h1{font-size:clamp(22px,7.5vw,30px);margin:6px 0 8px}
  .dz-cover p{font-size:13.5px;line-height:1.45;margin-bottom:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .dz-cover-actions{gap:7px}
  .dz-btn{padding:10px 16px;font-size:14px}
}
@media (max-width:760px) and (max-height:460px){
  .dz-cover-logo{width:52px;margin-bottom:4px}
  .dz-cover p{-webkit-line-clamp:2}
  /* Only the main ways in - the tour's own buttons are in its menu too. */
  .dz-cover-actions>.dz-line:nth-child(n+3){display:none}
}
/* ---- Tiles over a film (welcome.video): the film covers the tour, a dark veil keeps the text readable ---- */
.wel-med-film{isolation:isolate;background:#0d1b20 !important;backdrop-filter:none !important;-webkit-backdrop-filter:none !important}
.wel-med-film::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(180deg,rgba(8,14,17,0) 30%,rgba(8,14,17,.6))}
.wel-film{position:fixed}
/* The tiles over a film: smaller than over the tour, where they don't cover what matters in it - size and place chosen per device in the editor. */
.hv-wel.wel-med-film,.sp-wel.wel-med-film{align-items:flex-end;justify-content:center}
@media (min-width:761px){
  .hv-wel.wel-med-film,.sp-wel.wel-med-film{padding:24px 24px calc(28px + env(safe-area-inset-bottom,0px))}
  .wf-p-top::before{background:linear-gradient(0deg,rgba(8,14,17,0) 30%,rgba(8,14,17,.6))!important}
  .wf-p-center::before{background:rgba(8,14,17,.3)!important}
  .hv-wel.wf-p-center,.sp-wel.wf-p-center{align-items:center}
  .hv-wel.wf-p-top,.sp-wel.wf-p-top{align-items:flex-start;padding-top:calc(72px + env(safe-area-inset-top,0px))}
  .hv-wel.wf-p-bottom-left,.sp-wel.wf-p-bottom-left{justify-content:flex-start}
  .hv-wel.wf-p-bottom-right,.sp-wel.wf-p-bottom-right{justify-content:flex-end}
  .wel-med-film .hv-wel-grid{max-width:820px}
  .wf-p-bottom-left .hv-wel-grid,.wf-p-bottom-right .hv-wel-grid{max-width:700px}
  .wf-small .hv-wel-grid{zoom:.6}.wf-medium .hv-wel-grid{zoom:.74}.wf-large .hv-wel-grid{zoom:.9}
  .wf-small .sp-wel-card{zoom:.68}.wf-medium .sp-wel-card{zoom:.8}.wf-large .sp-wel-card{zoom:.92}
}
@media (max-width:760px){
  .hv-wel.wel-med-film,.sp-wel.wel-med-film{padding:12px 12px calc(16px + env(safe-area-inset-bottom,0px))}
  .wfm-p-top::before{background:linear-gradient(0deg,rgba(8,14,17,0) 30%,rgba(8,14,17,.6))!important}
  .wfm-p-center::before{background:rgba(8,14,17,.3)!important}
  .hv-wel.wfm-p-center,.sp-wel.wfm-p-center{align-items:center}
  .hv-wel.wfm-p-top,.sp-wel.wfm-p-top{align-items:flex-start;padding-top:calc(64px + env(safe-area-inset-top,0px))}
  .wfm-small .hv-wel-grid{zoom:.64}.wfm-medium .hv-wel-grid{zoom:.76}.wfm-large .hv-wel-grid{zoom:.88}
  .wfm-small .sp-wel-card{zoom:.7}.wfm-medium .sp-wel-card{zoom:.8}.wfm-large .sp-wel-card{zoom:.9}
}
.dz-cover-text{max-width:520px;animation:hvUp .8s cubic-bezier(.2,.7,.2,1) both}
.dz-cover-logo{width:150px;height:auto;margin-bottom:28px;filter:drop-shadow(0 4px 16px rgba(0,0,0,.5))}
/* The logo on a plate (cover.logoBg): the plate grows round the logo, which keeps its size. */
.dz-cover-plade{display:block;width:fit-content;padding:10px 14px;border-radius:12px;margin-bottom:24px;box-shadow:0 6px 18px rgba(0,0,0,.3)}
.dz-cover-plade .dz-cover-logo{display:block;margin:0!important;filter:none}
.dz-logo-light .dz-cover-plade{background:#fff}
.dz-logo-dark .dz-cover-plade{background:var(--logo-plade)}
.dz-logo-dark .dz-cover-plade .dz-cover-logo{filter:brightness(0) invert(1)}
@media (max-width:760px) and (max-height:600px){.dz-cover-plade{padding:6px 9px;margin-bottom:8px;border-radius:9px}}
.dz-logo-white .dz-cover-logo{filter:brightness(0) invert(1) drop-shadow(0 3px 10px rgba(0,0,0,.5))}
.dz-cover h1{margin:12px 0 14px;font-size:68px;line-height:.98;font-weight:500;letter-spacing:-.01em;color:#fff}
.dz-cover p{margin:0 0 28px;font-size:17px;line-height:1.6;color:rgba(246,239,226,.82);max-width:440px}
.dz-cover-actions{display:flex;flex-wrap:wrap;gap:10px}
.dz-btn{display:inline-flex;align-items:center;gap:10px;border-radius:999px;padding:14px 24px;font:inherit;font-size:15px;font-weight:600;letter-spacing:.02em;cursor:pointer;text-decoration:none;transition:transform .15s,background .15s}
.dz-btn:hover{transform:translateY(-2px)}
.dz-gold{border:0;background:var(--c-accent);color:#1a1209;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.dz-gold:hover{background:var(--c-accent-dark)}
.dz-venter{cursor:progress;animation:dzVent 1.2s ease-in-out infinite}
@keyframes dzVent{50%{opacity:.7}}
.dz-line{border:1px solid rgba(246,239,226,.45);background:rgba(0,0,0,.18);color:#f6efe2;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.dz-line:hover{border-color:var(--c-accent);color:var(--c-accent)}
.dz-cover-places{align-self:flex-end;max-width:100%;display:flex;flex-direction:column;gap:12px}
.dz-places{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none;padding:4px 2px 6px}
.dz-places::-webkit-scrollbar{display:none}
.dz-place{position:relative;flex:none;width:190px;height:136px;border:0;border-radius:16px;overflow:hidden;padding:0;cursor:pointer;background:#000;box-shadow:0 10px 26px rgba(0,0,0,.4);animation:hvUp .6s cubic-bezier(.2,.7,.2,1) both;transition:transform .2s}
.dz-place:hover{transform:translateY(-4px)}
.dz-place img{width:100%;height:100%;object-fit:cover;transition:transform .6s}
.dz-place:hover img{transform:scale(1.06)}
.dz-place span{position:absolute;inset:auto 0 0 0;display:flex;flex-direction:column;align-items:flex-start;padding:22px 12px 10px;background:linear-gradient(transparent,rgba(0,0,0,.78));text-align:left}
.dz-place i{font-style:normal;font-size:9.5px;letter-spacing:.18em;text-transform:uppercase;color:var(--c-accent)}
.dz-place b{font-family:var(--font-heading);font-size:19px;font-weight:600;color:#fff;line-height:1.1}
.dz-place.nu{outline:2px solid var(--c-accent);outline-offset:-2px}
/* ---- Dock menu ---- */
.dz-dock{position:absolute;left:50%;bottom:18px;translate:-50% 0;z-index:9;display:flex;gap:4px;padding:6px;border-radius:22px;background:rgba(16,12,8,.8);border:1px solid rgba(224,185,110,.28);box-shadow:0 14px 40px rgba(0,0,0,.4);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);animation:hvUp .5s cubic-bezier(.2,.7,.2,1) both}
.dz-dock>*{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:76px;padding:9px 12px 7px;border:0;border-radius:16px;background:none;color:#f1e7d3;font:inherit;font-size:11.5px;font-weight:600;letter-spacing:.03em;text-decoration:none;cursor:pointer;transition:background .15s,color .15s}
.dz-dock>* svg{width:22px;height:22px}
.dz-dock>*:hover,.dz-dock>.aaben{background:rgba(255,255,255,.08);color:var(--c-accent)}
.dz-dock>.dz-primary{background:var(--c-accent);color:#1a1209}
.dz-dock>.dz-primary:hover{background:var(--c-accent-dark);color:#1a1209}
.dz-sheet{position:absolute;left:50%;bottom:104px;translate:-50% 0;z-index:9;width:min(1040px,calc(100vw - 32px));padding:14px 16px 12px;border-radius:22px;background:rgba(16,12,8,.82);border:1px solid rgba(224,185,110,.22);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);animation:hvUp .35s cubic-bezier(.2,.7,.2,1) both}
.dz-sheet-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.dz-sheet-head button{border:0;background:rgba(255,255,255,.1);color:#fff;width:30px;height:30px;border-radius:50%;font-size:18px;cursor:pointer}
.dz-here{position:absolute;left:50%;bottom:104px;translate:-50% 0;z-index:8;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 18px;border-radius:999px;background:rgba(16,12,8,.8);color:#f1e7d3;text-decoration:none;font-size:14px;white-space:nowrap;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:hvUp .4s ease both}
.dz-here span{font-family:var(--font-heading);font-size:18px;font-weight:600}
.dz-here b{padding:7px 14px;border-radius:999px;background:var(--c-accent);color:#1a1209;font-size:13px}
.hv-dock .hv-room{display:none}
/* Place cards and "Din plads venter" stand above the bar, never on it. */
.hv-dock .pc{bottom:calc(var(--dock-h,70px) + 30px)}
.hv-dock .hv-dev{bottom:auto;top:calc(12px + env(safe-area-inset-top,0px));right:12px}
@media (max-width:760px){
  .dz-cover{padding:calc(28px + env(safe-area-inset-top,0px)) 20px calc(18px + env(safe-area-inset-bottom,0px));background:linear-gradient(rgba(12,9,6,.55),rgba(12,9,6,.86) 55%,rgba(12,9,6,.95)),var(--cover-m) center/cover}
  .dz-cover-film::before{background:linear-gradient(rgba(12,9,6,.62),rgba(12,9,6,.25) 42%,rgba(12,9,6,.82) 70%,rgba(12,9,6,.94))}
  .dz-cover-logo{width:96px;margin-bottom:14px}
  .dz-cover h1{font-size:42px}
  .dz-cover p{font-size:15px;margin-bottom:18px}
  .dz-cover-actions{flex-direction:column;align-items:stretch}
  .dz-btn{justify-content:center;padding:13px 18px}
  .dz-cover-places{align-self:stretch;margin:22px -20px 0}
  .dz-cover-places .dz-kicker{padding:0 20px}
  /* No place cards under it: the text sits at the bottom of the picture (as on a cover) - not at the top with an empty half below. */
  .dz-cover-ene{justify-content:flex-end}
  .dz-places{padding:4px 20px 6px}
  .dz-place{width:150px;height:112px}
  .dz-dock{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));translate:none;justify-content:space-between}
  /* A long label ("Book en smagning") breaks onto two lines in its own button - never out over the edge. */
  .dz-dock>*{min-width:0;flex:1;padding:8px 3px 6px;font-size:10.5px;line-height:1.15;text-align:center;white-space:normal;overflow-wrap:break-word;hyphens:manual}
  .dz-sheet,.dz-here,.hv-dock .pc{bottom:calc(var(--dock-h,70px) + 24px + env(safe-area-inset-bottom,0px))}
}
`;
