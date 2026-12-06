"use client";

import { useState, useTransition } from "react";
import { oldSitePaths } from "@/lib/actions/site-launch";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { LAUNCH_CHECKLIST } from "@/lib/sites/profiles";
import type { Strategy } from "@/lib/sites/strategy";
import type { Edit, EditStrategy } from "./stages";
import { Intro } from "./stages";
import { Group, IconBtn, ICONS, input, smallBtn } from "./ui";

/*
 * The last stage, Flytning og lancering: the moving list (every address of
 * the old site and where it goes now - published as 301 redirects, so the
 * rankings and old links come along), the 30-day 404 watch (addresses
 * visitors asked for that the new site doesn't have, counted by the
 * not-found page), and the launch checklist: before, on the day and the
 * first 30 days.
 */

export type Missing = { path: string; count: number };
type Redirect = { from: string; to: string };

const clean = (s: string) => s.trim().replace(/[^A-Za-z0-9\-._~%/#?=&:]/g, "");
const lastPart = (s: string) => s.replace(/\.(html?|php|aspx?)$/i, "").replace(/\/+$/, "").split("/").pop() ?? "";

/** Where an old address most likely belongs: the new page with the same last part of the address, else the front page. */
function guess(c: SiteContent, from: string): string {
  const last = lastPart(from).toLowerCase();
  const hit = last && c.pages.find((p) => p.slug && lastPart(p.slug) === last);
  return hit ? `/${hit.slug}` : "/";
}

export function LaunchStage({ siteId, c, edit, s, set, missing, liveAt }: { siteId: string; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; missing: Missing[]; liveAt: string | null }) {
  const redirects = (Array.isArray(c.redirects) ? c.redirects : []) as Redirect[];
  const [oldDomain, setOldDomain] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [now] = useState(() => Date.now());
  const days = liveAt ? Math.floor((now - Date.parse(liveAt)) / 86_400_000) : null;
  const pages = c.pages.map((p) => [p.slug ? `/${p.slug}` : "/", pageLabel(p)] as const);
  const has = (from: string) => redirects.some((r) => (r.from.replace(/\/+$/, "") || "/") === (from.replace(/\/+$/, "") || "/"));
  const isPage = (from: string) => c.pages.some((p) => `/${p.slug}` === (from.replace(/\/+$/, "") || "/"));

  const setRedirects = (fn: (r: Redirect[]) => Redirect[]) => edit((d) => void (d.redirects = fn((Array.isArray(d.redirects) ? d.redirects : []) as Redirect[])));
  const addMany = (froms: string[]) => setRedirects((r) => [...r, ...froms.filter((f) => !has(f) && !isPage(f)).map((from) => ({ from, to: guess(c, from) }))]);
  const fetchOld = () =>
    start(async () => {
      setMsg(null);
      const res = await oldSitePaths(siteId, oldDomain || c.domain).catch(() => null);
      if (!res?.ok) return setMsg(res && !res.ok ? res.error : "Kunne ikke hente adresserne.");
      const fresh = res.paths.map((p) => p.path).filter((p) => !has(p) && !isPage(p));
      addMany(fresh);
      setMsg(fresh.length ? `${fresh.length} gamle adresser er lagt ind med et gæt på, hvor de skal hen. Gå dem igennem.` : "Ingen nye adresser fundet.");
    });
  const tick = (key: string, on: boolean) =>
    set((d) => {
      if (on) d.onboarding.launch[key] = new Date().toISOString().slice(0, 10);
      else delete d.onboarding.launch[key];
    });

  return (
    <>
      <Intro>Den gamle side må ikke tabe sine placeringer i Google. Hver gammel adresse sendes videre til den nye side, der svarer til den, og de første 30 dage holder vi øje med adresser, der mangler. Ændringer i flyttelisten kommer ud, når siden udgives igen.</Intro>

      <Group title={`Flyttelisten (${redirects.length})`} hint="Gamle adresser sendes videre med en 301, så Google flytter placeringen med. Adressen på en side, der findes på den nye hjemmeside, skal ikke stå her.">
        <div className="flex flex-wrap gap-2">
          <input className={`${input} min-w-[200px] flex-1`} placeholder={`Den gamle sides domæne (${c.domain})`} value={oldDomain} onChange={(e) => setOldDomain(e.target.value)} />
          <button type="button" className={smallBtn} disabled={pending} onClick={fetchOld}>
            {pending ? "Henter…" : "Hent den gamle sides adresser"}
          </button>
        </div>
        {msg && <p className="text-[13px] text-[#6e6e73]">{msg}</p>}
        {redirects.length > 0 && (
          <div className="space-y-1.5">
            {redirects.map((r, i) => {
              const custom = !pages.some(([path]) => path === r.to);
              return (
                <div key={i} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#f9f9fb] p-2">
                  <input className={`${input} min-w-[160px] flex-1 py-1.5 font-mono text-[12px]`} aria-label="Gammel adresse" value={r.from} onChange={(e) => setRedirects((x) => x.map((y, j) => (j === i ? { ...y, from: clean(e.target.value) } : y)))} />
                  <span className="text-[#8e8e93]">→</span>
                  <select className={`${input} w-auto min-w-[150px] flex-1 py-1.5 text-[13px]`} aria-label="Ny side" value={custom ? "andet" : r.to} onChange={(e) => setRedirects((x) => x.map((y, j) => (j === i ? { ...y, to: e.target.value === "andet" ? "https://" : e.target.value } : y)))}>
                    {pages.map(([path, name]) => (
                      <option key={path} value={path}>
                        {name} ({path})
                      </option>
                    ))}
                    <option value="andet">Anden adresse</option>
                  </select>
                  {custom && <input className={`${input} min-w-[160px] flex-1 py-1.5 font-mono text-[12px]`} aria-label="Anden adresse" value={r.to} onChange={(e) => setRedirects((x) => x.map((y, j) => (j === i ? { ...y, to: clean(e.target.value) } : y)))} />}
                  <IconBtn d={ICONS.trash} title="Fjern" danger onClick={() => setRedirects((x) => x.filter((_, j) => j !== i))} />
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className={smallBtn} onClick={() => setRedirects((r) => [...r, { from: "/", to: "/" }])}>
          + Adresse
        </button>
      </Group>

      <Group title="404-vagten" hint="Adresser, besøgende har bedt om de sidste 30 dage, som den nye side ikke har. Talt af siden &quot;Siden findes ikke&quot;, uden cookies.">
        {days === null ? (
          <p className="text-[14px] text-[#8e8e93]">Starter, når siden er udgivet.</p>
        ) : missing.length ? (
          <ul className="space-y-1">
            {missing.map((m) => (
              <li key={m.path} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate font-mono">{m.path}</span>
                <span className="text-[#8e8e93]">{m.count}×</span>
                {m.path !== "andet" && (
                  <button type="button" className={smallBtn} disabled={has(m.path)} onClick={() => addMany([m.path])}>
                    {has(m.path) ? "På listen" : "Send videre"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-[#1e7a36]">Ingen manglende adresser{days < 30 ? ` (dag ${days + 1} af 30)` : ""}.</p>
        )}
      </Group>

      {(["Før", "Lanceringsdagen", "De første 30 dage"] as const).map((when) => (
        <Group key={when} title={when === "Før" ? "Før lanceringen" : when}>
          {LAUNCH_CHECKLIST.filter((x) => x.when === when).map((x) => (
            <label key={x.key} className="flex items-start gap-2.5">
              <input type="checkbox" className="mt-1" checked={Boolean(s.onboarding.launch[x.key])} onChange={(e) => tick(x.key, e.target.checked)} />
              <span className="text-[14px]">
                {x.text}
                {s.onboarding.launch[x.key] && <span className="ml-1.5 text-[12px] text-[#8e8e93]">{s.onboarding.launch[x.key]}</span>}
              </span>
            </label>
          ))}
        </Group>
      ))}
    </>
  );
}
