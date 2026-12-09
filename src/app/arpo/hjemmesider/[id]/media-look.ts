/*
 * What nextviewAI is shown of an ad's own picture or film, made in the browser: the picture (or up to 8 frames taken
 * evenly through the film) as small JPEGs, the size, the length, and a film's sound for ElevenLabs. The film itself
 * never leaves our own storage.
 */

const MAX = 1024;

function toJpeg(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const k = Math.min(1, MAX / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Billedet kunne ikke læses."))), "image/jpeg", 0.82));
}

export type MediaLook = { frames: Blob[]; width: number; height: number; duration: number; audio: Blob | null };

export async function lookAt(url: string, kind: "film" | "billede", onStep: (text: string) => void): Promise<MediaLook> {
  onStep("Henter billedet");
  const r = await fetch(url);
  if (!r.ok) throw new Error("Billedet eller filmen kunne ikke hentes.");
  const blob = await r.blob();
  if (kind === "billede") {
    const bmp = await createImageBitmap(blob);
    return { frames: [await toJpeg(bmp, bmp.width, bmp.height)], width: bmp.width, height: bmp.height, duration: 0, audio: null };
  }
  onStep("Ser filmen igennem");
  const at = URL.createObjectURL(blob);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = at;
    await new Promise<void>((ok, fail) => {
      v.onloadeddata = () => ok();
      v.onerror = () => fail(new Error("Filmen kan ikke læses i browseren."));
    });
    const duration = v.duration || 0;
    const n = Math.max(1, Math.min(8, Math.round(duration / 2) || 1));
    const frames: Blob[] = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? Math.min(1, duration / 2) : 0.3 + ((duration - 0.6) * i) / (n - 1);
      await new Promise<void>((ok) => {
        v.onseeked = () => ok();
        v.currentTime = Math.max(0, Math.min(duration - 0.05, t));
      });
      frames.push(await toJpeg(v, v.videoWidth, v.videoHeight));
    }
    let audio: Blob | null = null;
    try {
      onStep("Tager lyden ud");
      const { filmSound } = await import("./film-shrink");
      audio = (await filmSound(blob, () => {})).audio;
    } catch {
      audio = null; // a film without sound is read from the pictures alone
    }
    return { frames, width: v.videoWidth, height: v.videoHeight, duration, audio };
  } finally {
    URL.revokeObjectURL(at);
  }
}
