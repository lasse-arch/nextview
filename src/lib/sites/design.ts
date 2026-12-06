import type { SiteContent } from "./content";
import { pageLabel } from "./content";
import { MAIN_ACTIONS, type Strategy } from "./strategy";

/*
 * Designudkast: the design is agreed with the customer in rounds, each sent
 * from the Website-builder's Design stage and seen by the customer on a secret
 * link (/udkast/<token>, notes only) or their own login (/kunde, where the one
 * who may approve answers):
 *   1. the brief - one page saying what we have understood - to approve,
 *   2. two or three directions side by side on phones - to choose one,
 *   3. udkast 1, runde 2, 3 ... in the chosen direction - to approve or note
 *      what should change.
 * Each round keeps a copy of what was sent. Pure code (editor, pages, server).
 */

export type RoundKind = "brief" | "retninger" | "udkast";
export const ROUND_NAMES: Record<RoundKind, string> = { brief: "Brief", retninger: "Retninger", udkast: "Udkast" };
export type BriefRow = { label: string; text: string };

export type DesignNote = { id: string; round: number; direction: string | null; page: string | null; spot: string | null; text: string; author: string | null; status: "ny" | "rettet" | "ikke"; at: string };
export type DesignRound = {
  id: string;
  number: number;
  kind: RoundKind;
  message: string | null;
  brief: BriefRow[] | null;
  /** Theme key and the name it had when sent. */
  directions: { key: string; name: string; note: string }[];
  sentAt: string;
  sentByName: string | null;
  deadline: string | null;
  answer: "godkendt" | "valgt" | null;
  chosen: string | null;
  answeredAt: string | null;
  answeredByName: string | null;
};

/** Three days to answer a round. */
export const ANSWER_DAYS = 3;

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });

/** The one-page brief: what the strategy and the brief's own fields say, in the customer's words where we have them. */
export function briefRows(s: Strategy, c: SiteContent): BriefRow[] {
  const action = MAIN_ACTIONS.find(([k]) => k === s.mainAction)?.[1];
  const nav = (c.pages ?? []).filter((p) => p.nav || p.slug === "").map(pageLabel);
  const rows: BriefRow[] = [
    { label: "Målet med siden", text: s.goal },
    { label: "Hvem siden er til", text: s.audience },
    { label: "Det vigtigste, en besøgende skal gøre", text: [action, s.mainActionNote].filter(Boolean).join(": ") },
    { label: "Det, der gør jer særlige", text: s.special.filter((x) => x.trim()).join("\n") },
    { label: "Sådan taler I", text: s.voice },
    { label: "Sådan skal siden føles", text: s.brief.feel },
    { label: "Det skal bruges", text: [s.brief.must, s.brandColors.length ? `Jeres farver: ${s.brandColors.join(", ")}` : ""].filter(Boolean).join("\n") },
    { label: "Det må siden ikke ligne", text: [s.brief.never, s.avoid.length ? `Ord, I ikke vil have på siden: ${s.avoid.join(", ")}` : ""].filter(Boolean).join("\n") },
    { label: "Sider, I kan lide", text: s.references },
    { label: "Dem, I skal skille jer ud fra", text: s.competitors },
    { label: "Siderne", text: nav.join(", ") },
    { label: "Designet godkendt senest", text: s.brief.deadline ? day(s.brief.deadline) : "" },
  ];
  return rows.map((r) => ({ label: r.label, text: r.text.trim() })).filter((r) => r.text);
}

/** What the brief still lacks before it is worth sending. */
export function briefGaps(s: Strategy): string[] {
  return [!s.goal.trim() && "målet", !s.audience.trim() && "målgruppen", !s.mainAction && "hovedhandlingen", !s.brief.feel.trim() && "følelsen (tre ord)"].filter((x): x is string => Boolean(x));
}

/** Enough of a round to tell where the design is (a database row will do). */
type RoundLite = { kind: string; answer: string | null; number: number };

export const designApproved = (rounds: Omit<RoundLite, "number">[]) => rounds.some((r) => r.kind === "udkast" && r.answer === "godkendt");

/** Where the design is: Brief, Retning valgt, Udkast 1, Runde 2 ... Godkendt - the step being worked on (index in DESIGN_STEPS; all done = its length) and whether the customer has the ball. */
export function designStatus(rounds: RoundLite[]): { label: string; step: number; waiting: boolean } {
  const last = rounds.reduce<(typeof rounds)[number] | null>((a, r) => (!a || r.number > a.number ? r : a), null);
  const waiting = Boolean(last && !last.answer);
  if (designApproved(rounds)) return { label: "Godkendt", step: DESIGN_STEPS.length, waiting: false };
  const drafts = rounds.filter((r) => r.kind === "udkast").length;
  if (drafts) return { label: drafts === 1 ? "Udkast 1" : `Runde ${drafts}`, step: drafts === 1 ? 2 : 3, waiting };
  if (rounds.some((r) => r.kind === "retninger" && r.answer)) return { label: "Retning valgt", step: 2, waiting: false };
  if (rounds.some((r) => r.kind === "retninger")) return { label: "Retninger sendt", step: 1, waiting };
  if (rounds.some((r) => r.kind === "brief" && r.answer)) return { label: "Brief godkendt", step: 1, waiting: false };
  return { label: rounds.length ? "Brief sendt" : "Brief", step: 0, waiting };
}

/** A round's name for people: Briefen, Retningerne, Udkast 1, Runde 2, Runde 3 ... (the udkast rounds counted on their own). */
export function roundName(r: { kind: string; number: number }, rounds: { kind: string; number: number }[]): string {
  if (r.kind === "brief") return "Briefen";
  if (r.kind === "retninger") return "Retningerne";
  const n = rounds.filter((x) => x.kind === "udkast" && x.number <= r.number).length;
  return n <= 1 ? "Udkast 1" : `Runde ${n}`;
}

export const DESIGN_STEPS = ["Brief", "Retning valgt", "Udkast 1", "Runder", "Godkendt"];

/** A round row as the pages use it (dates as text, unknown values dropped). */
export function roundOf(r: { id: string; number: number; kind: string; message: string | null; brief: unknown; content: unknown; directions: string[]; createdAt: Date; sentByName: string | null; deadline: Date | null; answer: string | null; chosen: string | null; answeredAt: Date | null; answeredByName: string | null }): DesignRound {
  const themes = ((r.content as SiteContent | null)?.themes ?? {}) as SiteContent["themes"];
  return {
    id: r.id,
    number: r.number,
    kind: (["brief", "retninger", "udkast"].includes(r.kind) ? r.kind : "udkast") as RoundKind,
    message: r.message,
    brief: Array.isArray(r.brief) ? (r.brief as BriefRow[]) : null,
    directions: r.directions.map((key) => ({ key, name: themes[key]?.name ?? key, note: themes[key]?.note ?? "" })),
    sentAt: r.createdAt.toISOString(),
    sentByName: r.sentByName,
    deadline: r.deadline?.toISOString() ?? null,
    answer: r.answer === "godkendt" || r.answer === "valgt" ? r.answer : null,
    chosen: r.chosen,
    answeredAt: r.answeredAt?.toISOString() ?? null,
    answeredByName: r.answeredByName,
  };
}

export const noteOf = (n: { id: string; round: { number: number }; direction: string | null; page: string | null; spot: string | null; text: string; author: string | null; status: string; createdAt: Date }): DesignNote => ({
  id: n.id,
  round: n.round.number,
  direction: n.direction,
  page: n.page,
  spot: n.spot,
  text: n.text,
  author: n.author,
  status: n.status === "rettet" || n.status === "ikke" ? n.status : "ny",
  at: n.createdAt.toISOString(),
});
