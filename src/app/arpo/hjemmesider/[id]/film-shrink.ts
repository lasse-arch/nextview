"use client";

/*
 * Films made fit for the web in the browser, before they are uploaded: a 500 MB
 * film from a camera or an iPhone (.mov) becomes an .mp4 (H.264 + AAC) no wider
 * than the size it is shown at, at a bitrate a phone on 4G can play. Done with
 * WebCodecs (mediabunny), so nothing big ever leaves the computer and no server
 * has to transcode. A film that is already small and an .mp4 is left as it is.
 */

export type FilmSize = "web" | "hd" | "loop";

/**
 * "web": the film that plays by itself (muted, looping) - light. "hd": the one played with sound on big screens.
 * "loop": a film that only ever runs without sound behind something (a tour's cover) - 720p, no sound, as light as it gets.
 */
const SIZES: Record<FilmSize, { width: number; bitrate: number; leaveUnder: number; silent?: boolean }> = {
  web: { width: 1280, bitrate: 2_500_000, leaveUnder: 15_000_000 },
  hd: { width: 1920, bitrate: 6_000_000, leaveUnder: 40_000_000 },
  loop: { width: 1280, bitrate: 1_800_000, leaveUnder: 8_000_000, silent: true },
};

export async function shrinkFilm(file: File, size: FilmSize, onProgress: (share: number) => void): Promise<File> {
  const target = SIZES[size];
  const isMp4 = /\.mp4$/i.test(file.name) && (!file.type || file.type === "video/mp4");
  const m = await import("mediabunny");
  const input = new m.Input({ formats: m.ALL_FORMATS, source: new m.BlobSource(file) });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("Filen har ingen film i sig.");
  const width = track.displayWidth;
  if (isMp4 && file.size <= target.leaveUnder && width <= target.width) return file;

  const w = Math.min(width, target.width);
  const h = Math.round((track.displayHeight * w) / width / 2) * 2;
  const codec = await m.getFirstEncodableVideoCodec(["avc"], { width: w, height: h, bitrate: target.bitrate });
  if (!codec) throw new Error("Browseren kan ikke gøre filmen mindre. Prøv i Chrome, eller gem den som .mp4 i 1080p først.");
  const audio = target.silent ? null : await m.getFirstEncodableAudioCodec(["aac"], { bitrate: 128_000 });

  const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: "in-memory" }), target: new m.BufferTarget() });
  const conversion = await m.Conversion.init({
    input,
    output,
    tracks: "primary",
    video: { width: w, height: h, fit: "contain", codec, bitrate: target.bitrate, forceTranscode: true },
    audio: audio ? { codec: audio, bitrate: 128_000 } : { discard: true },
  });
  if (!conversion.isValid) throw new Error("Filmen kan ikke læses. Gem den som .mp4 og prøv igen.");
  conversion.onProgress = (p) => onProgress(p);
  await conversion.execute();
  const buffer = output.target.buffer;
  if (!buffer) throw new Error("Filmen kunne ikke gøres mindre.");
  const name = file.name.replace(/\.[a-z0-9]+$/i, "") + ".mp4";
  return new File([buffer], name, { type: "video/mp4" });
}

/** The film's sound only (AAC in .m4a, mono and light) - what is sent to be heard, never the picture. */
export async function filmSound(file: Blob, onProgress: (share: number) => void): Promise<{ audio: Blob; duration: number }> {
  const m = await import("mediabunny");
  const input = new m.Input({ formats: m.ALL_FORMATS, source: new m.BlobSource(file) });
  const duration = await input.computeDuration();
  const audioCodec = await m.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 1, sampleRate: 48000, bitrate: 64_000 });
  if (!audioCodec) throw new Error("Browseren kan ikke tage lyden ud af filmen. Prøv i Chrome.");
  const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: "in-memory" }), target: new m.BufferTarget() });
  const conversion = await m.Conversion.init({ input, output, tracks: "primary", video: { discard: true }, audio: { codec: audioCodec, bitrate: 64_000, numberOfChannels: 1, sampleRate: 48000 } });
  if (!conversion.isValid) throw new Error("Filmen har ingen lyd, der kan læses.");
  conversion.onProgress = (p) => onProgress(p);
  await conversion.execute();
  if (!output.target.buffer) throw new Error("Lyden kunne ikke tages ud.");
  return { audio: new Blob([output.target.buffer], { type: "audio/mp4" }), duration };
}

export type ClipFormat = "9:16" | "1:1";

/** The ending laid over a clip's last seconds: the customer's logo, the ad's headline, a button and the domain. */
export type EndCard = { logo: ImageBitmap | null; title: string; button: string; domain: string };

/**
 * One ad film out of the film: from start to end, 1080 wide, 9:16 or 1:1. "fit" keeps the whole picture (on a
 * blurred copy of itself), so text that is already in the film - subtitles, names - is never cut off; without it the
 * picture is cropped to fill, moved sideways by focus. words writes what is said in the picture; end_card lays the
 * ending over the last 2.5 seconds (most people watch without sound).
 */
export async function cutClip(file: Blob, o: { start: number; end: number; format: ClipFormat; focus: number; fit?: boolean; words?: [string, number, number][]; end_card?: EndCard | null }, onProgress: (share: number) => void): Promise<File> {
  const m = await import("mediabunny");
  const input = new m.Input({ formats: m.ALL_FORMATS, source: new m.BlobSource(file) });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("Filmen kan ikke læses.");
  const W = 1080;
  const H = o.format === "9:16" ? 1920 : 1080;
  const sw = track.displayWidth;
  const sh = track.displayHeight;
  // Cropped: the largest piece of the film with the clip's shape, moved sideways (or up and down) to the focus.
  const cropW = Math.min(sw, (sh * W) / H);
  const cropH = Math.min(sh, (sw * H) / W);
  const left = (sw - cropW) * Math.min(1, Math.max(0, o.focus));
  const top = (sh - cropH) / 2;
  // Whole picture: the film as wide as the clip, a little above the middle, with room for the text under it.
  const fitW = Math.min(W, (H * 0.62 * sw) / sh);
  const fitH = (fitW * sh) / sw;
  const fitX = (W - fitW) / 2;
  const fitY = o.format === "9:16" ? H * 0.42 - fitH / 2 : (H - fitH) / 2 - (H - fitH) * 0.12;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d")!;
  // The blur behind the whole picture: the frame drawn tiny and stretched back up (cheap, and soft enough).
  const tiny = new OffscreenCanvas(36, Math.round((36 * H) / W));
  const tctx = tiny.getContext("2d")!;
  const lines = captionLines(o.words ?? [], o.start, o.end);
  const capY = o.fit ? Math.min(H * 0.93, fitY + fitH + W * 0.11) : H * (H > W ? 0.7 : 0.82);
  const endLen = o.end - o.start >= 8 ? 2.5 : 2;
  let offset: number | null = null;
  const codec = await m.getFirstEncodableVideoCodec(["avc"], { width: W, height: H, bitrate: 6_000_000 });
  if (!codec) throw new Error("Browseren kan ikke lave klippet. Prøv i Chrome.");
  const audio = await m.getFirstEncodableAudioCodec(["aac"], { bitrate: 128_000 });
  const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: "in-memory" }), target: new m.BufferTarget() });
  const conversion = await m.Conversion.init({
    input,
    output,
    tracks: "primary",
    trim: { start: o.start, end: o.end },
    video: {
      codec,
      bitrate: 6_000_000,
      forceTranscode: true,
      processedWidth: W,
      processedHeight: H,
      process: (sample) => {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        if (o.fit) {
          const cw = Math.min(sw, (sh * tiny.width) / tiny.height);
          const ch = (cw * tiny.height) / tiny.width;
          sample.draw(tctx, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, tiny.width, tiny.height);
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(tiny, 0, 0, W, H);
          ctx.fillStyle = "rgba(0,0,0,.35)";
          ctx.fillRect(0, 0, W, H);
          sample.draw(ctx, 0, 0, sw, sh, fitX, fitY, fitW, fitH);
        } else sample.draw(ctx, left, top, cropW, cropH, 0, 0, W, H);
        // The sample's time in the film: decided once, by the first frame, whether times count from the clip's start.
        if (offset === null) offset = sample.timestamp < o.start - 0.25 ? o.start : 0;
        const t = sample.timestamp + offset;
        const into = t - (o.end - endLen);
        const line = lines.find((l) => t >= l.start && t < l.end);
        if (line && !(o.end_card && into > 0.3)) caption(ctx, line.text, W, H, capY);
        if (o.end_card && into > 0) ending(ctx, o.end_card, W, H, Math.min(1, into / 0.5));
        return canvas;
      },
    },
    audio: audio ? { codec: audio, bitrate: 128_000 } : { discard: true },
  });
  if (!conversion.isValid) throw new Error("Klippet kunne ikke laves af den film.");
  conversion.onProgress = (p) => onProgress(p);
  await conversion.execute();
  if (!output.target.buffer) throw new Error("Klippet kunne ikke laves.");
  return new File([output.target.buffer], `klip-${o.format === "9:16" ? "9x16" : "1x1"}-${Math.round(o.start)}.mp4`, { type: "video/mp4" });
}

/** The ending: the picture goes dark navy, and the logo, headline, button and domain slide in (share 0 to 1). */
function ending(ctx: OffscreenCanvasRenderingContext2D, e: EndCard, W: number, H: number, share: number) {
  const k = 1 - Math.pow(1 - share, 3);
  ctx.save();
  ctx.fillStyle = `rgba(18,29,59,${0.88 * k})`;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = k;
  ctx.translate(0, (1 - k) * W * 0.04);
  const size = Math.round(W * (H > W ? 0.075 : 0.068));
  ctx.font = `800 ${size}px "Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif`;
  const title = wrap(ctx, e.title, W * 0.82).slice(0, 3);
  const logoH = e.logo ? Math.min(W * 0.16, (W * 0.5 * e.logo.height) / e.logo.width) : 0;
  const logoW = e.logo ? (logoH * e.logo.width) / e.logo.height : 0;
  const block = (logoH ? logoH + size * 0.9 : 0) + title.length * size * 1.12 + size * 0.8 + size * 1.6 + size * 1.1;
  let y = (H - block) / 2;
  if (e.logo) {
    ctx.drawImage(e.logo, (W - logoW) / 2, y, logoW, logoH);
    y += logoH + size * 0.9;
  }
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const l of title) {
    ctx.fillText(l, W / 2, y);
    y += size * 1.12;
  }
  y += size * 0.8;
  if (e.button) {
    const bs = Math.round(size * 0.6);
    ctx.font = `800 ${bs}px "Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif`;
    const bw = ctx.measureText(e.button).width + bs * 2.4;
    const bh = bs * 2.5;
    ctx.beginPath();
    ctx.roundRect((W - bw) / 2, y, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = "#121D3B";
    ctx.textBaseline = "middle";
    ctx.fillText(e.button, W / 2, y + bh / 2);
    y += bh + size * 0.6;
  }
  if (e.domain) {
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.font = `500 ${Math.round(size * 0.48)}px "Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(e.domain, W / 2, y);
  }
  ctx.restore();
}

function wrap(ctx: OffscreenCanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > max) {
      out.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/** What is said, in short lines of a few words, each shown while it is said. */
function captionLines(words: [string, number, number][], start: number, end: number): { start: number; end: number; text: string }[] {
  const inside = words.filter((w) => w[2] > start && w[1] < end);
  const out: { start: number; end: number; text: string }[] = [];
  let cur: [string, number, number][] = [];
  const flush = () => {
    if (cur.length) out.push({ start: cur[0][1], end: cur[cur.length - 1][2], text: cur.map((w) => w[0]).join(" ") });
    cur = [];
  };
  for (const w of inside) {
    cur.push(w);
    if (cur.map((x) => x[0]).join(" ").length > 26 || /[.!?,]$/.test(w[0])) flush();
  }
  flush();
  // Each line stays until the next one starts, so the text doesn't flicker between words.
  for (let i = 0; i < out.length - 1; i++) out[i].end = Math.max(out[i].end, Math.min(out[i + 1].start, out[i].end + 0.6));
  return out;
}

function caption(ctx: OffscreenCanvasRenderingContext2D, text: string, W: number, H: number, y: number) {
  const size = Math.round(W * 0.062);
  ctx.font = `800 ${size}px "Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.min(W * 0.9, ctx.measureText(text).width + size);
  ctx.fillStyle = "rgba(18,29,59,.82)";
  ctx.beginPath();
  ctx.roundRect((W - w) / 2, y - size * 0.85, w, size * 1.7, size * 0.4);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(text, W / 2, y, W * 0.86);
}

/** One picture from the film at `at` seconds (or its last frame for a shorter film), as a JPEG - the film's still while it loads. */
export async function filmStill(file: Blob, at: number): Promise<File | null> {
  const m = await import("mediabunny");
  const input = new m.Input({ formats: m.ALL_FORMATS, source: new m.BlobSource(file) });
  const track = await input.getPrimaryVideoTrack();
  if (!track) return null;
  const duration = await input.computeDuration();
  const sink = new m.CanvasSink(track, { width: Math.min(1920, track.displayWidth) });
  const got = await sink.getCanvas(Math.max(0, Math.min(at, duration - 0.1)));
  if (!got) return null;
  const c = got.canvas;
  const blob = "convertToBlob" in c ? await c.convertToBlob({ type: "image/jpeg", quality: 0.88 }) : await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
  return blob ? new File([blob], "film-billede.jpg", { type: "image/jpeg" }) : null;
}

/**
 * A picture from a film the browser can play (the chosen file, or the uploaded film's address): seeks a hidden <video>
 * to `at` and draws that frame. The fallback for filmStill, and what "Vælg startbillede" uses on the film it shows.
 */
export async function grabStill(src: Blob | string | HTMLVideoElement, at?: number): Promise<File | null> {
  const own = !(src instanceof HTMLVideoElement);
  const v = own ? document.createElement("video") : src;
  const url = src instanceof Blob ? URL.createObjectURL(src) : null;
  try {
    if (own) {
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      if (typeof src === "string") v.crossOrigin = "anonymous";
      v.src = url ?? (src as string);
      await new Promise<void>((ok, bad) => {
        v.onloadedmetadata = () => ok();
        v.onerror = () => bad(new Error("Filmen kunne ikke læses."));
      });
    }
    if (at !== undefined) {
      const t = Math.max(0, Math.min(at, (v.duration || at + 1) - 0.1));
      if (Math.abs(v.currentTime - t) > 0.01) {
        await new Promise<void>((ok) => {
          v.onseeked = () => ok();
          v.currentTime = t;
        });
      }
    }
    if (v.readyState < 2) await new Promise<void>((ok) => (v.onloadeddata = () => ok()));
    const scale = Math.min(1, 1920 / (v.videoWidth || 1920));
    const c = document.createElement("canvas");
    c.width = Math.round((v.videoWidth || 1280) * scale);
    c.height = Math.round((v.videoHeight || 720) * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
    return blob ? new File([blob], "film-billede.jpg", { type: "image/jpeg" }) : null;
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
    if (own) v.removeAttribute("src");
  }
}
