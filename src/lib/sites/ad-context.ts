import type { SiteContent } from "@/lib/sites/content";
import { MAIN_ACTIONS, type Strategy } from "@/lib/sites/strategy";

/* What nextviewAI is told about the customer when it works on ads (the ad plan, and writing an ad from a picture or film). */

/** The customer and the strategy as lines for nextviewAI's message. */
export function aboutCustomer(content: SiteContent, name: string, s: Strategy): string[] {
  const action = MAIN_ACTIONS.find(([k]) => k === s.mainAction)?.[1] ?? "";
  return [
    `Kunden: ${content.business?.name || name}${content.business?.kind ? ` (${content.business.kind})` : ""}`,
    content.business?.about ? `Om dem: ${content.business.about.slice(0, 1200)}` : "",
    content.business?.address?.city ? `By: ${content.business.address.city}` : "",
    content.business?.facts?.length ? `Fakta: ${content.business.facts.slice(0, 12).join("; ")}` : "",
    `Domæne: ${content.domain || "(ikke sat)"}`,
    s.profile ? `Brancheprofil: ${s.profile}` : "",
    "<strategi>",
    `Mål: ${s.goal || "(ikke skrevet)"}`,
    `Målgruppe: ${s.audience || "(ikke skrevet)"}`,
    `Hovedhandling: ${action || "(ikke valgt)"}${s.mainActionNote ? ` (${s.mainActionNote})` : ""}`,
    `Det der adskiller dem:\n${s.special.map((x) => `- ${x}`).join("\n") || "(ikke skrevet)"}`,
    `Beviser: ${s.proof || "(ingen)"}`,
    `Stemme: ${s.voice || "(ikke skrevet)"}`,
    `Undgå: ${s.avoid.join(", ") || "(intet)"}`,
    `Konkurrenter: ${s.competitors || "(ikke skrevet)"}`,
    `Søgeord: ${s.keywords.join(", ") || "(ingen)"}`,
    "</strategi>",
  ].filter(Boolean);
}
