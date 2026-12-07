"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { checkSiteOnMobile } from "@/lib/actions/site-check";
import type { CheckPage, MobileCheckResult } from "@/lib/sites/mobile-check";
import { Group, smallBtn } from "./ui";

/*
 * Mobiltjekket under Udgiv: the newest check (run before every publication,
 * or by hand on the draft) - what was found per page and device, red that
 * stops a publication and yellow that doesn't, and the pictures of the pages
 * with a finding.
 */

export type MobileCheckView = { id: string; version: number | null; status: string; result: MobileCheckResult; byName: string | null; overriddenBy: string | null; createdAt: string };

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<string, [string, string]> = {
  groen: ["Alt i orden", "bg-[#34c759]/15 text-[#1e7a36]"],
  gul: ["Småting at se på", "bg-[#ff9500]/15 text-[#8a5300]"],
  roed: ["Fejl, der stopper udgivelsen", "bg-[#ff3b30]/12 text-[#b3261e]"],
  fejl: ["Tjekket kunne ikke køre", "bg-black/[.06] text-[#6e6e73]"],
};
const pageName = (p: string) => (p === "/" ? "Forsiden" : p);

/** The findings per page, the same finding on several devices told once (red first). */
function byPage(pages: CheckPage[]) {
  const out = new Map<string, Map<string, { level: string; text: string; devices: string[] }>>();
  for (const p of pages) {
    const m = out.get(p.path) ?? new Map();
    out.set(p.path, m);
    for (const f of p.findings) {
      const it = m.get(f.text) ?? { level: f.level, text: f.text, devices: [] };
      it.devices.push(p.device);
      m.set(f.text, it);
    }
  }
  return [...out].map(([path, m]) => [path, [...m.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === "roed" ? -1 : 1))] as const);
}

export function MobileCheckPanel({ siteId, check, publishing }: { siteId: string; check: MobileCheckView | null; publishing: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true);
    setError("");
    const r = await checkSiteOnMobile(siteId).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  const found = check?.result.pages.filter((p) => p.findings.length) ?? [];
  const shots = check?.result.pages.filter((p): p is CheckPage & { shotId: string } => Boolean(p.shotId)) ?? [];
  const checked = new Set(check?.result.pages.map((p) => p.path)).size;
  const [label, tone] = STATUS[check?.status ?? ""] ?? STATUS.fejl;
  return (
    <Group title="Mobiltjek" hint="Kører af sig selv før hver udgivelse: hver side i en rigtig browser på telefon (390 px), lille telefon (360 px) og computer. Rødt stopper udgivelsen: siden er bredere end skærmen, et script fejler, et billede mangler eller teksten er for lille. Gult er knapper, der er svære at ramme med tommelfingeren.">
      {check ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${tone}`}>{label}</span>
            <span className="text-[#6e6e73]">
              {check.version ? `Version ${check.version}` : "Kladden"}, {checked} {checked === 1 ? "side" : "sider"}, {when(check.createdAt)}
              {check.byName ? `, ${check.byName}` : ""}
            </span>
          </div>
          {check.overriddenBy && <p className="text-[12px] text-[#b3261e]">Udgivet alligevel af {check.overriddenBy}.</p>}
          {check.result.error && <p className="text-[12px] text-[#8e8e93]">{check.result.error}</p>}
          {found.length > 0 && (
            <ul className="divide-y divide-black/[.05] text-[13px]">
              {byPage(found).map(([path, items]) => (
                <li key={path} className="py-1.5">
                  <span className="font-medium">{pageName(path)}</span>
                  {items.map((f, j) => (
                    <div key={j} className="flex items-start gap-1.5">
                      <span className={`mt-1.5 h-1.5 w-1.5 flex-none rounded-full ${f.level === "roed" ? "bg-[#ff3b30]" : "bg-[#ff9500]"}`} />
                      <span className="text-[#3a3a3c]">
                        {f.text} <span className="text-[#8e8e93]">på {f.devices.join(", ")}</span>
                      </span>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {shots.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {shots.map((p) => (
                <a key={p.shotId} href={`/api/sites/${siteId}/mobiltjek/${p.shotId}`} target="_blank" rel="noopener" className="flex-none">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/sites/${siteId}/mobiltjek/${p.shotId}`} alt={`${pageName(p.path)} på ${p.device}`} className={`h-40 rounded-lg ring-1 ${p.findings.some((f) => f.level === "roed") ? "ring-[#ff3b30]" : "ring-black/[.08]"}`} />
                  <span className="mt-0.5 block max-w-[110px] truncate text-[11px] text-[#8e8e93]">
                    {pageName(p.path)}, {p.device}
                  </span>
                </a>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-[14px] text-[#6e6e73]">Ikke kørt endnu. Det kører af sig selv, når siden udgives.</p>
      )}
      <div className="flex items-center gap-2">
        <button type="button" className={smallBtn} disabled={busy || publishing} onClick={run}>
          {busy ? "Tjekker siderne…" : "Tjek på mobil nu"}
        </button>
        {busy && <span className="text-[12px] text-[#8e8e93]">Tager typisk et minut.</span>}
      </div>
      {error && <p className="text-[13px] text-[#d70015]">{error}</p>}
    </Group>
  );
}
