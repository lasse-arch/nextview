"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { siteChat, type SiteChatTurn } from "@/lib/actions/site-chat";
import { blueBtn, input, smallBtn } from "./ui";
import { fieldName } from "./text-leaves";

/** A suggestion shown in the preview, with what the banner over it does. `owner` is the box that made it. */
export type Suggestion = { owner: string; content: SiteContent; approve: () => void; reject: () => void };

/** What nextviewAI's suggestions need from the studio. */
export type FixAi = {
  siteId: string;
  c: SiteContent;
  replace: (next: SiteContent) => void;
  /** Shows a suggestion in the preview (null = the draft again, only if it is still this owner's). */
  suggest?: (s: Suggestion | null, owner: string) => void;
};

type Proposal = { base: string; content: string; reply: string; history: SiteChatTurn[] };
type Change = { at: string; before: string; after: string };

/** What differs between two versions of the content: where, before and after (texts and design values alike). */
function changesIn(a: unknown, b: unknown, at = "", out: Change[] = []): Change[] {
  if (out.length >= 12) return out;
  const leaf = (v: unknown) => v == null || typeof v !== "object";
  if (leaf(a) || leaf(b)) {
    const s = (v: unknown) => (v == null ? "" : typeof v === "object" ? (Array.isArray(v) ? `${v.length} punkter` : "(blok)") : String(v));
    if (s(a) !== s(b) || leaf(a) !== leaf(b)) out.push({ at, before: s(a), after: s(b) });
    return out;
  }
  const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
  for (const k of keys) changesIn((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], at ? `${at}/${k}` : k, out);
  return out;
}

function where(path: string, c: SiteContent): string {
  const keys = path.split("/");
  const m = /^pages\/(\d+)(?:\/blocks\/(\d+))?\/?(.*)$/.exec(path);
  if (!m) return keys[0] === "business" ? `Virksomheden, ${fieldName(keys.slice(1).map((k) => (/^\d+$/.test(k) ? Number(k) : k)))}` : keys[0] === "theme" ? "Design for hele siden" : keys.join(" / ");
  const page = c.pages[Number(m[1])];
  const rest = m[3] ? m[3].split("/").map((k) => (/^\d+$/.test(k) ? Number(k) : k)) : [];
  return `${page ? `/${page.slug}` : "Ny side"}${m[2] != null ? `, blok ${Number(m[2]) + 1}` : ""}${rest.length ? `, ${fieldName(rest)}` : ""}`;
}

const short = (t: string) => (t.length > 240 ? `${t.slice(0, 240)}…` : t);

/*
 * A suggestion is kept in this browser until it is approved or turned down (not put in the draft), so leaving the
 * panel and coming back finds it again. The content it was made from is kept as a fingerprint with the keys in a fixed
 * order (the saved draft comes back with its keys in another order), so a page changed since is still seen as changed.
 */
const KEPT = "nv-forslag:";
const MAX_KEPT = 6;
type Kept = { at: number; baseHash: string; content: string; reply: string; history: SiteChatTurn[] };
function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])]));
  return v;
}
function fingerprint(c: unknown): string {
  const s = JSON.stringify(sorted(c));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}-${(h >>> 0).toString(36)}`;
}
const keptKey = (siteId: string, keep: string) => `${KEPT}${siteId}:${keep}`;
export function keptProposal(siteId: string, keep: string): Kept | null {
  try {
    const raw = localStorage.getItem(keptKey(siteId, keep));
    return raw ? (JSON.parse(raw) as Kept) : null;
  } catch {
    return null;
  }
}
function keepProposal(siteId: string, keep: string, k: Kept | null) {
  try {
    if (!k) return localStorage.removeItem(keptKey(siteId, keep));
    // Only the newest few, so the browser's storage never fills up.
    const all = Object.keys(localStorage)
      .filter((x) => x.startsWith(KEPT) && x !== keptKey(siteId, keep))
      .map((x) => {
        try {
          return { x, at: (JSON.parse(localStorage.getItem(x) ?? "{}") as Kept).at ?? 0 };
        } catch {
          return { x, at: 0 };
        }
      })
      .sort((a, b) => b.at - a.at);
    for (const old of all.slice(MAX_KEPT - 1)) localStorage.removeItem(old.x);
    localStorage.setItem(keptKey(siteId, keep), JSON.stringify(k));
  } catch {
    // Full or blocked storage: the suggestion just isn't kept.
  }
}

/**
 * One suggestion from nextviewAI that nothing touches until it is approved: it is shown in the preview, the changes are
 * listed before and after, a comment makes a new one from it, and "Godkend" puts it in the draft. `start` = the first
 * request, sent at once; without it the team writes the first comment.
 */
export function ProposalBox({ ai, start, placeholder, initial = "", wrap, onDone, keep }: { ai: FixAi; start?: string; placeholder?: string; /** Text already in the comment field. */ initial?: string; /** Puts the team's words in context (e.g. which block) before they go to nextviewAI. */ wrap?: (text: string) => string; onDone?: (used: boolean) => void; /** A lasting name for what the suggestion is about: it is kept until approved or turned down. */ keep?: string }) {
  const owner = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [p, setP] = useState<Proposal | null>(() => {
    if (!keep || typeof window === "undefined") return null;
    const k = keptProposal(ai.siteId, keep);
    if (!k) return null;
    const now = JSON.stringify(ai.c);
    // Made from the page as it is: shown as before. Changed since: shown as changed (a new one is made from a comment).
    return { base: fingerprint(ai.c) === k.baseHash ? now : "", content: k.content, reply: k.reply, history: k.history };
  });
  const [comment, setComment] = useState(initial);
  const [used, setUsed] = useState(false);
  const started = useRef(false);
  const aiRef = useRef(ai);
  useEffect(() => {
    aiRef.current = ai;
  });

  async function ask(request: string, from: Proposal | null) {
    setBusy(true);
    setError(null);
    const base = from?.base ?? JSON.stringify(aiRef.current.c);
    const history = from?.history ?? [];
    try {
      const r = await siteChat(aiRef.current.siteId, { content: from?.content ?? base, history, request: wrap && request !== start ? wrap(request) : request });
      if (!r.ok) setError(r.error);
      else {
        const next = { base, content: r.content, reply: r.reply, history: [...history, { role: "user" as const, text: request }, { role: "assistant" as const, text: r.reply }] };
        setP(next);
        if (keep && next.content !== base) keepProposal(aiRef.current.siteId, keep, { at: Date.now(), baseHash: fingerprint(JSON.parse(base)), content: next.content, reply: next.reply, history: next.history });
        setComment("");
      }
    } catch {
      setError("Noget gik galt. Prøv igen.");
    }
    setBusy(false);
  }

  useEffect(() => {
    if (p) started.current = true;
    if (start && !started.current) {
      started.current = true;
      const t = setTimeout(() => void ask(start, null), 0);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  const changed = Boolean(p && p.content !== p.base);
  const stale = p ? !p.base || JSON.stringify(ai.c) !== p.base : false;
  const approve = () => {
    if (!p) return;
    aiRef.current.replace(JSON.parse(p.content) as SiteContent);
    if (keep) keepProposal(aiRef.current.siteId, keep, null);
    aiRef.current.suggest?.(null, owner);
    setUsed(true);
    onDone?.(true);
  };
  const reject = () => {
    aiRef.current.suggest?.(null, owner);
    if (keep) keepProposal(aiRef.current.siteId, keep, null);
    setP(null);
    setError(null);
    onDone?.(false);
  };
  const approveRef = useRef(approve);
  const rejectRef = useRef(reject);
  useEffect(() => {
    approveRef.current = approve;
    rejectRef.current = reject;
  });

  // The suggestion in the preview while it can be approved; the draft again when it goes.
  const shown = changed && !stale && !used ? p!.content : null;
  useEffect(() => {
    const s = aiRef.current.suggest;
    if (!s) return;
    if (shown) s({ owner, content: JSON.parse(shown) as SiteContent, approve: () => approveRef.current(), reject: () => rejectRef.current() }, owner);
    else s(null, owner);
  }, [shown, owner]);
  useEffect(() => () => aiRef.current.suggest?.(null, owner), [owner]);

  if (used) return <p className="text-[12px] text-[#1e7a36]">Godkendt og lagt i kladden. Intet er udgivet.</p>;

  const changes = p && changed && p.base ? changesIn(JSON.parse(p.base), JSON.parse(p.content)) : [];
  return (
    <div className="space-y-2 rounded-xl bg-[#f5f8ff] p-3 ring-1 ring-[#0071e3]/15">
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
          {changed && !stale && <p className="text-[12px] text-[#6e6e73]">Forslaget vises i forhåndsvisningen. Intet er gemt, før du godkender.</p>}
          {stale && <p className="text-[12px] text-[#b3261e]">Siden er ændret, siden forslaget blev lavet. Lav et nyt forslag, så intet går tabt.</p>}
        </>
      )}
      {(p || !start) && (
        <>
          <textarea
            className={`${input} min-h-[56px] w-full bg-white text-[13px]`}
            value={comment}
            maxLength={2000}
            placeholder={p ? (changed ? "Skriv en kommentar til forslaget, fx \"Kortere\" eller \"Mørk baggrund\"" : "Svar nextviewAI") : (placeholder ?? "Hvad skal nextviewAI rette?")}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && comment.trim() && !busy) void ask(comment.trim(), p);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={p ? smallBtn : blueBtn} disabled={busy || !comment.trim()} onClick={() => void ask(comment.trim(), stale ? null : p)}>
              {busy ? "Arbejder…" : !p ? "Lav forslag" : changed ? "Ret forslaget" : "Send svar"}
            </button>
            {changed && !stale && (
              <button type="button" className={blueBtn} disabled={busy} onClick={approve}>
                Godkend
              </button>
            )}
            {p && (
              <button type="button" className={smallBtn} disabled={busy} onClick={reject}>
                {changed ? "Afvis" : "Luk"}
              </button>
            )}
          </div>
        </>
      )}
      {error && <p className="text-[12px] text-[#b3261e]">{error}</p>}
      {error && !p && start && (
        <div className="flex gap-2">
          <button type="button" className={smallBtn} disabled={busy} onClick={() => void ask(start, null)}>
            Prøv igen
          </button>
          <button type="button" className={smallBtn} onClick={() => onDone?.(false)}>
            Luk
          </button>
        </div>
      )}
    </div>
  );
}
