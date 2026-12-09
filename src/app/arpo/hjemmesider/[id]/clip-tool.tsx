"use client";

import { useEffect, useRef, useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import type { AdFilm, Campaign, Strategy } from "@/lib/sites/strategy";
import { hearFilm, suggestClips } from "@/lib/actions/ad-clips";
import { CLIP_LENGTHS, toSentences, type ClipLength } from "@/lib/sites/film-words";
import type { ClipFormat, EndCard } from "./film-shrink";
import { putFilm, shownAt, uploadFilm } from "./media";
import type { EditStrategy } from "./stages";
import { isObj, useWork } from "./ad-work";
import { blueBtn, input, smallBtn } from "./ui";

/*
 * Klip annoncerne ud af jeres film: nextviewAI hører filmen (ElevenLabs, once per film), finds for each angle the
 * piece that says it best, and the browser cuts it to 9:16 or 1:1 with what is said written in the picture. The clip
 * goes straight onto the ad. Only the film's sound leaves the browser for the hearing; the film itself is never sent
 * anywhere but our own Blob storage.
 */

const FILM = /"(\/site\/[A-Za-z0-9._/-]{1,200}\.mp4|https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[A-Za-z0-9._/-]{1,300}\.mp4)"/g;

/** The films on the site (hero, video blocks), the HD ones first. */
function filmsOf(c: SiteContent, heard: AdFilm | null): string[] {
  const all = new Set<string>();
  if (heard) all.add(heard.src);
  for (const m of JSON.stringify(c).matchAll(FILM)) all.add(m[1]);
  return [...all].sort((a, b) => Number(/hd|1080/i.test(b)) - Number(/hd|1080/i.test(a)));
}

const nameOf = (src: string) => decodeURIComponent(src.split("/").pop() ?? src);
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const said = (f: AdFilm, start: number, end: number) =>
  f.words
    .filter((w) => w[1] >= start - 0.05 && w[2] <= end + 0.05)
    .map((w) => w[0])
    .join(" ");

type Clip = { ad: string; start: number; end: number; why: string; format: ClipFormat; focus: number; captions: boolean; fit: boolean; ending: boolean; endTitle: string; endButton: string };

type ClipWork = { clips: Clip[]; note: string; len: ClipLength };
const EMPTY_CLIPS: ClipWork = { clips: [], note: "", len: 15 };
const isClipWork = (v: unknown) =>
  isObj(v) &&
  typeof v.note === "string" &&
  CLIP_LENGTHS.some((l) => l[0] === v.len) &&
  Array.isArray(v.clips) &&
  v.clips.every((q) => isObj(q) && typeof q.ad === "string" && typeof q.start === "number" && typeof q.end === "number" && typeof q.format === "string" && typeof q.endTitle === "string" && typeof q.endButton === "string");

export function ClipTool({ siteId, c, s, set, x, edit, startOpen = false }: { siteId: string; c: SiteContent; s: Strategy; set: EditStrategy; x?: Campaign; edit?: (fn: (y: Campaign) => void) => void; startOpen?: boolean }) {
  // The clips found, their settings and the length are saved with the strategy per campaign, so they are there next time.
  const [work, setWork] = useWork<ClipWork>(s, set, x && /^[a-z0-9]{1,24}$/.test(x.id) ? `clips:${x.id}` : "clips", EMPTY_CLIPS, isClipWork);
  const { clips, note, len } = work;
  const setClips = (v: Clip[] | ((all: Clip[]) => Clip[])) => setWork((w) => ({ ...w, clips: typeof v === "function" ? v(w.clips) : v }));
  const setNote = (v: string) => setWork((w) => ({ ...w, note: v }));
  const setLen = (v: ClipLength) => setWork((w) => ({ ...w, len: v }));
  const [open, setOpen] = useState(startOpen || clips.length > 0);
  const films = filmsOf(c, s.adFilm);
  const [src, setSrc] = useState(s.adFilm?.src ?? films[0] ?? "");
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [cutting, setCutting] = useState<string | null>(null);
  const cache = useRef<{ src: string; blob: Blob } | null>(null);
  const film = s.adFilm && s.adFilm.src === src ? s.adFilm : null;

  /** The whole film in the browser, fetched once. */
  const blobOf = async (at: string): Promise<Blob> => {
    if (cache.current?.src === at) return cache.current.blob;
    setStep("Henter filmen");
    const r = await fetch(shownAt(siteId, at));
    if (!r.ok) throw new Error("Filmen kunne ikke hentes.");
    const blob = await r.blob();
    cache.current = { src: at, blob };
    return blob;
  };

  const run = async (fn: () => Promise<void>) => {
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Det gik galt. Prøv igen.");
    }
    setStep("");
  };

  const hear = () =>
    run(async () => {
      const blob = await blobOf(src);
      const { filmSound } = await import("./film-shrink");
      const { audio, duration } = await filmSound(blob, (p) => setStep(`Tager lyden ud… ${Math.round(p * 100)} %`));
      setStep("nextviewAI lytter til filmen");
      const form = new FormData();
      form.set("audio", audio, "lyd.m4a");
      form.set("src", src);
      form.set("name", nameOf(src));
      form.set("duration", String(duration));
      const r = await hearFilm(siteId, form);
      if (!r.ok) throw new Error(r.error);
      set((d) => void (d.adFilm = r.film));
      setClips([]);
    });

  const find = () =>
    run(async () => {
      setStep("nextviewAI finder klippene");
      if (!x) return;
      const r = await suggestClips(siteId, x.id, len);
      if (!r.ok) throw new Error(r.error);
      setNote(r.note);
      setClips(r.clips.map((q) => ({ ...q, format: "9:16", focus: 0.5, captions: true, fit: true, ending: true })));
    });

  const upload = (f: File) =>
    run(async () => {
      const url = await uploadFilm(siteId, f, "hd", (label, share) => setStep(`${label}… ${share} %`));
      cache.current = { src: url, blob: f };
      setSrc(url);
    });

  const cut = (q: Clip) => {
    if (!film || !edit) return;
    setCutting(q.ad);
    void run(async () => {
      const blob = await blobOf(src);
      const { cutClip } = await import("./film-shrink");
      // Always whole sentences, also when the times were moved by hand.
      const t = toSentences(film.words, q.start, q.end, film.duration);
      const a = x?.ads.find((z) => z.id === q.ad);
      const end_card: EndCard | null = q.ending ? { logo: await logoOf(), title: q.endTitle || a?.headline || c.business.name, button: q.endButton || (x?.tour ? "Gå rundt nu" : "Læs mere"), domain: c.domain } : null;
      const file = await cutClip(blob, { start: t.start, end: t.end, format: q.format, focus: q.focus, fit: q.fit, words: q.captions ? film.words : undefined, end_card }, (p) => setStep(`Klipper… ${Math.round(p * 100)} %`));
      const url = await putFilm(siteId, file, `klip-${q.ad}-${q.format === "9:16" ? "9x16" : "1x1"}`, (share) => setStep(`Uploader… ${share} %`));
      edit((y) => {
        const a = y.ads.find((z) => z.id === q.ad);
        if (!a) return;
        a.media = url;
        a.kind = "film";
      });
    }).finally(() => setCutting(null));
  };

  /** The customer's logo for the ending, or none when it can't be read. */
  const logoOf = async (): Promise<ImageBitmap | null> => {
    const at = c.business.logo?.src;
    if (!at) return null;
    try {
      const r = await fetch(shownAt(siteId, at));
      return r.ok ? await createImageBitmap(await r.blob()) : null;
    } catch {
      return null;
    }
  };

  const change = (ad: string, fn: (q: Clip) => void) => setClips((all) => all.map((q) => (q.ad === ad ? patch(q, fn) : q)));

  if (!open)
    return (
      <button type="button" className={`${smallBtn} self-start`} onClick={() => setOpen(true)}>
        Klip annoncerne ud af jeres film
      </button>
    );

  const busy = Boolean(step);
  return (
    <div className="space-y-3 rounded-xl bg-[#f9f9fb] p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-[13px] font-semibold">Klip annoncerne ud af jeres film</h4>
          <p className="text-[12px] text-[#6e6e73]">nextviewAI hører, hvad der bliver sagt, og finder det stykke, der siger hver vinkel bedst, i hele sætninger og i den længde, I vælger. Klippene laves til telefonen (9:16 eller 1:1) med teksten i billedet, for de fleste ser uden lyd, og slutter med jeres logo og en knap.</p>
        </div>
        <button type="button" className="text-[12px] text-[#8e8e93]" onClick={() => setOpen(false)}>
          Luk
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className={`${input} min-w-0 flex-1`} value={src} disabled={busy} onChange={(e) => setSrc(e.target.value)} aria-label="Filmen">
          {!src && <option value="">Vælg en film</option>}
          {[...new Set([src, ...films])].filter(Boolean).map((f) => (
            <option key={f} value={f}>
              {nameOf(f)}
            </option>
          ))}
        </select>
        <label className={`${smallBtn} cursor-pointer`}>
          Upload en anden film
          <input type="file" accept="video/*,.mov,.mp4" className="hidden" disabled={busy} onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }} />
        </label>
      </div>

      {src && (
        <div className="flex flex-wrap items-center gap-2">
          {film ? (
            <span className="text-[13px] text-[#3a3a3c]">
              nextviewAI har hørt filmen ({clock(film.duration)}, {film.words.length} ord).
            </span>
          ) : (
            <button type="button" className={blueBtn} disabled={busy} onClick={hear}>
              Lad nextviewAI høre filmen
            </button>
          )}
          {film && x && (
            <select className={`${input} w-auto`} value={len} disabled={busy} onChange={(e) => setLen(Number(e.target.value) as ClipLength)} aria-label="Længde" title={CLIP_LENGTHS.find(([l]) => l === len)?.[2]}>
              {CLIP_LENGTHS.map(([l, name, why]) => (
                <option key={l} value={l}>
                  {name}: {why}
                </option>
              ))}
            </select>
          )}
          {film && x && (
            <button type="button" className={blueBtn} disabled={busy || !x.ads.length} onClick={find}>
              {clips.length ? "Find klippene igen" : "Find klip til annoncerne"}
            </button>
          )}
          {film && (
            <button type="button" className="text-[12px] text-[#8e8e93] hover:text-[#1d1d1f]" disabled={busy} onClick={hear}>
              Hør den igen
            </button>
          )}
        </div>
      )}
      {step && <p className="text-[13px] text-[#0071e3]">{step}…</p>}
      {err && <p className="text-[13px] text-[#d70015]">{err}</p>}
      {note && <p className="text-[12px] text-[#6e6e73]">{note}</p>}

      {film &&
        x &&
        clips.map((q) => {
          const a = x.ads.find((z) => z.id === q.ad);
          if (!a) return null;
          const sent = Boolean(x.meta.ads[a.id]);
          const at = shownAt(siteId, src);
          return (
            <div key={q.ad} className="flex flex-col gap-3 rounded-xl bg-white p-2.5 ring-1 ring-black/[.06] sm:flex-row">
              <ClipPreview src={at} start={q.start} end={q.end} format={q.format} focus={q.focus} fit={q.fit} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-[#8e8e93]">{a.group}</div>
                <div className="text-[14px] font-medium">{a.headline || "Uden overskrift"}</div>
                <p className="text-[12px] text-[#6e6e73]">{q.why}</p>
                <p className="rounded-lg bg-[#f4f5f8] p-2 text-[13px] italic text-[#3a3a3c]">“{said(film, q.start, q.end) || "Ingen tale i det stykke"}”</p>
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <label className="flex items-center gap-1">
                    Fra
                    <input type="number" step={0.1} min={0} max={film.duration} className={`${input} w-20`} value={q.start} onChange={(e) => change(q.ad, (z) => void (z.start = Math.max(0, Number(e.target.value) || 0)))} onBlur={() => change(q.ad, (z) => void Object.assign(z, toSentences(film.words, z.start, z.end, film.duration)))} />
                  </label>
                  <label className="flex items-center gap-1">
                    til
                    <input type="number" step={0.1} min={0} max={film.duration} className={`${input} w-20`} value={q.end} onChange={(e) => change(q.ad, (z) => void (z.end = Math.min(film.duration || 36000, Number(e.target.value) || 0)))} onBlur={() => change(q.ad, (z) => void Object.assign(z, toSentences(film.words, z.start, z.end, film.duration)))} />
                  </label>
                  <span className="text-[12px] text-[#8e8e93]">{(q.end - q.start).toFixed(1)} sek.</span>
                  <select className={`${input} w-auto`} value={q.format} onChange={(e) => change(q.ad, (z) => void (z.format = e.target.value as ClipFormat))} aria-label="Format">
                    <option value="9:16">9:16 (Reels og Stories)</option>
                    <option value="1:1">1:1 (Feed)</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[13px]">
                  <label className="flex items-center gap-1.5" title="Hele billedet kommer med, på en sløret kopi af sig selv. Så bliver tekst, der allerede er i filmen, ikke skåret væk.">
                    <input type="checkbox" checked={q.fit} onChange={(e) => change(q.ad, (z) => void (z.fit = e.target.checked))} />
                    Hele billedet
                  </label>
                  {!q.fit && (
                    <label className="flex items-center gap-2">
                      Billedudsnit
                      <input type="range" min={0} max={1} step={0.05} value={q.focus} onChange={(e) => change(q.ad, (z) => void (z.focus = Number(e.target.value)))} />
                    </label>
                  )}
                  <label className="flex items-center gap-1.5" title="De sidste 2,5 sekunder: logo, en linje, en knap og domænet.">
                    <input type="checkbox" checked={q.ending} onChange={(e) => change(q.ad, (z) => void (z.ending = e.target.checked))} />
                    Slutning med logo
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={q.captions} onChange={(e) => change(q.ad, (z) => void (z.captions = e.target.checked))} />
                    Tekst i billedet
                  </label>
                </div>
                {q.ending && (
                  <div className="grid gap-1.5 rounded-lg bg-[#f4f5f8] p-2 sm:grid-cols-[minmax(0,1fr)_170px]">
                    <span className="text-[12px] font-medium text-[#6e6e73] sm:col-span-2">Slutningen, skrevet af nextviewAI ud fra det, der bliver sagt</span>
                    <input className={`${input} text-[13px]`} value={q.endTitle} maxLength={60} placeholder={a.headline || "Linjen over knappen"} onChange={(e) => change(q.ad, (z) => void (z.endTitle = e.target.value))} aria-label="Slutningens linje" />
                    <input className={`${input} text-[13px]`} value={q.endButton} maxLength={30} placeholder={x.tour ? "Gå rundt nu" : "Book et møde"} onChange={(e) => change(q.ad, (z) => void (z.endButton = e.target.value))} aria-label="Knappen" />
                  </div>
                )}
                {q.fit && q.captions && <p className="text-[11.5px] text-[#8e8e93]">Har filmen allerede tekst i billedet, så slå &quot;Tekst i billedet&quot; fra, så den ikke står der to gange.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {sent ? (
                    <span className="text-[12px] text-[#6e6e73]">Annoncen er oprettet i Meta og kan ikke få en ny film.</span>
                  ) : (
                    <button type="button" className={smallBtn} disabled={busy || q.end - q.start < 3} onClick={() => cut(q)}>
                      {cutting === q.ad ? "Laver klippet…" : a.media && a.kind === "film" ? "Lav klippet igen" : "Lav klippet til annoncen"}
                    </button>
                  )}
                  {q.end - q.start < 3 && <span className="text-[12px] text-[#d70015]">Klippet skal være mindst 3 sekunder.</span>}
                  {a.media && a.kind === "film" && !sent && <span className="text-[12px] text-[#34c759]">Annoncen har en film.</span>}
                </div>
              </div>
            </div>
          );
        })}
    </div>
  );
}

/**
 * The clip as it will be: only from start to end (the player is moved to the start, stops at the end and starts over
 * from the start), cropped like the clip. A film's own #t= isn't enough: not every browser keeps to its end.
 */
function ClipPreview({ src, start, end, format, focus, fit }: { src: string; start: number; end: number; format: ClipFormat; focus: number; fit: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const toStart = () => {
    const v = ref.current;
    if (v && (v.currentTime < start - 0.3 || v.currentTime >= end)) v.currentTime = start;
  };
  useEffect(() => {
    const v = ref.current;
    if (v && v.readyState >= 1) v.currentTime = start;
  }, [start]);
  return (
    <div className="flex w-full flex-none flex-col gap-1 sm:w-40">
      <video
        ref={ref}
        src={src}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={toStart}
        onPlay={toStart}
        onSeeked={toStart}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= end) {
            e.currentTarget.pause();
            e.currentTarget.currentTime = start;
          }
        }}
        className={`w-full rounded-lg bg-[#1d1d1f] ${fit ? "object-contain" : "object-cover"} ${format === "9:16" ? "aspect-[9/16]" : "aspect-square"}`}
        style={{ objectPosition: `${focus * 100}% 50%` }}
      />
      <span className="text-center text-[11px] text-[#8e8e93]">
        {clock(start)} til {clock(end)}
      </span>
    </div>
  );
}

function patch(q: Clip, fn: (q: Clip) => void): Clip {
  const next = { ...q };
  fn(next);
  return next;
}
