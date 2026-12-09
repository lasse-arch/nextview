"use client";

/*
 * Films made fit for the web in the browser, before they are uploaded: a 500 MB
 * film from a camera or an iPhone (.mov) becomes an .mp4 (H.264 + AAC) no wider
 * than the size it is shown at, at a bitrate a phone on 4G can play. Done with
 * WebCodecs (mediabunny), so nothing big ever leaves the computer and no server
 * has to transcode. A film that is already small and an .mp4 is left as it is.
 */

export type FilmSize = "web" | "hd";

/** "web": the film that plays by itself (muted, looping) - light. "hd": the one played with sound on big screens. */
const SIZES: Record<FilmSize, { width: number; bitrate: number; leaveUnder: number }> = {
  web: { width: 1280, bitrate: 2_500_000, leaveUnder: 15_000_000 },
  hd: { width: 1920, bitrate: 6_000_000, leaveUnder: 40_000_000 },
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
  const audio = await m.getFirstEncodableAudioCodec(["aac"], { bitrate: 128_000 });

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

/**
 * A clip for an ad: the piece from start to end, cropped to 9:16 (Reels, Stories) or 1:1 (the feed) around `focus`
 * (0 = left edge, 1 = right edge of the film), in 1080 px, with what is said written in the picture when `words` is
 * given (most people watch without sound).
 */
export async function cutClip(file: Blob, o: { start: number; end: number; format: ClipFormat; focus: number; words?: [string, number, number][] }, onProgress: (share: number) => void): Promise<File> {
  const m = await import("mediabunny");
  const input = new m.Input({ formats: m.ALL_FORMATS, source: new m.BlobSource(file) });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("Filmen kan ikke læses.");
  const W = 1080;
  const H = o.format === "9:16" ? 1920 : 1080;
  const sw = track.displayWidth;
  const sh = track.displayHeight;
  // The largest piece of the film with the clip's shape, moved sideways (or up and down) to the focus.
  const cropW = Math.min(sw, (sh * W) / H);
  const cropH = Math.min(sh, (sw * H) / W);
  const left = (sw - cropW) * Math.min(1, Math.max(0, o.focus));
  const top = (sh - cropH) / 2;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d")!;
  const lines = captionLines(o.words ?? [], o.start, o.end);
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
        sample.draw(ctx, left, top, cropW, cropH, 0, 0, W, H);
        // The sample's time in the film: decided once, by the first frame, whether times count from the clip's start.
        if (offset === null) offset = sample.timestamp < o.start - 0.25 ? o.start : 0;
        const t = sample.timestamp + offset;
        const line = lines.find((l) => t >= l.start && t < l.end);
        if (line) caption(ctx, line.text, W, H);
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

function caption(ctx: OffscreenCanvasRenderingContext2D, text: string, W: number, H: number) {
  const size = Math.round(W * 0.062);
  ctx.font = `800 ${size}px "Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const y = H * (H > W ? 0.7 : 0.82);
  const w = Math.min(W * 0.9, ctx.measureText(text).width + size);
  ctx.fillStyle = "rgba(18,29,59,.82)";
  ctx.beginPath();
  ctx.roundRect((W - w) / 2, y - size * 0.85, w, size * 1.7, size * 0.4);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(text, W / 2, y, W * 0.86);
}
