"use client";

import { useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { openLandings, type SeoFinding } from "@/lib/sites/seo";
import type { Strategy } from "@/lib/sites/strategy";
import { keptProposal, ProposalBox, type FixAi } from "./proposal";
import type { Edit, Go } from "./stages";
import { Group, smallBtn } from "./ui";

/*
 * The SEO check in "Tjek og ret" - the one place SEO points are fixed before the site goes out. It is the live check
 * (lib/sites/seo.ts), so a point disappears the moment it is fixed. Every point can be handed to nextviewAI as a
 * suggestion the team approves; campaign pages Google can see are hidden with one click.
 */

const keyOf = (f: SeoFinding) => `seo:${f.page ?? ""}:${f.text}`.slice(0, 300);

export function SeoCheck({ findings, c, s, edit, go, ai }: { findings: SeoFinding[]; c: SiteContent; s: Strategy; edit: Edit; go: Go; ai?: FixAi }) {
  const landings = new Set(openLandings(c, s).map((p) => p.slug));
  const red = findings.filter((f) => f.level === "red");
  const yellow = findings.filter((f) => f.level === "yellow");
  const hide = (slugs: string[]) => edit((d) => d.pages.forEach((p) => void (slugs.includes(p.slug) && (p.noindex = true))));
  if (!findings.length)
    return (
      <Group title="SEO">
        <p className="text-[13px] text-[#1e7a36]">Ingen SEO-fejl. Titler, beskrivelser, overskrifter og søgeord er på plads.</p>
      </Group>
    );
  const row = (f: SeoFinding) => <SeoRow key={keyOf(f)} f={f} landing={f.page != null && landings.has(f.page)} hide={hide} go={go} ai={ai} />;
  return (
    <Group title={`SEO (${red.length} skal rettes, ${yellow.length} råd)`} hint="Tjekket opdaterer sig selv: et punkt forsvinder, så snart det er rettet. Titler og beskrivelser kan også rettes direkte under Google og måling.">
      {landings.size > 1 && (
        <button type="button" className={smallBtn} onClick={() => hide([...landings])}>
          Skjul alle {landings.size} kampagnesider for Google
        </button>
      )}
      <div className="space-y-3">
        {red.map(row)}
        {yellow.map(row)}
      </div>
    </Group>
  );
}

function SeoRow({ f, landing, hide, go, ai }: { f: SeoFinding; landing: boolean; hide: (slugs: string[]) => void; go: Go; ai?: FixAi }) {
  const keep = keyOf(f);
  const [asking, setAsking] = useState(() => Boolean(ai) && typeof window !== "undefined" && Boolean(ai && keptProposal(ai.siteId, keep)));
  const request = [
    `Ret dette punkt fra SEO-tjekket: "${f.text}".`,
    f.page != null ? `Det gælder siden /${f.page}.` : "Det gælder hele siden.",
    "Ret kun det, der skal til (titel, beskrivelse til Google, overskrift eller tekst). Lad alle andre tekster stå, og bevar **fed** og *kursiv*. Titler 30-60 tegn, beskrivelser 120-160 tegn, og hver side sin egen. Find ikke på fakta. Sig til sidst kort, hvad du har ændret.",
  ].join("\n");
  return (
    <div className="flex items-start gap-2.5">
      <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${f.level === "red" ? "bg-[#ff3b30]" : "bg-[#ff9500]"}`} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] leading-snug">{f.text}</div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {landing ? (
            <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => f.page != null && hide([f.page])}>
              Skjul for Google
            </button>
          ) : (
            ai &&
            !asking && (
              <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => setAsking(true)}>
                Ret med nextviewAI
              </button>
            )
          )}
          <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => go("seo", f.page != null ? { page: f.page } : undefined)}>
            Ret selv
          </button>
        </div>
        {ai && asking && !landing && (
          <div className="mt-2">
            <ProposalBox ai={ai} keep={keep} start={request} onDone={(used) => !used && setAsking(false)} />
          </div>
        )}
      </div>
    </div>
  );
}
