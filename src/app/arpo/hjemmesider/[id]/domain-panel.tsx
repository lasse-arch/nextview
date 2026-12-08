"use client";

import { useEffect, useState, useTransition } from "react";
import { connectSiteDomain, getSiteDomain, makeSiteDomainRecords, recheckSiteDomain } from "@/lib/actions/site-domain";
import type { DomainView, NameView } from "@/lib/sites/domain";
import { Group, smallBtn } from "./ui";

/*
 * Kundedomænet in Lancering: the domain on Cloudflare (and its certificate),
 * the DNS as it is and as it must be, and the mail's MX/SPF to keep.
 */

const SSL: Record<string, string> = { active: "Certifikat klar", pending_validation: "Certifikat venter på DNS", pending: "Certifikat på vej", initializing: "Certifikat på vej" };

function Dot({ tone }: { tone: "green" | "yellow" | "gray" | "red" }) {
  const c = { green: "bg-[#34c759]", yellow: "bg-[#ff9f0a]", gray: "bg-[#c7c7cc]", red: "bg-[#ff3b30]" }[tone];
  return <span aria-hidden className={`mt-1.5 inline-block h-2 w-2 flex-none rounded-full ${c}`} />;
}

function NameRow({ n, target }: { n: NameView; target: string }) {
  const tone = n.pages?.status === "active" && n.here ? "green" : n.pages?.error ? "red" : n.pages ? "yellow" : "gray";
  const state = !n.pages ? "Ikke tilknyttet projektet endnu" : n.pages.status === "active" ? (n.here ? "Peger på den nye side" : "Aktiv hos Cloudflare") : n.here ? "DNS peger rigtigt, Cloudflare tjekker" : "Venter på DNS";
  return (
    <li className="flex gap-2.5 py-2">
      <Dot tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-mono text-[13px] font-medium">{n.name}</span>
          <span className="text-[13px] text-[#6e6e73]">{state}</span>
          {n.pages?.ssl && <span className="text-[12px] text-[#8e8e93]">{SSL[n.pages.ssl] ?? `Certifikat: ${n.pages.ssl}`}</span>}
        </div>
        <div className="mt-0.5 text-[12px] text-[#8e8e93]">
          Nu: {n.now.length ? n.now.slice(0, 3).map((a) => `${a.type} ${a.data}`).join(", ") : "ingen poster"}
          {!n.here && (
            <>
              . Skal være: <span className="font-mono">CNAME {target}</span>
            </>
          )}
        </div>
        {n.pages?.error && <div className="mt-0.5 text-[12px] text-[#b3261e]">{n.pages.error}</div>}
      </div>
    </li>
  );
}

export function DomainPanel({ siteId }: { siteId: string }) {
  const [view, setView] = useState<DomainView | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = () =>
    start(async () => {
      const r = await getSiteDomain(siteId).catch(() => null);
      if (r?.ok) setView(r.view);
      else setMsg(r && !r.ok ? r.error : "Kunne ikke hente domænet.");
    });
  useEffect(load, [siteId]);
  const run = (fn: () => Promise<{ ok: true; note?: string } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      setMsg(null);
      const r = await fn().catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
      setMsg(r.ok ? r.note || done : r.error);
      const v = await getSiteDomain(siteId).catch(() => null);
      if (v?.ok) setView(v.view);
    });

  if (!view) return <Group title="Kundens domæne">{msg ? <p className="text-[13px] text-[#b3261e]">{msg}</p> : <p className="text-[14px] text-[#8e8e93]">Henter…</p>}</Group>;
  if (!view.domain) return <Group title="Kundens domæne"><p className="text-[14px] text-[#6e6e73]">Skriv kundens domæne under Indstillinger, så kan det sættes op her.</p></Group>;

  const connected = view.names.every((n) => n.pages);
  const done = view.names.every((n) => n.pages?.status === "active" && n.here);
  return (
    <Group
      title="Kundens domæne"
      hint="Domænet og www kobles på siden hos Cloudflare, som laver certifikatet (https) af sig selv, når DNS peger rigtigt. Mailen rører vi ikke: MX og SPF står her, så de kan sættes ind igen, hvis domænet flyttes til Cloudflare."
      aside={
        <button type="button" className={smallBtn} disabled={pending} onClick={load}>
          {pending ? "Tjekker…" : "Tjek igen"}
        </button>
      }
    >
      {!view.ready && <p className="text-[13px] text-[#b3261e]">Cloudflare er ikke sat op (CLOUDFLARE_API_TOKEN og CLOUDFLARE_ACCOUNT_ID i Vercel).</p>}
      {view.error && <p className="text-[13px] text-[#b3261e]">{/404/.test(view.error) ? "Udgiv siden først, så findes den hos Cloudflare." : view.error}</p>}
      <p className="text-[14px]">
        {done ? (
          <span className="font-medium text-[#248a3d]">{view.domain} peger på den nye side, med certifikat.</span>
        ) : (
          <>
            Domænet ligger hos{" "}
            <span className="font-medium">{view.onCloudflare ? (view.ourZone ? "Cloudflare, i vores konto" : "Cloudflare, i kundens egen konto") : view.nameServers.length ? view.nameServers[0].split(".").slice(-2).join(".") : "ukendt"}</span>.
          </>
        )}
      </p>
      <ul className="divide-y divide-black/[.05]">
        {view.names.map((n) => (
          <NameRow key={n.name} n={n} target={view.target} />
        ))}
      </ul>

      {!done && (
        <div className="space-y-1.5 rounded-xl bg-[#f9f9fb] p-3 text-[13px] leading-relaxed">
          <div className="font-medium">Sådan kommer domænet over</div>
          <ol className="list-decimal space-y-1 pl-5 text-[#3a3a3c]">
            <li>Tilknyt domænet nedenfor (det ændrer ikke noget for den gamle side).</li>
            {view.onCloudflare ? (
              <li>
                På lanceringsdagen: CNAME for <span className="font-mono">{view.domain}</span> og <span className="font-mono">www</span> til <span className="font-mono">{view.target}</span>, med Proxy slået til. {view.ourZone ? "Det kan Arpo gøre med knappen herunder." : "Det gør kunden i deres Cloudflare."}
              </li>
            ) : (
              <>
                <li>
                  <span className="font-mono">www</span>: CNAME til <span className="font-mono">{view.target}</span> hos den nuværende udbyder.
                </li>
                <li>
                  Selve <span className="font-mono">{view.domain}</span> (uden www) kan kun pege på siden, når domænets navneservere er flyttet til Cloudflare. Alternativt sender udbyderen {view.domain} videre til www.{view.domain}.
                </li>
              </>
            )}
            <li>Tryk &quot;Tjek igen&quot;. Certifikatet kommer typisk inden for 15 minutter.</li>
          </ol>
        </div>
      )}

      <div className="text-[13px]">
        <div className="font-medium">Mail på domænet (skal blive som den er)</div>
        {view.mx.length ? (
          <ul className="mt-1 space-y-0.5 font-mono text-[12px] text-[#3a3a3c]">
            {view.mx.map((m) => (
              <li key={m.data}>MX {m.data}</li>
            ))}
            {view.spf.map((s) => (
              <li key={s} className="break-all">
                TXT {s}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[#8e8e93]">Ingen MX fundet: domænet modtager ikke mail i dag.</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {!connected && (
          <button type="button" className={smallBtn} disabled={pending || !view.ready} onClick={() => run(() => connectSiteDomain(siteId), "Domænet er tilknyttet. Sæt DNS, når I er klar til at skifte.")}>
            Tilknyt domænet hos Cloudflare
          </button>
        )}
        {connected && view.ourZone && !done && (
          <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => makeSiteDomainRecords(siteId), "DNS-posterne er oprettet.")}>
            Peg domænet på den nye side
          </button>
        )}
        {connected && !done && (
          <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => recheckSiteDomain(siteId), "Cloudflare tjekker domænet igen.")}>
            Bed Cloudflare tjekke igen
          </button>
        )}
      </div>
      {msg && <p className="text-[13px] text-[#6e6e73]">{msg}</p>}
    </Group>
  );
}
