"use client";

import { useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import type { Finding } from "@/lib/sites/distinct";
import { keptProposal, ProposalBox, type FixAi } from "./proposal";
import { findingKey } from "@/lib/sites/distinct";

export type { FixAi } from "./proposal";

/** Findings nextviewAI can't fix in the content: they take real pictures, design rounds or the team's own judgement. */
const NOT_AI = new Set(["stock", "ai-billede", "egne-billeder", "mix-kopi", "start-design", "retninger", "strategi", "manuelt"]);
export const canSuggest = (f: Finding) => !NOT_AI.has(f.rule.id) && f.rule.stage !== "strategi";

function requestFor(f: Finding, c: SiteContent): string {
  const page = f.page != null ? c.pages.find((p) => p.slug === f.page) : undefined;
  const block = page && f.block != null ? page.blocks[f.block] : undefined;
  return [
    `Lav et forslag, der retter dette fund fra Særpræg-tjekket: "${f.rule.title}".`,
    `Fundet: ${f.detail}`,
    page ? `Siden: /${page.slug}${block ? `, blok nr. ${(f.block ?? 0) + 1} (${block.type})` : ""}.` : "",
    `Hvorfor det er et problem: ${f.rule.why}`,
    "Ret kun det, der skal til for at løse fundet, og sig kort, hvad du har ændret. Kræver det fakta, vi ikke har (fx en e-mail, et tal eller et navn), så find ikke på noget: spørg kort, hvad du mangler.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** "Lav forslag med nextviewAI" under a finding in Særpræg. */
export function FixSuggest({ f, ai }: { f: Finding; ai: FixAi }) {
  const keep = `fund:${findingKey(f)}`;
  // A suggestion made earlier and not yet approved or turned down is shown again.
  const [start, setStart] = useState<string | null>(() => (typeof window !== "undefined" && keptProposal(ai.siteId, keep) ? requestFor(f, ai.c) : null));
  if (!start)
    return (
      <button type="button" className="mt-1.5 text-[12px] font-medium text-[#0071e3] hover:underline" onClick={() => setStart(requestFor(f, ai.c))}>
        Lav forslag med nextviewAI
      </button>
    );
  return (
    <div className="mt-2">
      <ProposalBox ai={ai} start={start} keep={keep} onDone={(used) => !used && setStart(null)} />
    </div>
  );
}
