import type { SiteContent } from "./content";
import { distinctCheck, type Finding } from "./distinct";
import { strategyGaps, type Strategy } from "./strategy";
import { LAUNCH_CHECKLIST, missingOf } from "./profiles";
import { seoCheck, type SeoFinding } from "./seo";

/*
 * The Website-builder's flow: a site is built in stages, in this order -
 * the kick-off with the customer (checklist, branch profile), then strategy
 * (what it must do), structure, design, content, SEO and measuring, the
 * særpræg check, the customer's review page by page, publishing, and moving and launching on the customer's
 * domain. Each stage is done when its own conditions hold, so the list of
 * sites and the editor's menu show where every site is without anyone
 * ticking boxes. Pure code: the editor runs it on every change.
 */

export const STAGES = [
  ["opstart", "Opstart"],
  ["strategi", "Strategi"],
  ["struktur", "Struktur"],
  ["design", "Design"],
  ["indhold", "Indhold"],
  ["seo", "SEO og måling"],
  ["saerpraeg", "Særpræg"],
  ["gennemsyn", "Kundens gennemsyn"],
  ["udgiv", "Udgivelse"],
  ["lancering", "Flytning og lancering"],
] as const;
export type FlowStage = (typeof STAGES)[number][0];

export type FlowState = { done: Record<FlowStage, boolean>; current: FlowStage | "live"; findings: Finding[]; red: number; yellow: number; seo: SeoFinding[]; seoRed: number };

/**
 * live.own: our own site (no customer) has no kick-off, design approval or review; live.designApproved: the customer
 * approved an udkast (lib/sites/design.ts); live.siteApproved: the customer approved the whole site in a review (lib/sites/review.ts).
 */
export function flowOf(content: SiteContent, strategy: Strategy, live: { liveVersion: number | null; latest: number; hasDraft: boolean; own?: boolean; designApproved?: boolean; siteApproved?: boolean }): FlowState {
  const findings = distinctCheck(content, strategy);
  const red = findings.filter((f) => f.rule.level === "red");
  const redIn = (stage: string) => red.some((f) => f.rule.stage === stage);
  const pages = content.pages ?? [];
  const ob = strategy.onboarding;
  const seo = seoCheck(content, strategy);
  const seoRed = seo.filter((f) => f.level === "red").length;
  const done: Record<FlowStage, boolean> = {
    // Kick-off: the meeting held, a branch profile chosen and nothing on the checklist still missing.
    opstart: Boolean(live.own) || (Boolean(ob.meeting) && Boolean(strategy.profile) && missingOf(ob).length === 0),
    strategi: strategyGaps(strategy).length === 0,
    struktur: pages.length > 0 && pages.every((p) => p.title.trim() && p.description.trim().length >= 50) && pages.some((p) => p.nav) && (pages.find((p) => p.slug === "")?.blocks.length ?? 0) >= 2,
    // Design: a direction made our own, and - for a customer - approved by them (a round, or noted under Opstart).
    design: content.theme !== "start" && !redIn("design") && (Boolean(live.own) || Boolean(live.designApproved) || Boolean(ob.designApproved.trim())),
    indhold: !redIn("indhold") && pages.every((p) => p.blocks.length >= 2 || p.blocks.some((b) => b.type === "contact")),
    seo: seoRed === 0,
    saerpraeg: red.length === 0,
    // The customer went through it and approved the whole site (or approved it some other way, ticked under Flytning og lancering).
    gennemsyn: Boolean(live.own) || Boolean(live.siteApproved) || Boolean(ob.launch.godkendt),
    udgiv: live.liveVersion !== null && live.liveVersion === live.latest && !live.hasDraft,
    // Launched: every item on the launch checklist ticked, the 30-day watch included.
    lancering: LAUNCH_CHECKLIST.every((x) => Boolean(ob.launch[x.key]) || (x.key === "godkendt" && Boolean(live.siteApproved))),
  };
  const current = STAGES.find(([s]) => !done[s])?.[0] ?? "live";
  return { done, current, findings, red: red.length, yellow: findings.length - red.length, seo, seoRed };
}
