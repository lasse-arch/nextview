"use client";

import { useState, useTransition } from "react";
import { decideSiteEdit } from "@/lib/actions/site-edit";
import type { SiteContent } from "@/lib/sites/content";
import { applyEditChange, EDIT_STATUS, type EditChange } from "@/lib/sites/site-edit";
import type { SiteEditView } from "@/lib/sites/site-edit-db";
import { Area, blueBtn, Group, smallBtn } from "./ui";

/*
 * "Rettelser fra kunden" on top of Indhold: what the customer sent from "Ret hjemmesiden" in /kunde
 * (lib/sites/site-edit.ts). "Læg i kladden" puts every change in the draft where the old text or picture still stands
 * (the rest is named, to do by hand) - then the site is published as always, with every check. The answer is what the
 * customer reads.
 */

const media = (siteId: string, src: string) => `/api/sites/${siteId}/medier/${src.replace(/^\/site\//, "")}`;
const pageName = (c: SiteContent, slug: string) => {
  const p = c.pages.find((x) => x.slug === slug);
  return p?.nav?.label || p?.title || (slug ? `/${slug}` : "Forsiden");
};

export function CustomerEdits({ siteId, c, edit, initial }: { siteId: string; c: SiteContent; edit: (fn: (d: SiteContent) => void) => void; initial: SiteEditView[] }) {
  const [edits, setEdits] = useState(initial);
  const [showAll, setShowAll] = useState(false);
  // Answered here: stays in view (with what happened) until the page is opened again.
  const [touched, setTouched] = useState<string[]>([]);
  const open = edits.filter((e) => e.status === "ny");
  const shown = showAll ? edits : edits.filter((e) => e.status === "ny" || touched.includes(e.id));
  if (!edits.length) return null;
  return (
    <Group
      title={`Rettelser fra kunden${open.length ? ` (${open.length})` : ""}`}
      hint="Kunden har sendt dem fra Ret hjemmesiden i /kunde. Læg i kladden sætter dem ind, hvor den gamle tekst eller det gamle billede stadig står. Siden går først ud, når den udgives."
      aside={
        edits.length > open.length ? (
          <button type="button" className={smallBtn} onClick={() => setShowAll(!showAll)}>
            {showAll ? "Kun nye" : `Vis alle (${edits.length})`}
          </button>
        ) : null
      }
    >
      {!shown.length && <p className="text-[13px] text-[#8e8e93]">Ingen nye rettelser.</p>}
      {shown.map((e) => (
        <EditCard key={e.id} siteId={siteId} c={c} e={e} edit={edit} onDone={(status, answer) => (setTouched((t) => [...t, e.id]), setEdits((all) => all.map((x) => (x.id === e.id ? { ...x, status, answer } : x))))} />
      ))}
    </Group>
  );
}

function EditCard({ siteId, c, e, edit, onDone }: { siteId: string; c: SiteContent; e: SiteEditView; edit: (fn: (d: SiteContent) => void) => void; onDone: (status: string, answer: string | null) => void }) {
  const [answer, setAnswer] = useState(e.answer ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fits = e.changes.map((ch) => applyEditChange(structuredClone(c), ch));

  const decide = (status: "lagt-ind" | "afvist" | "ny", after?: string) =>
    start(async () => {
      const r = await decideSiteEdit(siteId, e.id, status, answer);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      onDone(status, status === "ny" ? null : answer.trim() || null);
      setMsg(after ? { ok: true, text: after } : null);
    });

  const putIn = () => {
    const ok = e.changes.filter((_, i) => fits[i]);
    edit((d) => ok.forEach((ch) => applyEditChange(d, ch)));
    const missing = e.changes.length - ok.length;
    decide("lagt-ind", `${ok.length} ${ok.length === 1 ? "rettelse er" : "rettelser er"} lagt i kladden.${missing ? ` ${missing} kunne ikke findes, fordi teksten er ændret siden. Ret ${missing === 1 ? "den" : "dem"} i hånden.` : ""} Udgiv siden, når den er klar.`);
  };

  return (
    <div className="space-y-2 border-t border-black/[.05] pt-2 text-[13px] first:border-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">
          {e.author ?? "Kunden"}, {new Date(e.at).toLocaleDateString("da-DK", { day: "numeric", month: "short" })}
        </span>
        <span className={`rounded-full px-1.5 text-[11px] font-semibold ${e.status === "ny" ? "bg-[#e8f1fc] text-[#0062c4]" : e.status === "lagt-ind" ? "bg-[#e9f7ee] text-[#1e7a36]" : "bg-[#f2f2f7] text-[#6e6e73]"}`}>{e.status === "ny" ? "Ny" : EDIT_STATUS[e.status]}</span>
      </div>
      {e.note && <p className="rounded-xl bg-[#f5f5f7] px-3 py-2 text-[14px]">&quot;{e.note}&quot;</p>}
      <ul className="space-y-1.5">
        {e.changes.map((ch, i) => (
          <Change key={i} siteId={siteId} c={c} ch={ch} fits={fits[i]} open={e.status === "ny"} />
        ))}
      </ul>
      {e.status === "ny" ? (
        <>
          <Area value={answer} rows={1} onChange={setAnswer} placeholder="Svar til kunden (valgfrit), fx hvorfor noget ikke er ændret" />
          <div className="flex flex-wrap gap-2">
            {e.changes.length > 0 && (
              <button type="button" className={blueBtn} disabled={pending || !fits.some(Boolean)} onClick={putIn}>
                Læg i kladden
              </button>
            )}
            <button type="button" className={smallBtn} disabled={pending} onClick={() => decide("lagt-ind", "Markeret som lagt ind.")}>
              {e.changes.length ? "Rettet i hånden" : "Set"}
            </button>
            <button type="button" className={smallBtn} disabled={pending} onClick={() => decide("afvist")}>
              Ikke ændret
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          {e.answer && <p className="flex-1 text-[#3a3a3c]">Svar: {e.answer}</p>}
          <button type="button" className={`${smallBtn} ml-auto`} disabled={pending} onClick={() => decide("ny")}>
            Åbn igen
          </button>
        </div>
      )}
      {msg && <p className={msg.ok ? "text-[#1e7a36]" : "text-[#ff3b30]"}>{msg.text}</p>}
    </div>
  );
}

function Change({ siteId, c, ch, fits, open }: { siteId: string; c: SiteContent; ch: EditChange; fits: boolean; open: boolean }) {
  const where = ch.kind === "kontakt" ? "Kontaktoplysninger" : pageName(c, ch.page);
  return (
    <li className="rounded-xl border border-black/[.06] px-3 py-2">
      <div className="text-[12px] text-[#6e6e73]">
        {where}: {ch.label}
        {open && !fits && <span className="ml-1 text-[#ff9500]">(står ikke længere i kladden, ret i hånden)</span>}
      </div>
      {ch.kind === "billede" ? (
        <div className="mt-1 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={media(siteId, ch.oldText)} alt="" className="h-14 w-20 rounded-lg object-cover opacity-60" />
          <span aria-hidden>→</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={media(siteId, ch.text)} alt="" className="h-14 w-20 rounded-lg object-cover" />
        </div>
      ) : (
        <div className="mt-0.5 space-y-0.5">
          <p className="text-[#8e8e93] line-through">{ch.oldText || "(tom)"}</p>
          <p className="whitespace-pre-line text-[#1d1d1f]">{ch.text || "(tom)"}</p>
        </div>
      )}
    </li>
  );
}
