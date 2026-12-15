"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { getOwnShare, setOwnShare } from "@/lib/actions/own-share";
import type { OwnShare } from "@/lib/sites/own-share";
import { blueBtn, Group, input, smallBtn } from "./ui";

/*
 * Site #0 only: a temporary link to the new nextview360.dk for someone
 * outside the team (lib/sites/own-share.ts). It shows the newest saved
 * version, stops by itself after 14 days, and can be stopped at once.
 */

const noSub = () => () => {};
const day = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function OwnSharePanel() {
  const origin = useSyncExternalStore(noSub, () => window.location.origin, () => "");
  const [share, setShare] = useState<OwnShare | null | undefined>(undefined);
  const [ended, setEnded] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    void getOwnShare().then((r) => (r.ok ? (setShare(r.share), setEnded(r.ended)) : setMsg({ ok: false, text: r.error })));
  }, []);

  const run = (to: "new" | "extend" | "off", done: string) =>
    start(async () => {
      const r = await setOwnShare(to);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setShare(r.share);
      setEnded(r.ended);
      setMsg({ ok: true, text: done });
    });

  const live = share ?? null;
  const link = live ? `${origin}/se/${live.token}` : null;

  return (
    <Group title="Midlertidigt link" hint="Til en udenfor teamet, fx en der skal filme siden. Linket viser den nyeste gemte version (ikke det, I arbejder på lige nu), kan kun ses, ikke rettes, er lukket for Google og holder op af sig selv efter 14 dage. Formularer svarer som normalt, men intet gemmes eller sendes.">
      {share === undefined ? (
        <p className="text-[13px] text-[#6e6e73]">Henter…</p>
      ) : link && live ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${input} min-w-[200px] flex-1 font-mono text-[12px]`} readOnly value={link} onFocus={(e) => e.target.select()} />
            <button type="button" className={smallBtn} onClick={() => void navigator.clipboard.writeText(link).then(() => setMsg({ ok: true, text: "Linket er kopieret." }))}>
              Kopiér
            </button>
            <a className={smallBtn} href={link} target="_blank" rel="noreferrer">
              Åbn
            </a>
          </div>
          <p className="text-[13px] text-[#6e6e73]">
            Virker til {day(live.until)}
            {live.by ? `. Lavet af ${live.by}` : ""}.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={smallBtn} disabled={pending} onClick={() => run("extend", "Linket virker 14 dage mere.")}>
              Forlæng 14 dage
            </button>
            <button type="button" className={smallBtn} disabled={pending} onClick={() => run("new", "Der er lavet et nyt link. Det gamle virker ikke længere.")}>
              Nyt link
            </button>
            <button type="button" className={smallBtn} disabled={pending} onClick={() => run("off", "Linket er stoppet og virker ikke længere.")}>
              Stop linket
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {ended && <p className="text-[13px] text-[#6e6e73]">Det sidste link holdt op {day(ended)}.</p>}
          <button type="button" className={blueBtn} disabled={pending} onClick={() => run("new", "Linket er klar. Det virker i 14 dage.")}>
            Lav et link
          </button>
        </div>
      )}
      {msg && <p className={`mt-2 text-[13px] ${msg.ok ? "text-[#248a3d]" : "text-[#ff3b30]"}`}>{msg.text}</p>}
    </Group>
  );
}
