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
