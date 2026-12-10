/*
 * SEO-overvågning (the Website-builder, after launch): once a week - or when
 * the team asks - Arpo looks at a live site again and the SEO agent says what
 * to do next. A watch (SiteSeoCheck, run by lib/sites/seo-watch-run.ts) holds:
 *  - the site read again with the SEO analysis's own checks (technical, SEO, GEO),
 *  - Google Search Console's numbers when the customer's property lets Arpo
 *    read them: searches, clicks, average place, now against the 28 days before,
 *  - where the site comes in web search for each of the strategy's search words
 *    (Claude's web search - not Google's own list; Google's places come from
 *    Search Console),
 *  - whether AI answers name the customer: the watch's questions asked to
 *    Claude with web search, as a person would ask, and which sources and
 *    competitors the answer used,
 *  - and the agent's summary.
 * The agent's suggestions are cards (SiteSeoCard): what, why, how and the
 * expected effect, some with a fix for the draft or a brief for a new page;
 * the team puts them in, does them or turns them down, and a later watch
 * writes what they gave. Nothing goes to the customer from here.
 * Pure code (editor and server).
 */

import type { LearningRow, PageRest, SiteChangeView } from "./seo-changes";

export type GscQuery = { query: string; clicks: number; impressions: number; position: number; prevPosition: number | null; prevClicks: number | null };
export type GscPage = { url: string; clicks: number; impressions: number; position: number; prevClicks: number | null; prevImpressions: number | null };
export type GscReport =
  | { state: "off" }
  | { state: "no-access" }
  | { state: "error"; property?: string; error: string }
  | { state: "ok"; property: string; from: string; to: string; totals: { clicks: number; impressions: number; prevClicks: number; prevImpressions: number }; queries: GscQuery[]; pages: GscPage[] };

/** One search word in web search: where the site came in (1-based, null = not in the results) and who came first. */
export type WebRank = { query: string; position: number | null; top: { title: string; host: string }[]; /** The customer's page that came in (its path), when one did. */ page?: string | null };

/** One question asked to an AI assistant with web search. */
export type AiAnswer = {
  question: string;
  /** Which assistant answered (lib/sites/geo-engines.ts for the others). */
  engine: "claude" | "chatgpt" | "perplexity" | "gemini";
  /** The customer's name or address is in the answer. */
  mentioned: boolean;
  /** One of the customer's pages is among the answer's sources. */
  cited: boolean;
  /** The answer's sources, most used first (hosts). */
  sources: string[];
  /** Competitors the answer names or uses as a source. */
  rivals: string[];
  /** The answer's start, or the lines around the customer's name (for the team). */
  excerpt: string;
  /** The customer's own pages among the sources (paths). */
  pages?: string[];
};

export type TechIssue = { area: string; severity: string; title: string; pages: number; /** The pages it was found on (paths, the first 20). */ paths?: string[] };

export type SeoCheckResult = {
  url: string;
  host: string;
  /** The questions asked this time (the strategy's, or written by the agent from the search words). */
  questions: string[];
  issues: TechIssue[];
  scores: { seo: number; geo: number; tech: number; content: number; total: number } | null;
  pagespeed: number | null;
  gsc: GscReport;
  ranks: WebRank[];
  ai: AiAnswer[];
  /** Competitors seen most in the searches and answers (hosts, with how often). */
  rivalsSeen: { host: string; count: number }[];
  /** What failed along the way, so the rest could still be used. */
  notes: string[];
};

export type SeoFix = { slug: string; title: string; description: string };
export type SeoBrief = {
  /** The new page's address (without /) and its text in Google. */
  slug: string;
  title: string;
  description: string;
  h1: string;
  /** The search word or question it is for. */
  keyword: string;
  /** Who searches for it, and what they want to know. */
  intent: string;
  /** The page's sections (h2), in order. */
  outline: string[];
  /** Questions the page answers (for the FAQ block - the answers come from the customer). */
  questions: string[];
  /** Facts we need from the customer before it can be written. */
  facts: string[];
  /** Existing pages it should link to and from (slugs). */
  links: string[];
};

export type CardStatus = "ny" | "lagt-ind" | "udfoert" | "afvist";
export type CardArea = "seo" | "geo" | "indhold" | "teknik";
export type SeoCard = {
  id: string;
  area: CardArea;
  priority: number;
  title: string;
  why: string;
  how: string;
  effect: string;
  fix: SeoFix | null;
  brief: SeoBrief | null;
  status: CardStatus;
  doneByName: string | null;
  doneAt: string | null;
  outcome: string | null;
  /** The page it is about ("" = the front page), null = the whole site or a new page. */
  slug: string | null;
  createdAt: string;
};

export type SeoCheckLite = { id: string; status: "RUNNING" | "DONE" | "FAILED"; trigger: string; error: string | null; summary: string | null; at: string; by: string | null };
export type { GoalView } from "./goals-shared";
import type { GoalView } from "./goals-shared";
export type WatchData = { checks: SeoCheckLite[]; latest: (SeoCheckLite & { result: SeoCheckResult }) | null; history: { at: string; ranks: WebRank[]; ai: AiAnswer[]; gsc: { clicks: number; impressions: number } | null }[]; cards: SeoCard[]; account: string | null; changes: SiteChangeView[]; rest: PageRest[]; learning: LearningRow[]; google: GoogleRanks; goals: GoalView[] };

/** Google's own places, day by day (DataForSEO, lib/sites/site-ranks.ts), and the words' monthly searches. */
export type GoogleRanks = {
  ready: boolean;
  daily: Record<string, { day: string; position: number | null }[]>;
  volumes: Record<string, number | null>;
  /** The newest phone measurement per word, searched from `place` (Google's name for the town, or "Danmark"). */
  phone: { place: string | null; words: Record<string, PhoneRank> };
};

/** A word on a phone from the customer's town: the first page, the map results and Google's AI answer. */
export type PhoneRank = { position: number | null; mapShown: boolean; mapPosition: number | null; aiShown: boolean; aiCited: boolean };

export const CARD_AREAS: Record<CardArea, string> = { seo: "SEO", geo: "AI-svar", indhold: "Indhold", teknik: "Teknik" };
export const CARD_STATUS: Record<CardStatus, string> = { ny: "Ny", "lagt-ind": "Lagt i kladden", udfoert: "Udført", afvist: "Fravalgt" };

/** A run that never finished (the function was stopped) counts as failed after this. */
export const WATCH_STALE_MS = 8 * 60_000;
/** The weekly watch: a site is due when its last watch is older than this. */
export const WATCH_EVERY_MS = 6.5 * 86_400_000;
/** At most this many search words and questions per watch (each is a search). */
export const MAX_RANK_WORDS = 8;
export const MAX_QUESTIONS = 5;

/** The same suggestion, whatever its numbers this week. */
export const cardKey = (title: string) =>
  title
    .toLowerCase()
    .replace(/\d+([.,]\d+)?/g, "#")
    .replace(/[^a-zæøå# ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

export const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

/** Share of answers that name the customer, 0-100 (null without answers). */
export const ENGINE_NAMES: Record<AiAnswer["engine"], string> = { claude: "Claude", chatgpt: "ChatGPT", perplexity: "Perplexity", gemini: "Gemini" };

export const aiShare = (ai: AiAnswer[]) => (ai.length ? Math.round((ai.filter((a) => a.mentioned || a.cited).length / ai.length) * 100) : null);

export function checkState(c: { status: string; createdAt: Date }): "RUNNING" | "DONE" | "FAILED" {
  if (c.status === "RUNNING" && Date.now() - c.createdAt.getTime() > WATCH_STALE_MS) return "FAILED";
  return c.status === "DONE" ? "DONE" : c.status === "FAILED" ? "FAILED" : "RUNNING";
}
