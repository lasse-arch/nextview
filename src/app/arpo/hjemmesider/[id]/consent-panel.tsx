"use client";

import { useEffect, useState } from "react";
import { consentView, findConsent, type ConsentRow, type ConsentView } from "@/lib/actions/site-consent";
import { Group, input, smallBtn } from "./ui";

/*
 * "Samtykkelog" under Udgivelse: each answer to the published site's cookie banner is kept with a random id from the
 * visitor's browser (no IP address, nothing else about them). Shown only when the site has Google, Meta or LinkedIn.
 */

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Row({ r }: { r: ConsentRow }) {
  return (
    <li className="py-1.5">
      <span className={r.choice !== "nej" ? "text-[#248a3d]" : "text-[#6e6e73]"}>{r.choice === "ja" ? "Ja til alt" : r.choice === "statistik" ? "Kun statistik" : r.choice === "marketing" ? "Kun marketing" : "Nej tak"}</span>
      <span className="text-[#8e8e93]">
        {" "}
        {when(r.at)}, version {r.siteVersion}
      </span>
      <span className="block truncate font-mono text-[11px] text-[#8e8e93]">{r.consentId}</span>
      <span className="block text-[12px] text-[#6e6e73]">{r.services.join(", ")}</span>
    </li>
  );
}

export function ConsentPanel({ siteId }: { siteId: string }) {
  const [view, setView] = useState<ConsentView | null>(null);
  const [id, setId] = useState("");
  const [found, setFound] = useState<ConsentRow[] | null>(null);
  useEffect(() => {
    let live = true;
    consentView(siteId)
      .then((v) => live && setView(v))
      .catch(() => {});
    return () => void (live = false);
  }, [siteId]);
  if (!view || (!view.total && !view.latest.length)) return null;
  const all = view.yes30 + view.no30;
  return (
    <Group title="Samtykkelog" hint="Hvert svar på cookiebanneret gemmes med et tilfældigt id, som den besøgende har i sin browser. Ingen IP-adresse og intet andet om personen. Det er beviset, hvis nogen spørger, hvad de har sagt ja til.">
      <p className="text-[13px] text-[#3a3a3c]">
        Sidste 30 dage: {view.yes30} ja og {view.no30} nej{all ? ` (${Math.round((view.yes30 / all) * 100)} % sagde ja)` : ""}. I alt {view.total} svar.
      </p>
      <ul className="divide-y divide-black/[.05] text-[13px]">
        {view.latest.slice(0, 5).map((r, i) => (
          <Row key={i} r={r} />
        ))}
      </ul>
      <div className="flex gap-1.5">
        <input className={`${input} font-mono text-[13px]`} value={id} onChange={(e) => setId(e.target.value)} placeholder="Samtykke-id" aria-label="Find et samtykke-id" />
        <button type="button" className={`${smallBtn} flex-none`} disabled={!id.trim()} onClick={async () => setFound(await findConsent(siteId, id))}>
          Find
        </button>
      </div>
      {found && (found.length ? <ul className="divide-y divide-black/[.05] text-[13px]">{found.map((r, i) => <Row key={i} r={r} />)}</ul> : <p className="text-[13px] text-[#8e8e93]">Intet svar med det id.</p>)}
    </Group>
  );
}
