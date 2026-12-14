"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import "pannellum/build/pannellum.css";
import { registerTourFile, uploadTourFile } from "@/lib/actions/tour-files";
import { IMAGE_HREF, PANO_HFOV, panoHfov } from "../../tours/places";
import type { PanoCover, TourConfig } from "../../tours/types";
import { fitPano } from "../../tours/pano-cover";

/* The editor's building blocks - Apple-style fields, switches and groups. */

export const input =
  "w-full rounded-[10px] border-0 bg-[#f2f2f7] px-3 py-2 text-[15px] text-[#1d1d1f] placeholder:text-[#8e8e93] transition focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]";
export const label = "block text-[13px] font-medium text-[#6e6e73]";

export function Icon({ d, className = "h-[18px] w-[18px]" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} dangerouslySetInnerHTML={{ __html: d }} />;
}

/** A white, rounded group of settings - like a section in the iPhone's Settings. */
export function Group({ title, children, more }: { title?: string; children: React.ReactNode; /** Finer settings behind a ⚙ - the standard works without them. */ more?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      {(title || more) && (
        <div className="mb-1.5 flex items-center justify-between px-1">
          <h3 className="text-[13px] font-medium uppercase tracking-wide text-[#6e6e73]">{title}</h3>
          {more && <GearButton open={open} onClick={() => setOpen(!open)} />}
        </div>
      )}
      <div className="space-y-4 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">
        {children}
        {more && open && <div className="space-y-4 border-t border-black/[.06] pt-4">{more}</div>}
      </div>
    </section>
  );
}

export const GEAR =
  '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';

/** The ⚙ that shows (or hides) a thing's finer settings. A dot on it: something there isn't standard. */
export function GearButton({ open, onClick, changed, title = "Flere indstillinger" }: { open: boolean; onClick: () => void; changed?: boolean; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-expanded={open}
      className={`relative shrink-0 rounded-lg p-1.5 transition ${open ? "bg-[#0071e3]/10 text-[#0071e3]" : "text-[#8e8e93] hover:bg-black/[.04] hover:text-[#1d1d1f]"}`}
    >
      <Icon d={GEAR} className="h-[16px] w-[16px]" />
      {changed && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#ff9500]" />}
    </button>
  );
}

export function Field({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className={label}>{title}</span>
      {children}
      {hint && <p className="text-[12px] leading-snug text-[#8e8e93]">{hint}</p>}
    </div>
  );
}

/** An iOS-style switch with its label on the left. */
export function Toggle({ on, onChange, title, hint }: { on: boolean; onChange: (on: boolean) => void; title: string; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>
        <span className="block text-[15px] text-[#1d1d1f]">{title}</span>
        {hint && <span className="block text-[12px] leading-snug text-[#8e8e93]">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={() => onChange(!on)}
        className={`relative h-[31px] w-[51px] flex-none rounded-full transition-colors duration-200 ${on ? "bg-[#34c759]" : "bg-[#e9e9eb]"}`}
      >
        <span className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15),0_1px_1px_rgba(0,0,0,.16)] transition-all duration-200 ${on ? "left-[22px]" : "left-[2px]"}`} />
      </button>
    </div>
  );
}

/** A segmented control. */
export function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  // Many or long choices don't fit one row in the editor's column: two per row then, never a word broken over two lines.
  const crowded = options.length > 3 && options.reduce((n, [, t]) => n + t.length, 0) > 24;
  return (
    <div className={`${crowded ? "grid grid-cols-2 gap-[2px]" : "flex"} rounded-[9px] bg-[#e9e9eb] p-[2px]`}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`flex-1 whitespace-nowrap rounded-[7px] px-2.5 py-[5px] text-[13px] font-medium transition ${v === value ? "bg-white text-[#1d1d1f] shadow-[0_3px_8px_rgba(0,0,0,.12),0_3px_1px_rgba(0,0,0,.04)]" : "text-[#1d1d1f]/70 hover:text-[#1d1d1f]"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}


/** The live preview, as the editors use it: where it stands, a photo of what it shows, and showing a place. */
export type PreviewApi = {
  view: () => Promise<{ href?: string; room?: string | null; position?: { x: number; y: number; z: number }; error?: string }>;
  shot: () => Promise<{ image?: string; error?: string }>;
  /** Visits every story room in the preview and saves its picture; `progress` hears "3/8: Spisesalen". */
  /** `which`: "missing" (the rooms without a picture - the default), "all", or "room:<name>". */
  storyPictures: (progress: (text: string) => void, which?: string) => Promise<{ done?: boolean; taken?: number; error?: string }>;
  /** Flies to up to 6 of a guide's stops (null = the main "Vis mig rundt") and returns a photo of each, as JPEG data URLs. */
  guidePictures: (progress: (text: string) => void, guide: string | null) => Promise<{ images?: string[]; error?: string }>;
  /** Flies to a place (a tile's) and returns one photo of its view, or three (turned to each side too), as JPEG data URLs. */
  placePictures: (progress: (text: string) => void, href: string, title: string, count: 1 | 3) => Promise<{ images?: string[]; error?: string }>;
  /** Waits for a click in the preview: the spot in the room (for a tag), the scan point and the room. */
  pick: () => Promise<{ position?: { x: number; y: number; z: number }; normal?: { x: number; y: number; z: number }; ss?: number | null; room?: string | null; error?: string }>;
  go: (name: string, href: string) => void;
  /** Shows the menu as it looks now - past the front page / welcome (when a menu design is picked). */
  showMenu: () => void;
  /** The 360° picture open in the preview: its direction, zoom (view width) and whether the preview is a phone. */
  /** The device the preview is set to (Computer / Mobil over it). */
  device: () => "computer" | "mobil";
  panoView: () => Promise<{ yaw?: number; pitch?: number; hfov?: number; phone?: boolean; image?: string; error?: string }>;
  /** Where the drone picture in the preview looks, and whether the preview is a phone. */
  droneView: () => Promise<{ yaw?: number; pitch?: number; hfov?: number; vfov?: number; phone?: boolean; error?: string }>;
  /** "Vælg sted": waits for a tap on the drone picture (or the 360° picture open on it) and gives where it was. */
  dronePick: () => Promise<{ yaw?: number; pitch?: number; error?: string }>;
};

/** The scan point number (ss) of a link to a place in the tour. */
export const ssOfHref = (href: string) => {
  const ss = Number(new URLSearchParams(href.split("?")[1] ?? "").get("ss"));
  return Number.isFinite(ss) && ss > 0 ? ss : null;
};

/** Where the editor's uploads go: the tour, and whether Vercel Blob is set up (big files, videos). */
export const FilesContext = createContext<{ slug: string; blob: boolean }>({ slug: "", blob: false });
/** Hand a question to nextviewAI from anywhere in the editor (with pictures, e.g. a photo of the preview) - it opens the chat and sends it. */
export const AskAiContext = createContext<((request: string, images?: string[]) => void) | null>(null);

/** Uploads a file for the tour and returns its address - straight to Vercel Blob when it's there, otherwise via Arpo (max 4 MB). */
export async function uploadToTour(slug: string, file: File, blob: boolean): Promise<string> {
  if (blob) {
    const { upload } = await import("@vercel/blob/client");
    const result = await upload(`tours/${slug}/${file.name}`, file, { access: "public", handleUploadUrl: "/api/tour-files/upload", contentType: file.type });
    await registerTourFile(slug, { url: result.url, name: file.name, contentType: file.type, size: file.size });
    return result.url;
  }
  const form = new FormData();
  form.set("file", file);
  const r = await uploadTourFile(slug, form);
  if (!r.ok) throw new Error(r.error);
  return r.url;
}

/**
 * A photo made light before it goes up: at most `max` px on its longest side,
 * as a JPEG of good quality - a phone's 5 MB picture becomes ~250 KB and loads
 * at once in the tour. GIFs, SVGs and small files are left as they are.
 */
export async function shrinkPhoto(file: File, max = 1600): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || typeof createImageBitmap === "undefined") return file;
  try {
    const bmp = await createImageBitmap(file);
    // A 360° photo (twice as wide as high) keeps its pixels - shrunk, it's blurred in the tour. Up to 8192 px across.
    if (Math.abs(bmp.width / bmp.height - 2) < 0.05) max = Math.max(max, 8192);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 450_000) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.84));
    if (!out || out.size >= file.size) return file;
    return new File([out], file.name.replace(/\.[a-z0-9]+$/i, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** A button that picks a file and uploads it - or takes one dragged onto it (from the desktop or a folder). */
export function UploadButton({
  accept,
  onDone,
  onMany,
  label = "Upload",
  className,
  shrink,
  film,
}: {
  accept: string;
  onDone?: (url: string) => void;
  /** Several files at once (picked or dropped together): all their addresses in one go, in order. */
  onMany?: (urls: string[]) => void;
  label?: string;
  className?: string;
  /** Photos made light first (longest side in px) - see shrinkPhoto. */ shrink?: number;
  /**
   * How a film is made light before it goes up (in the browser, film-shrink.ts): "web" (default, 720p with sound) or
   * "loop" (720p without sound - a film that only runs muted, like the cover's). A film that is already light is left.
   */
  film?: "web" | "loop";
}) {
  const { slug, blob } = useContext(FilesContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  /** Does the file match `accept` ("image/*", "video/mp4,video/webm", "image/jpeg,image/png" …)? */
  const fits = (type: string) =>
    accept.split(",").some((a) => {
      const t = a.trim();
      // A film from a phone or camera (.mov) is made an .mp4 before it goes up, so it fits wherever films do.
      if (type === "video/quicktime" && t.startsWith("video/")) return true;
      return t === "*" || t === type || (t.endsWith("/*") && type.startsWith(t.slice(0, -1)));
    });
  const [done, setDone] = useState<[number, number] | null>(null);
  const [making, setMaking] = useState<number | null>(null);
  /** A film made 720p and light first; if this browser can't, it goes up as it is, and the reason is shown. */
  async function lighter(file: File): Promise<File> {
    if (!file.type.startsWith("video/")) return file;
    try {
      const { shrinkFilm } = await import("@/app/arpo/hjemmesider/[id]/film-shrink");
      return await shrinkFilm(file, film ?? "web", (p) => setMaking(Math.round(p * 100)));
    } catch (err) {
      setError(`Filmen kunne ikke gøres lettere (${err instanceof Error ? err.message : String(err)}) - den er uploadet, som den er.`);
      return file;
    } finally {
      setMaking(null);
    }
  }
  async function take(list: File[]) {
    const files = onMany ? list : list.slice(0, 1);
    if (!files.length || busy) return;
    const bad = files.find((f) => !fits(f.type));
    if (bad) return setError(`Den slags fil kan ikke bruges her (${bad.type || "ukendt"}).`);
    setBusy(true);
    setError(null);
    const urls: string[] = [];
    try {
      // One at a time (a phone's 20 photos at once would choke the upload).
      for (const [i, file] of files.entries()) {
        setDone(files.length > 1 ? [i, files.length] : null);
        urls.push(await uploadToTour(slug, shrink ? await shrinkPhoto(file, shrink) : await lighter(file), blob));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    if (urls.length) {
      if (onMany) onMany(urls);
      else onDone?.(urls[0]);
    }
    setDone(null);
    setBusy(false);
  }
  return (
    <span
      className="inline-flex flex-col"
      onDragOver={(e) => {
        if (![...e.dataTransfer.items].some((it) => it.kind === "file")) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        void take([...e.dataTransfer.files]);
      }}
    >
      <label className={`${className ?? "cursor-pointer rounded-xl bg-white px-3 py-2 text-center text-[14px] font-medium text-[#0071e3] ring-1 ring-black/[.06] hover:bg-[#0071e3]/5"} ${over ? "!ring-2 !ring-[#0071e3] bg-[#0071e3]/10" : ""}`}>
        {busy ? (making !== null ? `Gør filmen let ${making} %` : done ? `Uploader ${done[0] + 1} af ${done[1]}…` : "Uploader…") : over ? "Slip for at uploade" : label}
        <input
          type="file"
          accept={accept}
          multiple={Boolean(onMany)}
          className="hidden"
          disabled={busy}
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            await take(files);
          }}
        />
      </label>
      {error && <span className="mt-1 text-[12px] text-[#ff3b30]">{error}</span>}
    </span>
  );
}

/**
 * Is a logo dark (made for a light background) or light? Its visible pixels'
 * average brightness - null when the picture can't be read (another site that
 * doesn't allow it, or an svg that won't draw).
 */
export function logoTone(src: string): Promise<"dark" | "light" | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = 64;
        const h = Math.max(1, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d");
        if (!g) return resolve(null);
        g.drawImage(img, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data;
        let sum = 0;
        let n = 0;
        let edge = 0;
        let edges = 0;
        for (let i = 0; i < d.length; i += 4) {
          const a = d[i + 3] / 255;
          const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          if (a > 0.5) {
            sum += lum;
            n++;
          }
          // An opaque picture (no transparency): its own background is in the corners.
          const p = i / 4;
          const x = p % w;
          const y = Math.floor(p / w);
          if ((x < 3 || x > w - 4) && (y < 3 || y > h - 4)) {
            edge += a;
            edges++;
          }
        }
        if (!n) return resolve(null);
        const opaque = edges && edge / edges > 0.9;
        // A logo on its own background (no transparency) is shown as it is - it carries its own background.
        if (opaque) return resolve(null);
        resolve(sum / n < 0.5 ? "dark" : "light");
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** The files a setup takes from other sites (that could disappear) - mirrors fileSlots in src/lib/tour-files.ts. */
export function outsideFiles(c: TourConfig): string[] {
  const all = [c.logo, c.favicon, c.cover?.image, c.cover?.imageMobile, c.intro?.poster, c.map?.image, ...(c.places ?? []).map((p) => p.image), ...(c.intro?.sources ?? []).map((s) => s.src), ...(c.info ?? []).map((i) => i.image), ...(c.guide?.stops ?? []).map((s) => ("audio" in s ? s.audio : undefined))];
  return all.filter((src): src is string => {
    if (!src || !/^https?:\/\//i.test(src)) return false;
    return !/(^|\.)(arpo\.dk|nextview360\.dk|blob\.vercel-storage\.com|localhost)$/.test(new URL(src).hostname);
  });
}

/** A typed address with https:// in front when it has no scheme (links, # and mailto/tel are kept). */
export const withProtocol = (url: string) => (/^(https?:|mailto:|tel:|#)/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);

type PanoViewSetting = { desktop?: number; mobile?: number; yaw?: number; pitch?: number; phone?: "fit" | number; cover?: PanoCover };

/**
 * How a 360° picture opens (shown only for a 2:1 picture): where it looks -
 * picked by turning a small 360° view - and how zoomed, on a computer and on
 * a phone. Unset = the normal: straight ahead, a computer a little zoomed out,
 * a phone a little zoomed in.
 */
export function PanoZoom({
  src,
  value,
  onChange,
  preview,
  name = "",
}: {
  src: string;
  value?: PanoViewSetting;
  onChange: (v: PanoViewSetting | undefined) => void;
  /** With the editor's preview: open the picture there and save what it shows (direction, and zoom for the device it shows). */
  preview?: PreviewApi;
  name?: string;
}) {
  /** The picture's width / height - a 2:1 picture is a full 360°; any other is flat unless marked as a 180° one (cover). */
  const [ratio, setRatio] = useState<number | null>(null);
  const is360 = ratio == null ? null : Math.abs(ratio - 2) < 0.05 || Boolean(value?.cover);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [picking, setPicking] = useState(false);
  /** The device whose zoom is being set - its view shown in a small window while the slider moves. */
  const [look, setLook] = useState<"desktop" | "mobile" | null>(null);
  /** The big preview is opened on this picture once, the first time a slider is moved. */
  const shownInPreview = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<{ getYaw(): number; getPitch(): number; destroy(): void } | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setRatio(img.naturalWidth / Math.max(1, img.naturalHeight));
    img.onerror = () => setRatio(0);
    img.src = src;
  }, [src]);
  /** A 180° picture: 180° across, and up/down as far as its shape says (a square one covers 180° both ways). */
  const half = (): PanoCover => ({ h: 180, v: Math.min(180, Math.round(180 / Math.max(1, ratio ?? 2))) });
  // The small 360° view to turn to where it should start.
  useEffect(() => {
    if (!picking) return;
    let dead = false;
    (async () => {
      if (!window.pannellum) await import("pannellum/build/pannellum.js");
      if (dead || !box.current || !window.pannellum) return;
      viewer.current = window.pannellum.viewer(
        box.current,
        fitPano(
          {
            type: "equirectangular",
            panorama: src,
            autoLoad: true,
            showFullscreenCtrl: false,
            hfov: 100,
            yaw: value?.yaw ?? 0,
            pitch: value?.pitch ?? -10,
          },
          value?.cover
        )
      ) as unknown as { getYaw(): number; getPitch(): number; destroy(): void };
    })();
    return () => {
      dead = true;
      viewer.current?.destroy();
      viewer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opened once per picking; the saved view is only where it opens
  }, [picking, src]);
  const put = (patch: Partial<PanoViewSetting>) => {
    const next: PanoViewSetting = { ...value, ...patch };
    (Object.keys(next) as (keyof PanoViewSetting)[]).forEach((k) => next[k] == null && delete next[k]);
    onChange(Object.keys(next).length ? next : undefined);
  };
  if (is360 === false) {
    // A flat picture: how it opens on an upright phone - filling the screen (dragged sideways), less of it, or the whole picture.
    const phone = value?.phone ?? 1;
    return (
      <div className="space-y-2 rounded-xl bg-white p-2.5 ring-1 ring-black/[.06]">
        <p className="text-[12px] font-medium text-[#1d1d1f]">Når billedet åbner på mobil <span className="font-normal text-[#8e8e93]">· gælder billedet overalt</span></p>
        <Choice
          value={phone === "fit" ? "fit" : "fill"}
          options={[
            ["fill", "Fyld skærmen"],
            ["fit", "Hele billedet"],
          ]}
          onChange={(v) => put({ phone: v === "fit" ? "fit" : undefined })}
        />
        {phone !== "fit" && (
          <div className="flex items-center gap-2 text-[12px] text-[#6e6e73]">
            <span>Mere</span>
            <input type="range" min={0.5} max={1} step={0.05} className="flex-1 accent-[#0071e3]" value={phone} onChange={(e) => put({ phone: Number(e.target.value) >= 1 ? undefined : Number(e.target.value) })} />
            <span>Fyld</span>
          </div>
        )}
        {/* Any picture at least as wide as high: a 180° photo straight from a phone is often 3-6 times wider than high. */}
        {ratio != null && ratio >= 0.9 && (
          <button type="button" className="text-[12px] font-medium text-[#0071e3]" onClick={() => put({ cover: half(), phone: undefined })}>
            Det er et 180°-billede - vis det, så man kan kigge rundt
          </button>
        )}
        <p className="text-[11px] leading-snug text-[#8e8e93]">
          {phone === "fit" ? "Hele billedet midt på skærmen, med billedet sløret bag." : phone >= 1 ? "Billedet fylder hele skærmens højde - man trækker sidelæns for at se resten." : `Billedet fylder ${Math.round(phone * 100)} % af højden - man ser mere af det med det samme og trækker for resten.`} Den besøgende kan altid skifte.
        </p>
      </div>
    );
  }
  if (!is360) return null;
  return (
    // Inside a menu row you can drag to reorder: dragging here turns the picture instead, never moves the row.
    <div
      className="space-y-2 rounded-xl bg-white p-2.5 ring-1 ring-black/[.06]"
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <p className="text-[12px] font-medium text-[#1d1d1f]" title="Gælder billedet overalt i touren - også hvis det bruges både i menuen og på luftfotoet">
        {value?.cover ? `${value.cover.h}°-visning` : "360°-visning"} <span className="font-normal text-[#8e8e93]">· gælder billedet overalt</span>
      </p>
      <div className="flex items-center gap-2 text-[12px] text-[#6e6e73]">
        <span className="flex-none">Billedet dækker</span>
        <div className="flex-1">
          <Choice
            value={value?.cover ? "180" : "360"}
            options={
              ratio != null && Math.abs(ratio - 2) < 0.05
                ? [
                    ["360", "360° hele vejen"],
                    ["180", "180°"],
                  ]
                : [
                    ["360", "Fladt billede"],
                    ["180", "180°"],
                  ]
            }
            onChange={(v) => put({ cover: v === "180" ? half() : undefined })}
          />
        </div>
      </div>
      {value?.cover && <p className="text-[11px] leading-snug text-[#8e8e93]">Man kan dreje og kigge op og ned, så langt billedet går - aldrig ud over kanten. Det gælder overalt, hvor billedet bruges.</p>}
      {preview ? (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <button type="button" className="flex-1 rounded-lg bg-[#f2f2f7] py-1.5 text-[12px] font-medium text-[#0071e3]" onClick={() => (setNote(null), preview.go(name, IMAGE_HREF + src))}>
              Vis i forhåndsvisningen
            </button>
            <button
              type="button"
              className="flex-1 rounded-lg bg-[#0071e3] py-1.5 text-[12px] font-medium text-white"
              onClick={async () => {
                setNote(null);
                const v = await preview.panoView();
                if (v.error || v.yaw == null || v.hfov == null) return setNote({ text: v.error ?? "Forhåndsvisningen svarede ikke.", error: true });
                if (v.image !== src) return setNote({ text: "Forhåndsvisningen viser et andet billede - tryk Vis i forhåndsvisningen først.", error: true });
                const phone = preview.device() === "mobil";
                // The tour picks its zoom by its width: a narrow Computer preview shows the phone view, so its zoom can't be read as a computer's.
                if (!phone && v.phone) return setNote({ text: "Forhåndsvisningen er så smal, at touren viser mobilvisningen. Tryk Stor skærm over forhåndsvisningen, og gem igen.", error: true });
                put({ yaw: Math.round(v.yaw), pitch: Math.round(v.pitch ?? 0), [phone ? "mobile" : "desktop"]: Math.round(((v.phone ? PANO_HFOV.mobile : PANO_HFOV.desktop) / v.hfov) * 100) / 100 });
                setNote({ text: `Gemt: hvor det starter, og zoom på ${phone ? "mobil" : "computer"}. Skift til ${phone ? "Computer" : "Mobil"} over forhåndsvisningen og gem igen for at sætte zoom dér.` });
              }}
            >
              Gem det, du ser
            </button>
          </div>
          <p className="text-[11px] leading-snug text-[#8e8e93]">Drej og zoom billedet i forhåndsvisningen, og tryk Gem det, du ser. Zoomen gemmes for den enhed, forhåndsvisningen viser.</p>
          {note && <p className={`text-[11px] leading-snug ${note.error ? "text-[#ff3b30]" : "text-[#34c759]"}`}>{note.text}</p>}
          {value?.yaw != null && (
            <button type="button" className="text-[12px] text-[#8e8e93] hover:text-[#0071e3]" onClick={() => put({ yaw: undefined, pitch: undefined })}>
              Start lige frem igen
            </button>
          )}
        </div>
      ) : picking ? (
        <div className="space-y-1.5">
          <div className="relative h-44 w-full overflow-hidden rounded-lg bg-black">
            <div ref={box} className="absolute inset-0" />
          </div>
          <p className="text-[11px] text-[#8e8e93]">Træk til det, man skal se først.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="flex-1 rounded-lg bg-[#0071e3] py-1.5 text-[12px] font-medium text-white"
              onClick={() => {
                const v = viewer.current;
                if (v) put({ yaw: Math.round(v.getYaw()), pitch: Math.round(v.getPitch()) });
                setPicking(false);
              }}
            >
              Start her
            </button>
            <button type="button" className="rounded-lg bg-[#f2f2f7] px-3 py-1.5 text-[12px] font-medium" onClick={() => setPicking(false)}>
              Fortryd
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-[12px]">
          <button type="button" className="rounded-lg bg-[#f2f2f7] px-3 py-1.5 font-medium text-[#0071e3]" onClick={() => setPicking(true)}>
            {value?.yaw != null ? "Skift hvor det starter" : "Vælg hvor det starter"}
          </button>
          {value?.yaw != null && (
            <button type="button" className="text-[#8e8e93] hover:text-[#0071e3]" onClick={() => put({ yaw: undefined, pitch: undefined })}>
              Lige frem
            </button>
          )}
        </div>
      )}
      {(["desktop", "mobile"] as const).map((k) => (
        <div key={k} className="flex items-center gap-2 text-[12px] text-[#6e6e73]">
          <span className="w-16 flex-none">{k === "desktop" ? "Computer" : "Mobil"}</span>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.05}
            className="w-full accent-[#0071e3]"
            value={value?.[k] ?? 1}
            onPointerDown={() => setLook(k)}
            onFocus={() => setLook(k)}
            onChange={(e) => {
              setLook(k);
              // The big preview shows the picture too (it follows the setting live) - opened once, not on every step.
              if (preview && !shownInPreview.current) {
                shownInPreview.current = true;
                preview.go(name, IMAGE_HREF + src);
              }
              put({ [k]: Number(e.target.value) });
            }}
          />
          <span className="w-16 flex-none text-right tabular-nums">{value?.[k] != null ? `${value[k]!.toFixed(2)}×` : "Standard"}</span>
          {value?.[k] != null && (
            <button type="button" title="Tilbage til standard" className="text-[#0071e3]" onClick={() => put({ [k]: undefined })}>
              ↺
            </button>
          )}
        </div>
      ))}
      {look && !picking && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#8e8e93]">
            <span>Sådan ser det ud på {look === "desktop" ? "en computer" : "en mobil"}</span>
            <button type="button" className="hover:text-[#1d1d1f]" onClick={() => setLook(null)}>
              Skjul
            </button>
          </div>
          <ZoomPeek src={src} yaw={value?.yaw ?? 0} pitch={value?.pitch ?? -10} hfov={panoHfov(look === "mobile", value?.[look] ?? 1)} phone={look === "mobile"} cover={value?.cover} />
        </div>
      )}
      <p className="text-[11px] leading-snug text-[#8e8e93]">Zoom: standard er lidt zoomet ud på computer og lidt ind på mobil. Over 1× er tættere på.</p>
    </div>
  );
}

/** A small window with the picture as a device opens it - framed like its screen, zoomed as set, following the slider. */
function ZoomPeek({ src, yaw, pitch, hfov, phone, cover }: { src: string; yaw: number; pitch: number; hfov: number; phone: boolean; cover?: PanoCover }) {
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<{ setHfov(h: number, animated?: boolean): void; lookAt(p: number, y: number, h: number, animated?: boolean): void; destroy(): void } | null>(null);
  const latest = useRef({ yaw, pitch, hfov });
  useEffect(() => {
    latest.current = { yaw, pitch, hfov };
    viewer.current?.lookAt(pitch, yaw, hfov, false);
  }, [yaw, pitch, hfov]);
  useEffect(() => {
    let dead = false;
    (async () => {
      if (!window.pannellum) await import("pannellum/build/pannellum.js");
      if (dead || !box.current || !window.pannellum) return;
      const v = latest.current;
      viewer.current = window.pannellum.viewer(
        box.current,
        fitPano(
          {
            type: "equirectangular",
            panorama: src,
            autoLoad: true,
            showControls: false,
            mouseZoom: false,
            draggable: false,
            minHfov: 20,
            maxHfov: 150,
            hfov: v.hfov,
            yaw: v.yaw,
            pitch: v.pitch,
          },
          cover
        )
      ) as unknown as NonNullable<typeof viewer.current>;
    })();
    return () => {
      dead = true;
      viewer.current?.destroy();
      viewer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new cover is a new picture to show
  }, [src, phone, cover?.h, cover?.v]);
  return (
    <div className={`relative mx-auto overflow-hidden rounded-lg bg-black ring-1 ring-black/[.06] ${phone ? "aspect-[9/19.5] w-[45%]" : "aspect-[16/10] w-full"}`}>
      <div ref={box} className="absolute inset-0" />
    </div>
  );
}

/**
 * A film's first picture (a moment in, so it isn't black), as a JPEG file -
 * from a file just picked or a film's address (our own files and Vercel Blob
 * allow it). Used as the photo shown while the film loads.
 */
export async function firstFrame(film: File | string, name = "forside.jpg"): Promise<File> {
  const v = document.createElement("video");
  const local = typeof film !== "string" ? URL.createObjectURL(film) : null;
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  if (!local) v.crossOrigin = "anonymous";
  v.src = local ?? (film as string);
  try {
    await new Promise<void>((resolve, reject) => {
      v.onloadedmetadata = () => resolve();
      v.onerror = () => reject(new Error("Filmen kunne ikke åbnes."));
    });
    await new Promise<void>((resolve, reject) => {
      v.onseeked = () => resolve();
      v.onerror = () => reject(new Error("Filmen kunne ikke åbnes."));
      v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
    });
    const scale = Math.min(1, 1920 / (v.videoWidth || 1920));
    const c = document.createElement("canvas");
    c.width = Math.round((v.videoWidth || 1280) * scale);
    c.height = Math.round((v.videoHeight || 720) * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("Billedet kunne ikke laves.");
    return new File([blob], name, { type: "image/jpeg" });
  } finally {
    if (local) URL.revokeObjectURL(local);
  }
}

/** The words on a point's "Gå ind i rummet" button - its own for a place outdoors ("Gå derhen", "Se stedet"). */
const ENTER_WORDS = ["Gå ind i rummet", "Gå derhen", "Se stedet", "Gå ind", "Kig indenfor"];
export function EnterLabelField({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const now = value?.trim() || ENTER_WORDS[0];
  return (
    <div className="space-y-1.5">
      <div className="px-1 text-[12px] font-medium text-[#6e6e73]">Knappens tekst</div>
      <input className={input} value={value ?? ""} placeholder={ENTER_WORDS[0]} maxLength={40} onChange={(e) => onChange(e.target.value.trim() ? e.target.value : undefined)} />
      <div className="flex flex-wrap gap-1.5">
        {ENTER_WORDS.map((w) => (
          <button key={w} type="button" onClick={() => onChange(w === ENTER_WORDS[0] ? undefined : w)} className={`rounded-full px-2.5 py-1 text-[12px] font-medium ring-1 ${now === w ? "bg-[#0071e3] text-white ring-[#0071e3]" : "bg-white text-[#1d1d1f] ring-black/[.08] hover:bg-[#f2f2f7]"}`}>
            {w}
          </button>
        ))}
      </div>
      <p className="px-1 text-[12px] leading-snug text-[#8e8e93]">Fx &quot;Gå derhen&quot; ved et udested som Vandland eller Minigolf. Oversættes med touren.</p>
    </div>
  );
}
