"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiUrl } from "../tours/api";
import { GROUP_ORDER, type TextSpot } from "../tours/text-spots";

/*
 * "Tekst-feedback" on the review link: every text in the tour in one list,
 * grouped by where it stands (Velkomsten, Menuen, Stedkort …). Each shows the
 * text as it is now with a field for the new one, and "Vis hvor" flies the
 * tour there (the list keeps what's written). Only changed texts are sent -
 * in one go, with "Send". What's written is kept in this browser until sent.
 */

export type SentText = { oldText: string; text: string; status: string };

const draftKey = (token: string) => `tekstfb:${token}`;

export function TextFeedback({
  token,
  sent,
  onClose,
  onGo,
  onSent,
}: {
  token: string;
  /** Texts already sent from this link (theirs or someone else's) - shown on the text. */
  sent: SentText[];
  onClose: () => void;
  /** Fly to where a text stands - the sheet closes, "Tilbage til teksterne" brings it back. */
  onGo: (href: string) => void;
  onSent: (count: number) => void;
}) {
  const [spots, setSpots] = useState<TextSpot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(draftKey(token)) ?? "{}") as Record<string, string>;
    } catch {
      return {};
    }
  });
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(apiUrl(`/api/tour-feedback?token=${encodeURIComponent(token)}&tekster=1`))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s: TextSpot[]) => setSpots(s))
      .catch(() => setError("Teksterne kunne ikke hentes - prøv igen om lidt."));
  }, [token]);
  // Kept as they write, so a "Vis hvor" or a closed tab doesn't lose anything.
  useEffect(() => {
    try {
      localStorage.setItem(draftKey(token), JSON.stringify(drafts));
    } catch {}
  }, [drafts, token]);
  // Where they were in the list, when they come back from "Vis hvor".
  useEffect(() => {
    if (!spots || !list.current) return;
    try {
      const y = Number(sessionStorage.getItem(`${draftKey(token)}:y`));
      if (y) list.current.scrollTop = y;
    } catch {}
  }, [spots, token]);
  const keepScroll = () => {
    try {
      sessionStorage.setItem(`${draftKey(token)}:y`, String(list.current?.scrollTop ?? 0));
    } catch {}
  };

  const changed = useMemo(() => (spots ?? []).filter((s) => drafts[s.text]?.trim() && drafts[s.text].trim() !== s.text), [spots, drafts]);
  const sentBy = useMemo(() => new Map(sent.map((x) => [x.oldText, x])), [sent]);

  const groups = useMemo(() => {
    const words = q.trim().toLowerCase();
    const shown = (spots ?? []).filter((s) => (!words || `${s.text} ${s.where} ${s.group}`.toLowerCase().includes(words)) && (!onlyMine || drafts[s.text]?.trim()));
    const by = new Map<string, TextSpot[]>();
    for (const s of shown) by.set(s.group, [...(by.get(s.group) ?? []), s]);
    const rank = (g: string) => (GROUP_ORDER.includes(g) ? GROUP_ORDER.indexOf(g) : g === "Andet" ? 999 : 500);
    return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], "da"));
  }, [spots, q, onlyMine, drafts]);

  async function send() {
    if (!changed.length) return;
    setBusy(true);
    setError(null);
    const r = await fetch(apiUrl("/api/tour-feedback"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        topic: "tekst",
        author: name,
        items: changed.map((s) => ({ old: s.text, text: drafts[s.text].trim() })),
        device: `${window.innerWidth}×${window.innerHeight} · ${navigator.userAgent.slice(0, 80)}`,
      }),
    }).catch(() => null);
    setBusy(false);
    const res = (await r?.json().catch(() => null)) as { count?: number; error?: string } | null;
    if (!r?.ok) return setError(res?.error ?? "Det kunne ikke sendes - prøv igen.");
    setDrafts({});
    try {
      localStorage.removeItem(draftKey(token));
    } catch {}
    onSent(res?.count ?? changed.length);
  }

  return (
    <div className="tf-sheet" role="dialog" aria-label="Tekst-feedback">
      <div className="tf-card">
        <div className="tf-head">
          <div>
            <b>Tekst-feedback</b>
            <p>Her er alle tekster i touren. Skriv en ny tekst under dem, I vil have ændret - resten lader I bare stå.</p>
          </div>
          <button type="button" aria-label="Luk" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="tf-tools">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg i teksterne" aria-label="Søg i teksterne" />
          <button type="button" aria-pressed={onlyMine} className={onlyMine ? "on" : ""} onClick={() => setOnlyMine(!onlyMine)}>
            Mine rettelser{changed.length ? ` (${changed.length})` : ""}
          </button>
        </div>
        <div className="tf-list" ref={list}>
          {!spots && !error && <p className="tf-empty">Henter teksterne …</p>}
          {spots && groups.length === 0 && <p className="tf-empty">{onlyMine ? "Du har ikke rettet noget endnu." : "Ingen tekster passer på søgningen."}</p>}
          {groups.map(([group, items]) => (
            <section key={group}>
              <h3>
                {group} <span>{items.length}</span>
              </h3>
              {items.map((s) => {
                const before = sentBy.get(s.text);
                const value = drafts[s.text] ?? "";
                return (
                  <div key={s.text} className={`tf-item${value.trim() && value.trim() !== s.text ? " tf-edited" : ""}`}>
                    <div className="tf-where">
                      <span>{s.where || group}</span>
                      {s.more > 0 && <span className="tf-more">Står {s.more + 1} steder - rettes alle steder</span>}
                      {s.href && (
                        <button
                          type="button"
                          onClick={() => {
                            keepScroll();
                            onGo(s.href!);
                          }}
                        >
                          Vis hvor ›
                        </button>
                      )}
                    </div>
                    <label>Nuværende tekst</label>
                    <p className="tf-old">{s.text}</p>
                    {before && (
                      <p className="tf-sent">
                        {before.status === "done" ? "✓ Rettet til" : "Sendt"}: &quot;{before.text}&quot;
                      </p>
                    )}
                    <label>
                      Ny tekst
                    </label>
                    <textarea
                      aria-label={`Ny tekst for: ${s.text.slice(0, 60)}`}
                      rows={Math.min(8, Math.max(1, Math.ceil(Math.max(value.length, s.text.length) / 60)))}
                      value={value}
                      placeholder="Skriv den nye tekst - eller lad feltet stå tomt"
                      onChange={(e) => setDrafts((d) => ({ ...d, [s.text]: e.target.value }))}
                    />
                    {!value && (
                      <button type="button" className="tf-copy" onClick={() => setDrafts((d) => ({ ...d, [s.text]: s.text }))}>
                        Start med den nuværende tekst
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
        <div className="tf-foot">
          {error && <p className="tf-error">{error}</p>}
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dit navn (valgfrit)" maxLength={80} aria-label="Dit navn" />
          <button type="button" className="tf-send" disabled={busy || !changed.length} onClick={send}>
            {busy ? "Sender…" : changed.length ? `Send ${changed.length} ${changed.length === 1 ? "rettelse" : "rettelser"}` : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const TEXT_FEEDBACK_CSS = `
.tf-sheet{position:absolute;inset:0;z-index:46;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.45)}
.tf-card{width:min(720px,100%);height:min(860px,100%);display:flex;flex-direction:column;border-radius:20px;background:#fff;color:#1d1d1f;box-shadow:0 20px 60px rgba(0,0,0,.4);overflow:hidden}
.tf-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 16px 10px}
.tf-head b{font-size:19px}
.tf-head p{margin:4px 0 0;font-size:14px;line-height:1.4;color:#6e6e73}
.tf-head button{flex:none;width:32px;height:32px;border:0;border-radius:50%;background:#f2f2f7;font-size:19px;cursor:pointer}
.tf-tools{display:flex;gap:8px;padding:0 16px 10px;border-bottom:1px solid #e5e5ea}
.tf-tools input{flex:1;min-width:0;border:0;border-radius:10px;background:#f2f2f7;font:inherit;font-size:15px;padding:9px 12px;outline:none}
.tf-tools button{flex:none;border:0;border-radius:999px;background:#f2f2f7;font:inherit;font-size:13px;font-weight:600;padding:0 12px;cursor:pointer}
.tf-tools button.on{background:#1d1d1f;color:#fff}
.tf-list{flex:1;overflow-y:auto;padding:0 16px 16px;-webkit-overflow-scrolling:touch}
.tf-list h3{position:sticky;top:0;z-index:1;margin:0;padding:12px 0 8px;background:#fff;font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#1d1d1f}
.tf-list h3 span{margin-left:4px;color:#8e8e93;font-weight:600}
.tf-item{margin-bottom:10px;padding:12px;border-radius:14px;background:#f5f5f7;display:flex;flex-direction:column;gap:4px}
.tf-item.tf-edited{background:#fff8d6;box-shadow:inset 0 0 0 1.5px #ffcc00}
.tf-where{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:12px;color:#6e6e73}
.tf-where .tf-more{padding:1px 8px;border-radius:999px;background:#e8f0fe;color:#0058b0;font-weight:600}
.tf-where button{margin-left:auto;border:0;background:none;padding:0;color:#0071e3;font:inherit;font-weight:700;cursor:pointer}
.tf-item label{margin-top:4px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8e8e93}
.tf-old{margin:0;font-size:15px;line-height:1.45;white-space:pre-wrap}
.tf-sent{margin:2px 0 0;font-size:13px;color:#248a3d}
.tf-item textarea{width:100%;border:1px solid #d2d2d7;border-radius:10px;background:#fff;font:inherit;font-size:15px;line-height:1.45;padding:8px 10px;outline:none;resize:vertical}
.tf-item textarea:focus{border-color:#0071e3;box-shadow:0 0 0 3px rgba(0,113,227,.15)}
.tf-copy{align-self:flex-start;border:0;background:none;padding:2px 0;color:#0071e3;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.tf-empty{color:#6e6e73;font-size:14px}
.tf-foot{display:flex;flex-wrap:wrap;gap:8px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid #e5e5ea;background:#fff}
.tf-foot input{flex:1;min-width:140px;border:0;border-radius:12px;background:#f2f2f7;font:inherit;font-size:15px;padding:10px 12px;outline:none}
.tf-send{flex:none;border:0;border-radius:12px;background:#0071e3;color:#fff;font:inherit;font-weight:700;font-size:15px;padding:10px 18px;cursor:pointer}
.tf-send:disabled{opacity:.4}
.tf-error{flex-basis:100%;margin:0;color:#d70015;font-size:14px}
.tf-back{position:absolute;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));translate:-50% 0;z-index:45;border:0;border-radius:999px;background:#ffcc00;color:#1d1d1f;font:inherit;font-weight:800;font-size:14px;padding:11px 18px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.35)}
@media (max-width:760px){
  .tf-sheet{padding:0}
  .tf-card{width:100%;height:100%;border-radius:0;padding-top:env(safe-area-inset-top,0px)}
  .tf-back{bottom:calc(140px + env(safe-area-inset-bottom,0px))}
}
`;
