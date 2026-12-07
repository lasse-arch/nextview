"use client";

import { useState, useTransition } from "react";
import { setSiteFeature } from "@/lib/actions/site-features";
import { FEATURES, type FeatureId } from "@/lib/sites/features";
import { Group } from "./ui";

/*
 * Tilvalg: what this customer's site gets beyond the site itself (lib/sites/features.ts),
 * switched on and off here - not every customer needs them, and the customer can't do it themselves.
 */
export function FeaturesView({ siteId, features: initial, hasDeal }: { siteId: string; features: string[]; hasDeal: boolean }) {
  const [features, setFeatures] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (f: FeatureId, on: boolean) =>
    start(async () => {
      setError(null);
      const r = await setSiteFeature(siteId, f, on);
      if (r.ok) setFeatures(r.features);
      else setError(r.error);
    });
  return (
    <>
      <p className="px-1 text-[13px] text-[#6e6e73]">Det, kunden får ud over selve hjemmesiden. Slå kun til, det kunden har købt.{hasDeal ? "" : " Siden er ikke koblet til en kunde, så intet vises i /kunde."}</p>
      <Group>
        <div className="-my-1 divide-y divide-black/[.06]">
          {FEATURES.map(([key, name, about]) => {
            const on = features.includes(key);
            return (
              <label key={key} className="flex cursor-pointer items-start gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium">{name}</div>
                  <div className="text-[13px] leading-snug text-[#6e6e73]">{about}</div>
                </div>
                <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={pending} onChange={(e) => toggle(key, e.target.checked)} aria-label={name} />
                <span aria-hidden className={`mt-0.5 flex h-[26px] w-[44px] flex-none items-center rounded-full p-[2px] transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#0071e3]/50 ${on ? "bg-[#34c759]" : "bg-[#e9e9eb]"}`}>
                  <span className={`h-[22px] w-[22px] rounded-full bg-white shadow transition ${on ? "translate-x-[18px]" : ""}`} />
                </span>
              </label>
            );
          })}
        </div>
        {error && <p className="text-[13px] text-[#d70015]">{error}</p>}
      </Group>
    </>
  );
}
