"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteDesignRound, sendDesignRound, setDesignLink, setDesignNoteStatus } from "@/lib/actions/site-design";
import type { SiteContent } from "@/lib/sites/content";
import { briefGaps, briefRows, DESIGN_STEPS, designStatus, roundName, type DesignNote, type DesignRound, type RoundKind } from "@/lib/sites/design";
import type { Strategy } from "@/lib/sites/strategy";
import type { Edit, EditStrategy } from "./stages";
import { Intro } from "./stages";
import { Area, blueBtn, Choice, Field, Fold, Group, input, smallBtn } from "./ui";

/*
 * Designudkast with the customer, in the Design stage: the brief's own fields
 * and the one page it becomes, sending a round (the brief, two or three
 * directions, an udkast) as a copy of the site as it is saved now, the secret
 * link with its QR code, and each round with the customer's answer and notes
 * - marked rettet or ikke as they are handled. The customer sees it all on
 * /udkast/<link>; approving takes their own login.
 */

export type DesignData = { rounds: DesignRound[]; notes: DesignNote[]; token: string | null; hasDeal: boolean };

const noSub = () => () => {};
const when = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short" });

export function DesignRounds({ siteId, c, edit, s, set, data, flush }: { siteId: string; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; data: DesignData; flush: () => Promise<void> }) {
  const router = useRouter();
  const { rounds, notes, token, hasDeal } = data;
  const status = designStatus(rounds);
  const last = rounds[rounds.length - 1];
  const themeKeys = Object.keys(c.themes);
  const chosenBefore = [...rounds].reverse().find((r) => r.kind === "retninger" && r.chosen)?.chosen;
  const [kind, setKind] = useState<RoundKind>(rounds.some((r) => r.kind === "retninger" && r.chosen) ? "udkast" : rounds.some((r) => r.kind === "brief") ? "retninger" : "brief");
  const [picked, setPicked] = useState<string[]>(() => (chosenBefore && c.themes[chosenBefore] ? [chosenBefore] : [c.theme]));
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  // The page's own address, known only in the browser - read after it has loaded, so the server's HTML and the browser's agree.
  const origin = useSyncExternalStore(noSub, () => window.location.origin, () => "");
  const link = token ? `${origin}/udkast/${token}` : null;
  const brief = briefRows(s, c);
  const gaps = briefGaps(s);
  const setBrief = (k: keyof Strategy["brief"], v: string) => set((d) => void (d.brief[k] = v));

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      setMsg(null);
      const res = await fn().catch(() => ({ ok: false, error: "Det gik ikke. Prøv igen." }));
      if (!res.ok) return setMsg({ ok: false, text: res.error ?? "Det gik ikke." });
      if (done) setMsg({ ok: true, text: done });
      router.refresh();
    });
  const send = () =>
    run(async () => {
      // What the customer gets is what is saved: anything typed a second ago first.
      await flush();
      const res = await sendDesignRound(siteId, { kind, directions: kind === "brief" ? [] : picked, message });
      if (res.ok) {
        setMessage("");
        // Ready for the next step: after the brief the directions, after the directions an udkast.
        if (kind === "brief") pickKind("retninger");
        else if (kind === "retninger") pickKind("udkast");
      }
      return res;
    }, "Det er sendt. Giv kunden linket nedenfor.");
  const pickKind = (v: RoundKind) => {
    setKind(v);
    setPicked(v === "udkast" ? [chosenBefore && c.themes[chosenBefore] ? chosenBefore : c.theme] : themeKeys.slice(0, 2));
  };
  const togglePick = (k: string) =>
    setPicked((p) => (kind === "udkast" ? [k] : p.includes(k) ? p.filter((x) => x !== k) : [...p, k].slice(-3)));

  if (!hasDeal)
    return (
      <Group title="Designudkast med kunden">
        <p className="text-[14px] text-[#6e6e73]">Hjemmesiden er ikke koblet til en kunde (en deal), så der er ingen at sende udkast til.</p>
      </Group>
    );

  return (
    <>
      <Intro>Designet aftales med kunden i runder: briefen, to eller tre retninger at vælge imellem, og udkast, indtil det er godkendt. Kunden ser hver runde på et hemmeligt link og skriver noter direkte på siden. Den, der godkender hos kunden, svarer på sit eget login.</Intro>

      <Group title="Forløbet" aside={<span className={`text-[13px] font-semibold ${status.label === "Godkendt" ? "text-[#1e7a36]" : status.waiting ? "text-[#ff9500]" : "text-[#6e6e73]"}`}>{status.label}{status.waiting ? ": venter på kunden" : ""}</span>}>
        <ol className="flex gap-1">
          {DESIGN_STEPS.map((x, i) => (
            <li key={x} className="flex-1">
              <div className={`h-1.5 rounded-full ${i < status.step ? "bg-[#34c759]" : i === status.step ? "bg-[#0071e3]" : "bg-black/[.08]"}`} />
              <span className="mt-1 block text-[11px] text-[#6e6e73]">{x}</span>
            </li>
          ))}
        </ol>
      </Group>

      <Group title="Kundens link" hint="Alle med linket kan se runderne og skrive noter. Kun den, der godkender, kan svare, og det sker på kundens eget login.">
        {link ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${input} min-w-[200px] flex-1 font-mono text-[12px]`} readOnly value={link} onFocus={(e) => e.target.select()} />
              <button type="button" className={smallBtn} onClick={() => void navigator.clipboard.writeText(link).then(() => setMsg({ ok: true, text: "Linket er kopieret." }))}>
                Kopiér
              </button>
              <a className={smallBtn} href={link} target="_blank" rel="noreferrer">
                Se som kunden
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {/* The QR code once the page knows its own address (the server doesn't). */}
              {origin && (
                // eslint-disable-next-line @next/next/no-img-element -- our own QR route, a PNG made on the fly
                <img src={`/api/qr?url=${encodeURIComponent(link)}`} alt="QR-kode til linket" width={96} height={96} className="rounded-lg ring-1 ring-black/[.06]" />
              )}
              <p className="min-w-0 flex-1 text-[13px] text-[#6e6e73]">Til mødet: kunden scanner koden og ser udkastet på sin egen telefon.</p>
              <div className="flex gap-1.5">
                <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setDesignLink(siteId, "new"), "Der er lavet et nyt link. Det gamle virker ikke længere.")}>
                  Nyt link
                </button>
                <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setDesignLink(siteId, "off"), "Linket er slået fra.")}>
                  Slå fra
                </button>
              </div>
            </div>
          </>
        ) : (
          <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setDesignLink(siteId, "on"))}>
            Slå linket til
          </button>
        )}
      </Group>

      <Group title="Briefen" hint="Én side med det, vi har forstået. Resten kommer fra strategien. Kunden godkender den, før vi tegner.">
        <Field title="Sådan skal siden føles (tre ord)">
          <input className={input} value={s.brief.feel} maxLength={120} onChange={(e) => setBrief("feel", e.target.value)} />
        </Field>
        <Field title="Det skal bruges" hint="Logo, farver, skrift, billeder, de har.">
          <Area value={s.brief.must} onChange={(v) => setBrief("must", v)} rows={2} />
        </Field>
        <Field title="Det må siden ikke ligne">
          <Area value={s.brief.never} onChange={(v) => setBrief("never", v)} rows={2} />
        </Field>
        <Field title="Designet godkendt senest">
          <input type="date" className={input} value={s.brief.deadline} onChange={(e) => setBrief("deadline", e.target.value)} />
        </Field>
        <Fold title={<span>Sådan ser briefen ud for kunden ({brief.length} punkter)</span>}>
          <dl className="space-y-2">
            {brief.map((r) => (
              <div key={r.label}>
                <dt className="text-[12px] font-semibold text-[#6e6e73]">{r.label}</dt>
                <dd className="whitespace-pre-line text-[14px]">{r.text}</dd>
              </div>
            ))}
          </dl>
        </Fold>
        {gaps.length > 0 && <p className="text-[13px] text-[#ff9500]">Briefen mangler {gaps.join(", ")}.</p>}
      </Group>

      <Group title="Send til kunden" hint="Kunden får en kopi af siden, som den er gemt nu. Ændringer bagefter ses først i næste runde.">
        <Choice value={kind} options={[["brief", "Briefen"], ["retninger", "Retninger"], ["udkast", "Udkast"]] as const} onChange={pickKind} />
        {kind !== "brief" && (
          <Field title={kind === "retninger" ? "Retningerne (to eller tre)" : "Retningen"}>
            <div className="space-y-1">
              {themeKeys.map((k) => (
                <label key={k} className="flex items-center gap-2 text-[14px]">
                  <input type={kind === "udkast" ? "radio" : "checkbox"} checked={picked.includes(k)} onChange={() => togglePick(k)} />
                  {c.themes[k].name}
                  {k === chosenBefore && <span className="text-[12px] text-[#1e7a36]">kundens valg</span>}
                </label>
              ))}
            </div>
            {kind === "retninger" && themeKeys.length < 2 && <p className="mt-1 text-[13px] text-[#ff9500]">Lav mindst to retninger nedenfor under Retninger og stil.</p>}
          </Field>
        )}
        <Field title="Besked til kunden" hint={kind === "udkast" && rounds.some((r) => r.kind === "udkast") ? "Skriv, hvad der er ændret siden sidst." : "Valgfri. Står øverst over runden."}>
          <Area value={message} onChange={setMessage} rows={3} />
        </Field>
        {last && !last.answer && <p className="text-[13px] text-[#ff9500]">{roundName(last, rounds)} venter stadig på svar. Kunden kan kun svare på den nyeste runde.</p>}
        <div>
          <button type="button" className={blueBtn} disabled={pending || (kind === "brief" ? gaps.length > 0 : kind === "retninger" ? picked.length < 2 : picked.length !== 1)} onClick={send}>
            {pending ? "Sender…" : `Send ${kind === "brief" ? "briefen" : kind === "retninger" ? `${picked.length} retninger` : "udkastet"}`}
          </button>
        </div>
        {msg && <p className={`text-[13px] ${msg.ok ? "text-[#1e7a36]" : "text-[#ff3b30]"}`}>{msg.text}</p>}
      </Group>

      {rounds.length > 0 && (
        <Group title={`Runderne (${rounds.length})`}>
          {[...rounds].reverse().map((r) => {
            const mine = notes.filter((n) => n.round === r.number);
            const open = mine.filter((n) => n.status === "ny").length;
            const chosenName = r.directions.find((d) => d.key === r.chosen)?.name;
            return (
              <Fold
                key={r.id}
                open={r.number === last?.number}
                title={
                  <span className="block min-w-0">
                    <span className="block text-[14px] font-medium">
                      {roundName(r, rounds)}
                      {r.kind !== "brief" && <span className="font-normal text-[#6e6e73]"> ({r.directions.map((d) => d.name).join(", ")})</span>}
                    </span>
                    <span className="block text-[12px] font-normal text-[#6e6e73]">
                      Sendt {when(r.sentAt)}
                      {r.sentByName ? ` af ${r.sentByName}` : ""}
                      {r.answer ? `, ${r.answer === "valgt" ? `kunden valgte ${chosenName ?? r.chosen}` : "godkendt"} af ${r.answeredByName ?? "kunden"} ${r.answeredAt ? when(r.answeredAt) : ""}` : r.deadline ? `, svar senest ${when(r.deadline)}` : ""}
                      {open ? `, ${open} ${open === 1 ? "ny note" : "nye noter"}` : ""}
                    </span>
                  </span>
                }
              >
                {r.message && <p className="whitespace-pre-line text-[13px] text-[#6e6e73]">{r.message}</p>}
                {r.kind === "retninger" && r.chosen && c.themes[r.chosen] && c.theme !== r.chosen && (
                  <button type="button" className={smallBtn} onClick={() => edit((d) => void (d.theme = r.chosen!))}>
                    Brug {chosenName} som den valgte retning
                  </button>
                )}
                {mine.length === 0 ? (
                  <p className="text-[13px] text-[#8e8e93]">Ingen noter.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {mine.map((n) => (
                      <li key={n.id} className={`rounded-xl p-2.5 ${n.status === "ny" ? "bg-[#fff8e6]" : "bg-[#f9f9fb]"}`}>
                        <p className="whitespace-pre-line text-[14px]">{n.text}</p>
                        <p className="mt-0.5 text-[12px] text-[#6e6e73]">
                          {[n.author, when(n.at), n.direction ? r.directions.find((d) => d.key === n.direction)?.name : null, n.page && n.page !== "/" ? n.page : null, n.spot ? `ved "${n.spot}"` : null].filter(Boolean).join(", ")}
                        </p>
                        <div className="mt-1.5">
                          <Choice value={n.status} options={[["ny", "Ny"], ["rettet", "Rettet"], ["ikke", "Ikke"]] as const} onChange={(v) => run(() => setDesignNoteStatus(n.id, v))} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {r.number === last?.number && !r.answer && (
                  <button type="button" className={`${smallBtn} text-[#ff3b30]`} disabled={pending} onClick={() => confirm(`Tag ${roundName(r, rounds).toLowerCase()} tilbage? Kunden kan ikke længere se den.`) && run(() => deleteDesignRound(siteId, r.number))}>
                    Tag runden tilbage
                  </button>
                )}
              </Fold>
            );
          })}
        </Group>
      )}
    </>
  );
}
