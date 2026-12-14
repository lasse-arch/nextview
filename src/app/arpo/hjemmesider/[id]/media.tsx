"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import type { SiteImage } from "@/lib/sites/content";
import { input, label, smallBtn } from "./ui";

/*
 * Pictures in the Website-builder: upload the customer's own (made smaller
 * and kept with us - /api/sites/<id>/billeder), pick one already uploaded,
 * or write an address. /site/... pictures are shown through the preview's
 * own address.
 */

export type SiteFile = { id: string; url: string; name: string; width: number; height: number; size: number };
/** filmStart: where a hero film starts when it plays by itself without sound (nextview360's skin.js BG_FROM skips the title boxes), so its still is that picture. */
type Media = { siteId: string; files: SiteFile[]; added: (f: SiteFile) => void; filmStart?: number };
export const MediaContext = createContext<Media>({ siteId: "", files: [], added: () => {} });
/** The tour link of the list item a picture belongs to (its href or one of its buttons), for "Hent fra touren". */
export const TourLinkContext = createContext<string>("");
const TOUR_LINK = /^https:\/\/tour\.nextview360\.dk\/[a-z0-9-]+/;
/** An item's tour link on tour.nextview360.dk, if it has one. */
export function tourLinkOf(item: unknown): string {
  if (!item || typeof item !== "object") return "";
  const o = item as { href?: unknown; actions?: unknown };
  const hrefs = [o.href, ...(Array.isArray(o.actions) ? o.actions.map((a) => (a && typeof a === "object" ? (a as { href?: unknown }).href : undefined)) : [])];
  return (hrefs.find((h) => typeof h === "string" && TOUR_LINK.test(h)) as string | undefined) ?? "";
}

/** Where a site's hero film starts playing by itself: nextview360.dk's skin skips its first 4 seconds (skin.js BG_FROM). */
export const filmStartFor = (skin?: string) => (skin === "nextview360" ? 4 : 0);

/** Where the editor can show a picture from (its /site/ files through the preview's address). */
export const shownAt = (siteId: string, src: string) => (src.startsWith("/site/") ? `/api/sites/${siteId}/medier${src.slice(5)}` : /^https:\/\//.test(src) ? src : "");

/**
 * Big photos made smaller in the browser first (a request to Vercel can carry
 * about 4.5 MB): no wider than 2400 px, as JPEG - or as PNG when it may have
 * transparency. The server makes the final version either way.
 */
async function shrink(file: File): Promise<File> {
  if (file.size < 3_500_000 || !/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2400 / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = file.type === "image/png";
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, png ? "image/png" : "image/jpeg", 0.9));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, png ? ".png" : ".jpg"), { type: blob.type });
  } catch {
    return file;
  }
}

/** kind "logo": a logo for the logo band - PNG or a plain SVG (drawn into a picture on the server). */
export function useUpload(kind?: "logo") {
  const { siteId, added } = useContext(MediaContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload(file: File): Promise<SiteFile | null> {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", kind === "logo" ? file : await shrink(file));
      if (kind) form.append("kind", kind);
      const res = await fetch(`/api/sites/${siteId}/billeder`, { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { file?: SiteFile; error?: string } | null;
      if (!res.ok || !body?.file) throw new Error(body?.error ?? "Filen kunne ikke gemmes.");
      added(body.file);
      return body.file;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Billedet kunne ikke gemmes.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { upload, busy, error };
}

/** A picture: the picture itself, upload or pick, its address and what it shows (alt). */
export function ImageField({ title, value, onChange, onRemove }: { title: string; value: SiteImage; onChange: (v: SiteImage) => void; onRemove?: () => void }) {
  const { siteId, files: all, added } = useContext(MediaContext);
  const tourLink = useContext(TourLinkContext);
  const files = all.filter((f) => f.width > 0);
  const { upload, busy, error } = useUpload();
  const [fromTour, setFromTour] = useState<"" | "busy" | string>("");
  async function takeFromTour() {
    setFromTour("busy");
    const { pictureFromTour } = await import("@/lib/actions/site-tour-picture");
    const r = await pictureFromTour(siteId, tourLink).catch(() => ({ ok: false as const, error: "Billedet kunne ikke laves." }));
    if (r.ok) {
      added(r.file);
      onChange({ ...value, src: r.file.url });
      setFromTour("");
    } else setFromTour(r.error);
  }
  const pick = useRef<HTMLInputElement>(null);
  const [library, setLibrary] = useState(false);
  const src = shownAt(siteId, value.src ?? "");
  return (
    <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3 ring-1 ring-black/[.04]">
      <span className="flex items-center justify-between gap-2">
        <span className={label}>{title}</span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-[12px] text-[#8e8e93] hover:text-[#ff3b30]">
            Fjern
          </button>
        )}
      </span>
      <div className="flex gap-3">
        <div className="flex h-20 w-28 flex-none items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-black/[.06]">
          {/* eslint-disable-next-line @next/next/no-img-element -- the site's own picture as it is, not through Next's optimizer */}
          {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span className="text-[11px] text-[#aeaeb2]">Intet billede</span>}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={smallBtn} disabled={busy} onClick={() => pick.current?.click()}>
              {busy ? "Gemmer…" : "Upload"}
            </button>
            {files.length > 0 && (
              <button type="button" className={smallBtn} onClick={() => setLibrary(!library)}>
                Sidens billeder ({files.length})
              </button>
            )}
            {tourLink && (
              <button type="button" className={smallBtn} disabled={fromTour === "busy"} onClick={takeFromTour} title="Laver billedet ud fra det, touren viser, når den åbner">
                {fromTour === "busy" ? "Henter…" : "Hent fra touren"}
              </button>
            )}
          </div>
          <input
            ref={pick}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/gif"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const got = await upload(f);
              if (got) onChange({ ...value, src: got.url });
            }}
          />
          {error && <p className="text-[12px] text-[#ff3b30]">{error}</p>}
          {fromTour && fromTour !== "busy" && <p className="text-[12px] text-[#ff3b30]">{fromTour}</p>}
          <p className="text-[11px] leading-snug text-[#8e8e93]">Kundens egne billeder. De gøres mindre og gemmes hos os uden GPS og kameradata.</p>
        </div>
      </div>
      {library && (
        <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto">
          {files.map((f) => (
            <button key={f.id} type="button" title={f.name} onClick={() => (onChange({ ...value, src: f.url }), setLibrary(false))} className={`aspect-[4/3] overflow-hidden rounded-md ring-2 ${value.src === f.url ? "ring-[#0071e3]" : "ring-transparent hover:ring-black/20"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a thumbnail of the site's own picture */}
              <img src={shownAt(siteId, f.url)} alt={f.name} className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <input className={input} value={value.src ?? ""} placeholder="/site/... eller https://" onChange={(e) => onChange({ ...value, src: e.target.value })} aria-label="Billedets adresse" />
      <input className={input} value={value.alt ?? ""} placeholder="Hvad viser billedet? (læses op for blinde, bruges af Google)" onChange={(e) => onChange({ ...value, alt: e.target.value })} aria-label="Beskrivelse af billedet" />
      {"caption" in value && <input className={input} value={value.caption ?? ""} placeholder="Billedtekst" onChange={(e) => onChange({ ...value, caption: e.target.value })} aria-label="Billedtekst" />}
    </div>
  );
}

/** A PDF (fx materiale til fagfolk): upload one, pick one the site already has, or write an address. */
export function FileField({ title, value, onChange }: { title: ReactNode; value: string; onChange: (v: string) => void }) {
  const { siteId, files: all } = useContext(MediaContext);
  const pdfs = all.filter((f) => f.url.endsWith(".pdf"));
  const { upload, busy, error } = useUpload();
  const pick = useRef<HTMLInputElement>(null);
  const current = pdfs.find((f) => f.url === value);
  return (
    <div className="space-y-1.5">
      {title}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={smallBtn} disabled={busy} onClick={() => pick.current?.click()}>
          {busy ? "Gemmer…" : "Upload PDF"}
        </button>
        {pdfs.length > 0 && (
          <select className={`${input} w-auto`} value={current ? value : ""} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Sidens PDF'er">
            <option value="">Sidens PDF&apos;er ({pdfs.length})</option>
            {pdfs.map((f) => (
              <option key={f.id} value={f.url}>
                {f.name} ({Math.max(1, Math.round(f.size / 1024))} kB)
              </option>
            ))}
          </select>
        )}
        {value.startsWith("/site/") && (
          <a href={shownAt(siteId, value)} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#0071e3] hover:underline">
            Åbn
          </a>
        )}
      </div>
      <input
        ref={pick}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const got = await upload(f);
          if (got) onChange(got.url);
        }}
      />
      {error && <p className="text-[12px] text-[#ff3b30]">{error}</p>}
      <input className={input} value={value} placeholder="/site/... eller https://" onChange={(e) => onChange(e.target.value)} aria-label="Filens adresse" />
      <p className="text-[11px] leading-snug text-[#8e8e93]">Højst 4 MB. PDF&apos;er med script, formularer eller vedhæftede filer bliver afvist.</p>
    </div>
  );
}

/**
 * A film made fit for phones (film-shrink.ts) and uploaded to Vercel Blob through /api/sites/film. Returns its address.
 * onStep gets what is happening and how far it is (0-100).
 */
export async function uploadFilm(siteId: string, file: File, size: "web" | "hd", onStep: (label: string, share: number) => void): Promise<string> {
  const { filmUploadReady } = await import("@/lib/actions/site-film");
  if (!(await filmUploadReady())) throw new Error("Upload af film er ikke sat op (Vercel Blob mangler).");
  onStep(size === "hd" ? "Laver HD-udgaven" : "Gør filmen klar til telefoner", 0);
  const { shrinkFilm } = await import("./film-shrink");
  const ready = await shrinkFilm(file, size, (p) => onStep(size === "hd" ? "Laver HD-udgaven" : "Gør filmen klar til telefoner", Math.round(p * 100)));
  if (ready.size > 200 * 1024 * 1024) throw new Error("Filmen er stadig over 200 MB efter at være gjort mindre. Klip den kortere, og prøv igen.");
  const name = (ready.name.replace(/\.mp4$/i, "").replace(/[^A-Za-z0-9-]+/g, "-").slice(0, 50) || "film") + (size === "hd" ? "-hd" : "");
  return putFilm(siteId, ready, name, (share) => onStep("Uploader", share));
}

/** A finished .mp4 (made in the browser) straight to Vercel Blob, as it is. */
export async function putFilm(siteId: string, file: File, name: string, onShare: (share: number) => void): Promise<string> {
  onShare(0);
  const { upload: put } = await import("@vercel/blob/client");
  const safe = name.replace(/[^A-Za-z0-9-]+/g, "-").slice(0, 60) || "film";
  const r = await put(`sites/${siteId}/${safe}.mp4`, file, { access: "public", handleUploadUrl: "/api/sites/film", contentType: "video/mp4", multipart: file.size > 50_000_000, onUploadProgress: (p) => onShare(Math.round(p.percentage)) });
  return r.url;
}

/**
 * A film: made fit for phones in the browser first (film-shrink.ts - any size,
 * .mov too), then uploaded straight to Vercel Blob (lib/actions/site-film.ts,
 * /api/sites/film), or written as an address. "web" is the light one that plays
 * by itself, "hd" the one played with sound.
 */
export function VideoField({ title, value, onChange, placeholder = "Eller en adresse på en .mp4-fil", size = "web" }: { title: ReactNode; value: string; onChange: (v: string) => void; placeholder?: string; size?: "web" | "hd" }) {
  const { siteId } = useContext(MediaContext);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState("");
  const upload = async (file: File) => {
    setError("");
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm)$/i.test(file.name)) return setError("Det er ikke en film. Vælg en .mp4 eller .mov.");
    setBusy(0);
    try {
      onChange(await uploadFilm(siteId, file, size, (label, share) => (setStep(label), setBusy(share))));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Filmen kunne ikke uploades.");
    }
    setBusy(null);
    setStep("");
  };
  return (
    <div className="space-y-1.5">
      {title}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => pick.current?.click()}>
          {busy !== null ? `${step}… ${busy} %` : value ? "Skift film" : "Upload film"}
        </button>
        {shownAt(siteId, value) && (
          <a href={shownAt(siteId, value)} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#0071e3] hover:underline">
            Se filmen
          </a>
        )}
      </div>
      <input className={input} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {error && <p className="text-[12px] text-[#d70015]">{error}</p>}
      <input
        ref={pick}
        type="file"
        accept="video/*,.mp4,.mov,.m4v"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
    </div>
  );
}

/**
 * The hero's film as one field: the film is uploaded once, and the rest happens behind it - a light version that
 * plays by itself (video), the full version played with sound (videoHd), and the picture shown while it loads
 * (image, taken from the film where it starts playing, so nothing jumps when the film comes). The alt text is kept.
 */
type HeroFilm = { video?: string; videoHd?: string; image?: SiteImage; videoStart?: number };
export function HeroFilmField({ title, block, onChange }: { title: ReactNode; block: HeroFilm; onChange: (patch: HeroFilm & { video: string }) => void }) {
  const { siteId, filmStart = 0 } = useContext(MediaContext);
  const { upload: uploadPicture } = useUpload();
  const [busy, setBusy] = useState<number | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const chooser = useRef<HTMLVideoElement>(null);
  const [choosing, setChoosing] = useState(false);
  const value = block.video ?? "";
  // The frame the team stopped the film at becomes its still, and the film starts there on the page.
  const pickStart = async () => {
    const v = chooser.current;
    if (!v || !value) return;
    setError("");
    setBusy(0);
    v.pause();
    const { grabStill } = await import("./film-shrink");
    const still = await grabStill(v);
    const pic = still ? await uploadPicture(still) : null;
    setBusy(null);
    if (!pic) return setError("Billedet kunne ikke tages fra filmen. Prøv et andet sted i filmen, eller upload filmen igen.");
    onChange({ video: value, videoHd: block.videoHd, videoStart: Math.round(v.currentTime * 10) / 10, image: { ...(block.image ?? {}), src: pic.url } as SiteImage });
    setChoosing(false);
  };
  const run = async (file: File) => {
    setError("");
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm)$/i.test(file.name)) return setError("Det er ikke en film. Vælg en .mp4 eller .mov.");
    setBusy(0);
    try {
      const say = (label: string, from: number, to: number) => (share: number) => (setStep(label), setBusy(Math.round(from + ((to - from) * share) / 100)));
      const video = await uploadFilm(siteId, file, "web", (label, share) => say(label === "Uploader" ? "Uploader" : "Gør filmen klar", 0, 45)(share));
      const videoHd = await uploadFilm(siteId, file, "hd", (label, share) => say(label === "Uploader" ? "Uploader den skarpe udgave" : "Laver den skarpe udgave", 45, 92)(share));
      setStep("Tager billedet, der vises, mens filmen henter");
      setBusy(95);
      const { filmStill, grabStill } = await import("./film-shrink");
      const still = (await filmStill(file, filmStart).catch(() => null)) ?? (await grabStill(file, filmStart));
      const pic = still ? await uploadPicture(still) : null;
      // Never keep the old film's picture: without a new one the film shows no picture until it plays.
      onChange({ video, videoHd: videoHd === video ? undefined : videoHd, videoStart: filmStart, image: pic ? ({ ...(block.image ?? {}), src: pic.url } as SiteImage) : undefined });
      if (!pic) setError("Filmen er lagt op, men billedet, der vises mens den henter, kunne ikke laves. Tryk Vælg startbillede.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Filmen kunne ikke uploades.");
    }
    setBusy(null);
    setStep("");
  };
  return (
    <div className="space-y-1.5">
      {title}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => pick.current?.click()}>
          {busy !== null ? `${step}… ${busy} %` : value ? "Skift film" : "Upload film"}
        </button>
        {shownAt(siteId, value) && (
          <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => setChoosing((x) => !x)}>
            Vælg startbillede
          </button>
        )}
      </div>
      {error && <p className="text-[12px] text-[#d70015]">{error}</p>}
      {choosing && shownAt(siteId, value) && (
        <div className="space-y-1.5 rounded-xl bg-[#f9f9fb] p-2.5">
          <p className="text-[12px] leading-snug text-[#6e6e73]">Spol hen til det billede, filmen skal starte på. Det vises, mens filmen henter, og filmen kører uden lyd derfra.</p>
          <video
            ref={chooser}
            src={shownAt(siteId, value)}
            crossOrigin="anonymous"
            controls
            muted
            playsInline
            preload="metadata"
            className="w-full rounded-lg bg-black"
            onLoadedMetadata={(e) => (e.currentTarget.currentTime = block.videoStart ?? filmStart)}
            onError={(e) => {
              // Without CORS from where the film lies the film can still be shown, but its picture can't be taken.
              const v = e.currentTarget;
              if (v.crossOrigin) {
                v.removeAttribute("crossorigin");
                v.load();
              }
            }}
          />
          <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => void pickStart()}>
            {busy !== null ? "Gemmer billedet…" : "Start her"}
          </button>
        </div>
      )}
      <p className="text-[11px] leading-snug text-[#8e8e93]">Upload filmen én gang. Arpo laver selv en let udgave til telefoner, en skarp udgave til store skærme og billedet, der vises, mens filmen henter.</p>
      <input
        ref={pick}
        type="file"
        accept="video/*,.mp4,.mov,.m4v"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void run(f);
        }}
      />
    </div>
  );
}
