/*
 * What is said in a film (the words with times, from ElevenLabs) as sentences, and clips moved to whole sentences:
 * an ad that starts or stops in the middle of a sentence doesn't make sense. Used by nextviewAI's clip suggestions
 * (server) and by the clip tool when someone moves a clip's start or end by hand (browser).
 */

export type Word = [string, number, number];
export type Sentence = { start: number; end: number; text: string };

/** The words as sentences: a sentence ends at . ! ?, at a pause of more than a second, or after 40 words. */
export function sentencesOf(words: Word[]): Sentence[] {
  const out: Sentence[] = [];
  let cur: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    cur.push(w);
    const pause = i + 1 < words.length && words[i + 1][1] - w[2] > 1;
    if (/[.!?]["»”]?$/.test(w[0]) || cur.length >= 40 || pause) {
      out.push({ start: cur[0][1], end: cur[cur.length - 1][2], text: cur.map((x) => x[0]).join(" ") });
      cur = [];
    }
  }
  if (cur.length) out.push({ start: cur[0][1], end: cur[cur.length - 1][2], text: cur.map((x) => x[0]).join(" ") });
  return out;
}

/**
 * The clip moved to whole sentences: it starts where the sentence nearest its start begins and ends where the
 * sentence nearest its end stops, with a little air on both sides (never into the next word). Without words (a
 * film with no speech) the clip stays as it is.
 */
export function toSentences(words: Word[], start: number, end: number, duration: number): { start: number; end: number } {
  const list = sentencesOf(words);
  if (!list.length) return { start, end };
  const first = list.reduce((a, b) => (Math.abs(b.start - start) < Math.abs(a.start - start) ? b : a));
  const later = list.filter((x) => x.end > first.start);
  const last = later.reduce((a, b) => (Math.abs(b.end - end) < Math.abs(a.end - end) ? b : a), later[0]);
  const before = words.filter((w) => w[2] <= first.start).pop();
  const after = words.find((w) => w[1] >= last.end);
  const s = Math.max(0, before ? Math.max(before[2] + 0.05, first.start - 0.3) : first.start - 0.3);
  const e = Math.min(duration || last.end + 1, after ? Math.min(after[1] - 0.05, last.end + 0.6) : last.end + 0.6);
  return { start: Math.round(s * 10) / 10, end: Math.round(Math.max(e, s + 1) * 10) / 10 };
}

/** The lengths an ad film can have, in seconds, with what they are for. */
export const CLIP_LENGTHS = [
  [6, "6-10 sek.", "Kort og fængende, til Reels og Stories"],
  [15, "ca. 15 sek.", "Anbefalet: Metas eget råd for Reels, Stories og feed"],
  [30, "ca. 30 sek.", "Når der skal fortælles lidt mere"],
  [60, "op til 60 sek.", "Til dem, der allerede kender jer (retargeting)"],
] as const;
export type ClipLength = (typeof CLIP_LENGTHS)[number][0];
export const lengthRange = (l: ClipLength): [number, number] => (l === 6 ? [5, 10] : l === 15 ? [11, 18] : l === 30 ? [24, 35] : [40, 60]);
