import type { SiteContent } from "./content";
import { distinctCheck, findingKey, type Finding } from "./distinct";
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
  // Warnings the team has kept as they are ("Det er fint") no longer count; red ones always do.
  const fine = new Set(strategy.fine ?? []);
  const findings = distinctCheck(content, strategy).filter((f) => f.rule.level === "red" || !fine.has(findingKey(f)));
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

/** The menu's names: what you do there, in plain words (lib/sites/flow.ts STAGES keeps the short ones for lists). */
export const STAGE_LABEL: Record<FlowStage, string> = {
  opstart: "Opstart",
  strategi: "Strategi",
  struktur: "Menu og sider",
  design: "Design",
  indhold: "Sider og tekster",
  seo: "SEO og måling",
  saerpraeg: "Klar til udgivelse",
  gennemsyn: "Kundens gennemsyn",
  udgiv: "Udgivelse",
  lancering: "Flytning og lancering",
};

/**
 * What a stage still needs before it counts as done - the same conditions as flowOf, said as things to do, so the
 * guide on top of each stage tells the team exactly what is left. Empty = done.
 */
export function stageTodo(stage: FlowStage, content: SiteContent, strategy: Strategy, live: Parameters<typeof flowOf>[2], state: FlowState): string[] {
  if (state.done[stage]) return [];
  const ob = strategy.onboarding;
  const pages = content.pages ?? [];
  const redIn = (s: string) => state.findings.filter((f) => f.rule.level === "red" && f.rule.stage === s).length;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  switch (stage) {
    case "opstart": {
      const missing = missingOf(ob).length;
      return [
        !strategy.profile && "Vælg kundens branche (giver menu, forside og tjekliste at starte fra)",
        !ob.meeting && "Hold opstartsmødet og skriv datoen ind",
        missing > 0 && `Få ${n(missing, "punkt", "punkter")} på tjeklisten på plads (modtaget eller ikke relevant)`,
      ].filter((x): x is string => Boolean(x));
    }
    case "strategi":
      return strategyGaps(strategy).map((g) => `Skriv ${g}`);
    case "struktur": {
      const thin = pages.filter((p) => !p.title.trim() || p.description.trim().length < 50).length;
      return [
        pages.length === 0 && "Lav sidens første side",
        thin > 0 && `Giv ${n(thin, "side", "sider")} en titel og en beskrivelse på mindst 50 tegn`,
        pages.length > 0 && !pages.some((p) => p.nav) && "Sæt mindst én side i menuen",
        (pages.find((p) => p.slug === "")?.blocks.length ?? 0) < 2 && "Giv forsiden mindst to afsnit",
      ].filter((x): x is string => Boolean(x));
    }
    case "design":
      return [
        content.theme === "start" && "Vælg en retning og gør den til kundens egen",
        redIn("design") > 0 && `Ret ${n(redIn("design"), "rødt punkt", "røde punkter")} om design (se Klar til udgivelse)`,
        !live.own && !live.designApproved && !ob.designApproved.trim() && "Få kunden til at godkende designet (send et udkast under Med kunden)",
      ].filter((x): x is string => Boolean(x));
    case "indhold": {
      const empty = pages.filter((p) => p.blocks.length < 2 && !p.blocks.some((b) => b.type === "contact")).length;
      return [
        empty > 0 && `Fyld ${n(empty, "side", "sider")} ud med mindst to afsnit`,
        redIn("indhold") > 0 && `Ret ${n(redIn("indhold"), "rødt punkt", "røde punkter")} i teksterne (se Klar til udgivelse)`,
      ].filter((x): x is string => Boolean(x));
    }
    case "seo":
      return [`Ret ${n(state.seoRed, "rødt SEO-punkt", "røde SEO-punkter")}`];
    case "saerpraeg":
      return [`Ret ${n(state.red, "rødt punkt", "røde punkter")}, så siden ikke ligner alle andre`];
    case "gennemsyn":
      return ["Send siden til kunden og få den godkendt"];
    case "udgiv":
      return [live.liveVersion === null ? "Udgiv siden første gang" : "Udgiv de seneste ændringer"];
    case "lancering": {
      const left = LAUNCH_CHECKLIST.filter((x) => !ob.launch[x.key] && !(x.key === "godkendt" && live.siteApproved)).length;
      return [`Sæt flueben ved ${n(left, "punkt", "punkter")} på lanceringslisten`];
    }
  }
}
