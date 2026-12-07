import type { Block } from "../../../schema";
/** A section block of the skin (src/schema.ts, type "section"). */
export type Section = Extract<Block, { type: "section" }>;
export type Item = Section["items"][number];
/** The variant's words: "pt0" (no space over it), "pts" (little space over it), and each template's own. */
export const has = (b: Section, word: string) => (b.variant ?? "").split(/\s+/).includes(word);
/** The section's classes: its own, the soft background, and the space over it. */
export const sec = (b: Section, ...own: string[]) => ["sec", ...own, { soft: b.tone === "soft", "on-navy": b.tone === "dark", pt0: has(b, "pt0"), pts: has(b, "pts") }];
