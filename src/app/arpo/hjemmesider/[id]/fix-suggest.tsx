"use client";

import { useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import type { Finding } from "@/lib/sites/distinct";
import { siteChat, type SiteChatTurn } from "@/lib/actions/site-chat";
import { blueBtn, input, smallBtn } from "./ui";

/** What the fix suggestions need from the studio: the site, the content as it is now, and how to swap it. */
export type FixAi = { siteId: string; c: SiteContent; replace: (next: SiteContent) => void };

/** Findings nextviewAI can't fix in the content: they take real pictures, design rounds or the team's own judgement. */
const NOT_AI = new Set(["stock", "ai-billede", "egne-billeder", "mix-kopi", "start-design", "retninger", "strategi", "manuelt"]);
export const canSuggest = (f: Finding) => !NOT_AI.has(f.rule.id) && f.rule.stage !== "strategi";

type Proposal = { base: string; content: string; reply: string; changed: number; history: SiteChatTurn[] };

function requestFor(f: Finding, c: SiteContent): string {
  const page = f.page != null ? c.pages.find((p) => p.slug === f.page) : undefined;
  const block = page && f.block != null ? page.blocks[f.block] : undefined;
  return [
    `Lav et forslag, der retter dette fund fra Særpræg-tjekket: "${f.rule.title}".`,
    `Fundet: ${f.detail}`,
    page ? `Siden: /${page.slug}${block ? `, blok nr. ${(f.block ?? 0) + 1} (${block.type})` : ""}.` : "",
    `Hvorfor det er et problem: ${f.rule.why}`,
    "Ret kun det, der skal til for at løse fundet, og sig kort, hvad du har ændret. Kræver det fakta, vi ikke har (fx en e-mail, et tal eller et navn), så find ikke på noget: spørg kort, hvad du mangler.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The texts that differ between two versions of the content: where, before and after. */
function textChanges(a: unknown, b: unknown, at = "", out: { at: string; before: string; after: string }[] = []) {
  if (out.length >= 8) return out;
  if (typeof a === "string" || typeof b === "string" || a == null || b == null || typeof a !== "object" || typeof b !== "object") {
    const sa = a == null ? "" : typeof a === "object" ? "" : String(a);
    const sb = b == null ? "" : typeof b === "object" ? "" : String(b);
    if (sa !== sb) out.push({ at, before: sa, after: sb });
    return out;
  }
  const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
  for (const k of keys) textChanges((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], at ? `${at}/${k}` : k, out);
  return out;
}

function where(path: string, c: SiteContent): string {
  const m = /^pages\/(\d+)(?:\/blocks\/(\d+))?/.exec(path);
  if (!m) return path.startsWith("business") ? "Virksomhedens oplysninger" : path.split("/")[0];
  const page = c.pages[Number(m[1])];
  return page ? `/${page.slug}${m[2] != null ? `, blok ${Number(m[2]) + 1}` : ""}` : path;
}

const short = (t: string) => (t.length > 220 ? `${t.slice(0, 220)}…` : t);

export function FixSuggest({ f, ai }: { f: Finding; ai: FixAi }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [p, setP] = useState<Proposal | null>(null);
  const [comment, setComment] = useState("");
  const [used, setUsed] = useState(false);

  async function ask(request: string, from: Proposal | null) {
    setBusy(true);
    setError(null);
    const base = from?.base ?? JSON.stringify(ai.c);
    const content = from?.content ?? base;
    const history = from?.history ?? [];
    try {
      const r = await siteChat(ai.siteId, { content, history, request });
      if (!r.ok) setError(r.error);
      else {
        setP({ base, content: r.content, reply: r.reply, changed: from ? from.changed + r.changed : r.changed, history: [...history, { role: "user", text: request }, { role: "assistant", text: r.reply }] });
        setComment("");
      }
    } catch {
      setError("Noget gik galt. Prøv igen.");
    }
    setBusy(false);
  }

  if (used) return <p className="mt-1.5 text-[12px] text-[#1e7a36]">Forslaget er lagt i kladden. Tjekket opdaterer sig selv.</p>;

  if (!open)
    return (
      <button
        type="button"
        className="mt-1.5 text-[12px] font-medium text-[#0071e3] hover:underline disabled:opacity-40"
        onClick={() => {
          setOpen(true);
          void ask(requestFor(f, ai.c), null);
        }}
      >
        Lav forslag med nextviewAI
      </button>
    );

  const changes = p && p.content !== p.base ? textChanges(JSON.parse(p.base), JSON.parse(p.content)) : [];
  const stale = p ? JSON.stringify(ai.c) !== p.base : false;
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-[#f5f5f7] p-3">
      {busy && !p && <p className="text-[13px] text-[#6e6e73]">nextviewAI laver et forslag…</p>}
      {p && (
        <>
          <p className="whitespace-pre-line text-[13px] leading-snug text-[#1d1d1f]">{p.reply}</p>
          {changes.length > 0 && (
            <ul className="space-y-1.5">
              {changes.map((x, i) => (
                <li key={i} className="rounded-lg bg-white p-2 text-[12px] leading-snug ring-1 ring-black/[.05]">
                  <div className="text-[11px] font-medium text-[#8e8e93]">{where(x.at, ai.c)}</div>
                  {x.before && <div className="text-[#b3261e] line-through decoration-[#b3261e]/40">{short(x.before)}</div>}
                  {x.after && <div className="text-[#1e7a36]">{short(x.after)}</div>}
                </li>
              ))}
            </ul>
          )}
          {stale && <p className="text-[12px] text-[#b3261e]">Siden er ændret, siden forslaget blev lavet. Lav et nyt forslag, så intet går tabt.</p>}
          <textarea
            className={`${input} min-h-[56px] w-full text-[13px]`}
            value={comment}
            maxLength={2000}
            placeholder={changes.length ? "Skriv en kommentar, fx \"Kortere\" eller \"Brug ordet efterskole\"" : "Svar nextviewAI, fx med den e-mail, der mangler"}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={smallBtn} disabled={busy || !comment.trim()} onClick={() => void ask(comment.trim(), p)}>
              {busy ? "Retter…" : changes.length ? "Ret forslaget" : "Send svar"}
            </button>
            {changes.length > 0 && !stale && (
              <button
                type="button"
                className={blueBtn}
                disabled={busy}
                onClick={() => {
                  ai.replace(JSON.parse(p.content) as SiteContent);
                  setUsed(true);
                }}
              >
                Brug forslaget
              </button>
            )}
            {stale && (
              <button type="button" className={smallBtn} disabled={busy} onClick={() => void ask(requestFor(f, ai.c), null)}>
                Lav nyt forslag
              </button>
            )}
            <button type="button" className={smallBtn} disabled={busy} onClick={() => (setOpen(false), setP(null), setError(null))}>
              Luk
            </button>
          </div>
        </>
      )}
      {error && (
        <div className="flex items-center gap-2 text-[12px] text-[#b3261e]">
          {error}
          {!p && (
            <>
              <button type="button" className={smallBtn} disabled={busy} onClick={() => void ask(requestFor(f, ai.c), null)}>
                Prøv igen
              </button>
              <button type="button" className={smallBtn} disabled={busy} onClick={() => (setOpen(false), setError(null))}>
                Luk
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
