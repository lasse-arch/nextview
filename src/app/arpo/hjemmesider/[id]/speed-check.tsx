"use client";

import { useState } from "react";
import { measureSiteSpeed } from "@/lib/actions/site-speed";
import { Group, smallBtn } from "./ui";

/*
 * Hastighed in "Tjek og ret": Google Lighthouse on the newest published version (before the launch the closed test
 * address). The draft itself isn't on the web, so changes not yet published aren't measured - said plainly.
 */

type Result = Awaited<ReturnType<typeof measureSiteSpeed>>;
const tone = (n: number | null | undefined) => (n == null ? "text-[#6e6e73]" : n >= 90 ? "text-[#1e7a36]" : n >= 50 ? "text-[#b25000]" : "text-[#b3261e]");
const sec = (ms: number | null | undefined) => (ms == null ? "-" : `${(ms / 1000).toFixed(1).replace(".", ",")} sek.`);

export function SpeedCheck({ siteId, published, hasDraft }: { siteId: string; published: boolean; hasDraft: boolean }) {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);
  const run = async () => {
    setBusy(true);
    setR(await measureSiteSpeed(siteId).catch(() => ({ ok: false as const, error: "Kunne ikke måle lige nu." })));
    setBusy(false);
  };
  return (
    <Group title="Hastighed" hint="Google Lighthouse måler, hvor hurtigt siden åbner på en telefon og en computer. Før lanceringen måles den lukkede testadresse, som Google ikke viser.">
      {!published ? (
        <p className="text-[13px] leading-snug text-[#6e6e73]">Hastigheden kan måles, når siden er udgivet første gang under Udgiv. Før lanceringen udgives den på en lukket testadresse, som Google ikke viser, så det kan godt ske før kundens gennemsyn.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={smallBtn} disabled={busy} onClick={() => void run()}>
              {busy ? "Måler… (op til et minut)" : r?.ok ? "Mål igen" : "Mål hastigheden"}
            </button>
            {hasDraft && <span className="text-[12px] text-[#6e6e73]">Der er ændringer, som ikke er udgivet. De er ikke med i målingen.</span>}
          </div>
          {r && !r.ok && <p className="text-[13px] text-[#b3261e]">{r.error}</p>}
          {r?.ok && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ["Telefon", r.speed.mobile?.performance ?? r.speed.score],
                    ["Computer", r.speed.desktop?.performance ?? null],
                    ["Tilgængelighed", r.speed.mobile?.accessibility ?? null],
                    ["SEO", r.speed.mobile?.seo ?? null],
                  ] as const
                ).map(([name, n]) => (
                  <div key={name} className="rounded-xl bg-[#f5f5f7] px-3 py-2">
                    <div className={`text-[22px] font-semibold ${tone(n)}`}>{n ?? "-"}</div>
                    <div className="text-[12px] text-[#6e6e73]">{name}</div>
                  </div>
                ))}
              </div>
              <p className="text-[12px] text-[#6e6e73]">
                Største indhold vist efter {sec(r.speed.lcpMs)} på telefon. Målt på version {r.version ?? "-"} af {r.url.replace(/^https:\/\//, "")}.
              </p>
              {(r.speed.fixes ?? []).length > 0 && (
                <ul className="space-y-1 text-[13px]">
                  {r.speed.fixes!.map((f) => (
                    <li key={f.title} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-[#ff9500]" />
                      <span className="min-w-0 flex-1">{f.title}</span>
                      <span className="flex-none text-[#6e6e73]">{sec(f.savingsMs)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </Group>
  );
}
