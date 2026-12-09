"use client";

import { useEffect, useState } from "react";
import { adFunnel } from "@/lib/actions/ad-overview";
import type { LandingFunnel } from "@/lib/sites/landing-funnel";
import { Group } from "./ui";

/*
 * Annoncer → Overblik: what visitors do on the landing pages, step by step - from the site's own cookieless counts
 * (lib/sites/landing-funnel.ts). A step counts times, not people: the counts can't follow a visitor.
 */

const num = (n: number) => Math.round(n).toLocaleString("da-DK");
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)} %` : "-");

function Steps({ f }: { f: LandingFunnel }) {
  const top = Math.max(1, f.steps[0]?.count ?? 0);
  return (
    <ol className="space-y-2">
      {f.steps.map((s, i) => {
        const prev = i ? f.steps[i - 1].count : 0;
        return (
          <li key={s.key}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="text-[#1d1d1f]">{s.label}</span>
              <span className="tabular-nums text-[#1d1d1f]">
                <b className="font-semibold">{num(s.count)}</b>
                {/* Times, not people: a step can count more than the one before (two tours opened in one visit) - then no share. */}
                {i > 0 && prev > 0 && s.count <= prev && <span className="ml-2 text-[12px] text-[#6e6e73]">{pct(s.count, prev)} af trinnet før</span>}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-[#f2f2f7]">
              <div className="h-2 rounded-full bg-[#0071e3]" style={{ width: `${Math.min(100, (s.count / top) * 100)}%`, minWidth: s.count ? 4 : 0 }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function List({ title, rows }: { title: string; rows: { label: string; count: number }[] }) {
  const shown = rows.filter((r) => r.count > 0);
  return (
    <div className="min-w-0">
      <div className="text-[12px] font-medium text-[#6e6e73]">{title}</div>
      {shown.length ? (
        <ul className="mt-1 space-y-0.5 text-[13px]">
          {shown.map((r) => (
            <li key={r.label} className="flex justify-between gap-3">
              <span className="truncate">{r.label}</span>
              <span className="tabular-nums">{num(r.count)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[13px] text-[#8e8e93]">Intet endnu</p>
      )}
    </div>
  );
}

/** The funnel of the landing pages the chosen campaign sends to (all landing pages when none is chosen). */
export function LandingFunnelView({ siteId, days, campaign }: { siteId: string; days: number; campaign: string }) {
  const [pages, setPages] = useState<LandingFunnel[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    adFunnel(siteId, days)
      .then((r) => on && (r.ok ? (setPages(r.pages), setError("")) : setError(r.error)))
      .catch(() => on && setError("Kunne ikke hente tragten."));
    return () => {
      on = false;
    };
  }, [siteId, days]);

  if (!pages) return error ? <p className="px-1 text-[13px] text-[#d70015]">{error}</p> : null;
  const shown = campaign ? pages.filter((p) => p.campaigns.includes(campaign)) : pages;
  return (
    <Group title="Landingssiderne">
      {shown.length === 0 ? (
        <p className="text-[14px] text-[#6e6e73]">{campaign ? "Kampagnen sender ikke til en udgivet landingsside." : "Ingen udgivne landingssider endnu."}</p>
      ) : (
        <div className="space-y-5">
          {shown.map((f) => (
            <div key={f.path} className="space-y-3">
              <div>
                <div className="text-[14px] font-semibold text-[#1d1d1f]">{f.title || f.path}</div>
                <div className="text-[12px] text-[#8e8e93]">{f.path}</div>
              </div>
              <Steps f={f} />
              <div className="grid gap-4 @xl:grid-cols-3">
                {f.hasTours && <List title="Åbnede tours" rows={f.tours.map((t) => ({ label: t.name, count: t.count }))} />}
                {f.hasTours && <List title="Tid i touren" rows={f.time} />}
                <List title="Hvor de forlod siden" rows={f.left} />
              </div>
            </div>
          ))}
          <p className="text-[12px] text-[#8e8e93]">Tallene er antal gange fra sidens egen tælling uden cookies, ikke personer.</p>
        </div>
      )}
    </Group>
  );
}
