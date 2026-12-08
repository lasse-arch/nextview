"use client";

import { useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { pageLabel } from "@/lib/sites/content";
import type { LeadView } from "@/lib/sites/leads";
import { CHANNELS_AD, type Campaign, type Strategy } from "@/lib/sites/strategy";
import type { EditStrategy } from "./stages";
import { Intro } from "./stages";
import { Group, IconBtn, ICONS, input, smallBtn } from "./ui";

/*
 * Annoncer: the site's ad campaigns (Strategy.campaigns). Each gets links with
 * its own campaign tag for the ads, so every lead it brings carries the tag
 * (SiteLead.utmCampaign, read by the form without cookies) - and the
 * henvendelser, how many came from an ad click and how many were won are
 * counted here per campaign. Running the ads and sending conversions back to
 * Google, Meta and LinkedIn needs access to the ad accounts (not there yet).
 */

const SOURCE: Record<Campaign["channel"], { source: string; medium: string }> = {
  google: { source: "google", medium: "cpc" },
  meta: { source: "facebook", medium: "paid_social" },
  linkedin: { source: "linkedin", medium: "paid_social" },
  andet: { source: "annonce", medium: "paid" },
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

export function linkOf(domain: string, c: Campaign): string {
  const { source, medium } = SOURCE[c.channel];
  const q = new URLSearchParams({ utm_source: source, utm_medium: medium, utm_campaign: c.tag || slug(c.name) || "kampagne" });
  return `https://${domain || "domæne.dk"}${c.page === "/" ? "/" : c.page}?${q}`;
}

export function AdsPanel({ c, s, set, leads }: { c: SiteContent; s: Strategy; set: EditStrategy; leads: LeadView[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  const pages = c.pages.map((p) => [p.slug ? `/${p.slug}` : "/", pageLabel(p)] as const);
  const edit = (id: string, fn: (x: Campaign) => void) => set((d) => void d.campaigns.filter((x) => x.id === id).forEach(fn));
  const add = () =>
    set((d) => {
      d.campaigns.push({ id: Math.random().toString(36).slice(2, 10), name: "", channel: "google", page: "/", tag: "", start: new Date().toISOString().slice(0, 10), budget: "", note: "" });
    });
  const tags = new Set(s.campaigns.map((x) => x.tag || slug(x.name)));
  const other = [...new Set(leads.map((l) => l.source?.utmCampaign).filter((t): t is string => Boolean(t) && !tags.has(t!)))];
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* the link can be selected by hand */
    }
  };

  return (
    <>
      <Intro>Hver kampagne får sit eget link til annoncerne. Så kan vi se, hvor mange henvendelser hver kampagne giver, og hvor mange der blev til en aftale, uden cookies. Selve annoncerne køres i Google, Meta og LinkedIn, til Arpo har adgang til kontoerne.</Intro>

      {s.campaigns.map((x) => {
        const tag = x.tag || slug(x.name);
        const mine = leads.filter((l) => l.source?.utmCampaign === tag);
        const won = mine.filter((l) => l.status === "WON").length;
        const clicks = mine.filter((l) => l.source?.adClick).length;
        const link = linkOf(c.domain, { ...x, tag });
        const page = c.pages.find((p) => (p.slug ? `/${p.slug}` : "/") === x.page);
        return (
          <Group key={x.id} title={x.name || "Ny kampagne"} aside={<IconBtn d={ICONS.trash} title="Fjern kampagnen" danger onClick={() => window.confirm("Fjern kampagnen? Henvendelserne bliver, hvor de er.") && set((d) => void (d.campaigns = d.campaigns.filter((y) => y.id !== x.id)))} />}>
            <div className="grid gap-2 sm:grid-cols-2">
              <input className={input} placeholder="Navn, fx Åbent hus januar" value={x.name} onChange={(e) => edit(x.id, (y) => void (y.name = e.target.value.slice(0, 80)))} aria-label="Kampagnens navn" />
              <select className={input} value={x.channel} onChange={(e) => edit(x.id, (y) => void (y.channel = e.target.value as Campaign["channel"]))} aria-label="Hvor annoncerne kører">
                {CHANNELS_AD.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <select className={input} value={x.page} onChange={(e) => edit(x.id, (y) => void (y.page = e.target.value))} aria-label="Siden annoncen sender til">
                {pages.map(([p, n]) => (
                  <option key={p} value={p}>
                    {n} ({p})
                  </option>
                ))}
              </select>
              <input className={`${input} font-mono text-[13px]`} placeholder={slug(x.name) || "kampagnens-maerke"} value={x.tag} onChange={(e) => edit(x.id, (y) => void (y.tag = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60)))} aria-label="Kampagnens mærke i linket" />
              <input className={input} type="date" value={x.start} onChange={(e) => edit(x.id, (y) => void (y.start = e.target.value))} aria-label="Start" />
              <input className={input} placeholder="Budget, fx 3.000 kr. om måneden" value={x.budget} onChange={(e) => edit(x.id, (y) => void (y.budget = e.target.value.slice(0, 80)))} aria-label="Budget" />
            </div>
            {page && !page.noindex && page.nav && <p className="text-[12px] text-[#8e8e93]">Tip: en kampagneside uden for menuen og lukket for Google (under Struktur) kan skrives præcist til annoncen.</p>}
            <div className="flex items-center gap-2 rounded-xl bg-[#f9f9fb] p-2">
              <code className="min-w-0 flex-1 truncate text-[12px]">{link}</code>
              <button type="button" className={smallBtn} onClick={() => copy(link)}>
                {copied === link ? "Kopieret" : "Kopiér link"}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                [mine.length, "henvendelser"],
                [clicks, "fra annonceklik"],
                [won, "blev til en aftale"],
              ].map(([n, t]) => (
                <div key={t as string} className="rounded-xl bg-white p-2 ring-1 ring-black/[.06]">
                  <div className="text-[20px] font-semibold tabular-nums">{n}</div>
                  <div className="text-[12px] text-[#6e6e73]">{t}</div>
                </div>
              ))}
            </div>
            {x.budget && won > 0 && <p className="text-[12px] text-[#6e6e73]">Budget {x.budget}, {won} aftale{won === 1 ? "" : "r"} indtil videre.</p>}
          </Group>
        );
      })}

      <button type="button" className={smallBtn} onClick={add}>
        + Kampagne
      </button>

      {other.length > 0 && (
        <Group title="Andre kampagner i henvendelserne" hint="Henvendelser med et kampagnemærke, der ikke står herover, fx fra links lavet uden for Arpo.">
          <ul className="text-[13px]">
            {other.map((t) => (
              <li key={t} className="flex justify-between py-1">
                <span className="font-mono">{t}</span>
                <span className="tabular-nums">{leads.filter((l) => l.source?.utmCampaign === t).length}</span>
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group title="Kommer, når Arpo har adgang til annoncekontiene">
        <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#3a3a3c]">
          <li>Annoncernes tal (visninger, klik, pris) ved siden af henvendelserne her.</li>
          <li>Henvendelser sendt tilbage som konverteringer fra serveren, så annoncerne lærer, hvem der bliver kunder, uden cookies på siden.</li>
          <li>Annoncetekster skrevet af nextviewAI ud fra kampagnesiden.</li>
        </ul>
        <p className="text-[12px] text-[#8e8e93]">Det kræver en Google Ads-managerkonto med udvikleradgang, en Meta Business-app og LinkedIn Marketing-adgang under Nextview360.</p>
      </Group>
    </>
  );
}
