"use client";

import { useEffect, useState } from "react";
import { apiUrl } from "../tours/api";
import { TEXT_FEEDBACK_CSS, TextFeedback } from "./text-feedback";

/*
 * Kundegennemsyn: on the review link (/p/<token>) the tour gets a "Giv
 * feedback" button - a text field and Send, nothing else. Where they stand
 * and what they see is kept by itself (the view, to fly back to, and a
 * picture of it). What others have said is listed, with "Gå hertil".
 */

export type ReviewView = { href: string; ss: number; room: string | null };
type Note = {
  id: string;
  kind: string;
  text: string;
  author: string | null;
  href: string | null;
  room: string | null;
  topic?: string | null;
  /** Tekst-feedback: the text as it was (`text` is the new one). */
  oldText?: string | null;
  status: string;
};

/** What a note can be about: the spot they stand at, or something general. */
const TOPICS: [string | null, string][] = [
  [null, "Dette sted"],
  ["menu", "Menuen"],
  ["funktioner", "Funktioner"],
  ["design", "Design"],
  ["andet", "Andet"],
];

export function FeedbackLayer({
  token,
  view,
  shot,
  onGo,
  onBar,
}: {
  /** The bar is open (not folded into the tab) - on a phone the tour makes room for it at the bottom. */
  onBar?: (open: boolean) => void;
  token: string;
  /** Where the visitor stands and looks now (null before they're in the tour). */
  view: () => Promise<ReviewView | null>;
  /** A picture of what they see now (a data URL). */
  shot: () => Promise<string | null>;
  onGo: (href: string) => void;
}) {
  const [step, setStep] = useState<null | "write" | "list" | "approve" | "tekst" | "hjaelp">(null);
  /** Left "Tekst-feedback" with "Vis hvor": a button brings them back to the list. */
  const [textsAway, setTextsAway] = useState(false);
  /** "Godkend touren": done already (by them or us), and the name they sign with. */
  const [approved, setApproved] = useState<string | null>(null);
  /** The notes-only link (reviewNoteToken) can't approve - the button is left out. */
  const [mayApprove, setMayApprove] = useState(true);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  /** null = about the spot they stand at; else general feedback about the menu, the functions … */
  const [topic, setTopic] = useState<string | null>(null);
  const [here, setHere] = useState<{
    view: ReviewView | null;
    image: string | null;
  } | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Starts folded into a small tab at the right edge, so it is not in the way of the tour (the welcome, "Vis mig rundt", menus) - a tap opens the bar.
  const [small, setSmall] = useState(() => {
    try {
      return typeof window === "undefined" || sessionStorage.getItem("fb-small") !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    onBar?.(!small);
  }, [small, onBar]);
  const fold = (v: boolean) => {
    setSmall(v);
    try {
      sessionStorage.setItem("fb-small", v ? "1" : "0");
    } catch {}
    // The first time the bar is opened (in this browser): how to give feedback.
    if (!v) {
      try {
        if (localStorage.getItem("fb-hjaelp")) return;
        localStorage.setItem("fb-hjaelp", "1");
      } catch {}
      setStep("hjaelp");
    }
  };

  const load = () =>
    fetch(apiUrl(`/api/tour-feedback?token=${encodeURIComponent(token)}`))
      .then((r) => (r.ok ? r.json() : []))
      .then(setNotes)
      .catch(() => {});
  // The customer has the tour up: noted only once someone actually touches it - drags in the tour, scrolls, taps or types.
  // A mail filter (Microsoft Defender, Mimecast …) opens links in a real browser to check them, but never touches the page.
  // A drag in the 3D tour happens inside Matterport's frame and doesn't reach this page: the page losing focus to that
  // frame is the sign. Once per page load (the server counts a new visit after 10 minutes away).
  useEffect(() => {
    let sent = false;
    const note = () => {
      if (sent || document.visibilityState !== "visible") return;
      sent = true;
      stop();
      void fetch(apiUrl("/api/tour-review"), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), keepalive: true }).catch(() => {});
    };
    const intoFrame = () => window.setTimeout(() => document.activeElement?.tagName === "IFRAME" && note(), 0);
    const kinds = ["pointerdown", "touchstart", "wheel", "keydown", "scroll"] as const;
    const stop = () => {
      for (const k of kinds) window.removeEventListener(k, note, true);
      window.removeEventListener("blur", intoFrame);
    };
    for (const k of kinds) window.addEventListener(k, note, { capture: true, passive: true });
    window.addEventListener("blur", intoFrame);
    return stop;
  }, [token]);
  useEffect(() => {
    load();
    fetch(apiUrl(`/api/tour-review?token=${encodeURIComponent(token)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((r: { approvedAt: string | null; canApprove?: boolean } | null) => {
        if (r?.approvedAt) setApproved(r.approvedAt);
        if (r && r.canApprove === false) setMayApprove(false);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function approve() {
    setBusy(true);
    const r = await fetch(apiUrl("/api/tour-review"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, name }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setMsg((await r?.json().catch(() => null))?.error ?? "Det kunne ikke sendes - prøv igen.");
    setApproved(new Date().toISOString());
    setStep(null);
    setMsg("Tak! Touren er godkendt - vi har fået besked.");
    setTimeout(() => setMsg(null), 4000);
  }

  /** Straight to writing - where they stand and what they see is kept by itself. */
  async function open() {
    setStep("write");
    window.dispatchEvent(new Event("hv-pause")); // a playing story stops where it is, so the note is about what they see now
    const [v, pic] = await Promise.all([view(), shot()]);
    setHere({ view: v, image: pic });
  }

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    const r = await fetch(apiUrl("/api/tour-feedback"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        text,
        ...(topic
          ? { topic }
          : {
              href: here?.view?.href,
              ss: here?.view?.ss,
              room: here?.view?.room,
              image: here?.image,
            }),
        device: `${window.innerWidth}×${window.innerHeight} · ${navigator.userAgent.slice(0, 80)}`,
      }),
    }).catch(() => null);
    setBusy(false);
    if (!r?.ok)
      return setMsg(
        (await r?.json().catch(() => null))?.error ??
          "Det kunne ikke sendes - prøv igen.",
      );
    setText("");
    setTopic(null);
    setHere(null);
    setStep(null);
    setMsg("Tak! Vi har fået det.");
    setTimeout(() => setMsg(null), 3000);
    load();
  }

  return (
    <>
      {small ? (
        <button type="button" className="fb-tab" onClick={() => fold(false)}>
          Feedback{notes.length ? ` · ${notes.length}` : ""}
        </button>
      ) : (
        <div className="fb-bar">
          <span className="fb-tag">Gennemsyn</span>
          <button type="button" className="fb-main" onClick={open}>
            Giv feedback
          </button>
          <button type="button" className="fb-tekster" onClick={() => setStep("tekst")}>
            <span className="fb-wide">Tekst-feedback</span>
            <span className="fb-narrow">Tekster</span>
          </button>
          {approved ? (
            <span className="fb-ok">Godkendt ✓</span>
          ) : mayApprove ? (
            <button type="button" className="fb-godkend" onClick={() => setStep("approve")}>
              Godkend
            </button>
          ) : null}
          <button
            type="button"
            className="fb-list"
            onClick={() => setStep(step === "list" ? null : "list")}
          >
            {notes.length ? (
              <>
                {notes.length}
                <span className="fb-wide"> indtil nu</span>
              </>
            ) : (
              "Ingen endnu"
            )}
          </button>
          <button type="button" className="fb-hjaelp" aria-label="Sådan giver I feedback" title="Sådan giver I feedback" onClick={() => setStep(step === "hjaelp" ? null : "hjaelp")}>
            ?
          </button>
          <button
            type="button"
            className="fb-fold"
            aria-label="Gør mindre"
            title="Gør mindre"
            onClick={() => fold(true)}
          >
            ›
          </button>
        </div>
      )}

      {step === "write" && (
        <div className="fb-sheet" role="dialog" aria-label="Feedback">
          <div className="fb-card">
            <div className="fb-head">
              <b>Din feedback</b>
              <button
                type="button"
                aria-label="Luk"
                onClick={() => setStep(null)}
              >
                ×
              </button>
            </div>
            <div className="fb-om" role="group" aria-label="Om">
              {TOPICS.map(([t, label]) => (
                <button key={label} type="button" aria-pressed={topic === t} className={topic === t ? "on" : ""} onClick={() => setTopic(t)}>
                  {label}
                </button>
              ))}
            </div>
            <textarea
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                topic === "menu"
                  ? "Hvad skal ændres i menuen? Fx et punkt, der mangler, eller en anden rækkefølge."
                  : topic === "funktioner"
                  ? "Hvad skal touren kunne? Fx en knap, en rundvisning eller noget, der ikke virker."
                  : topic === "design"
                  ? "Farver, skrift, logo eller billeder - hvad skal ændres?"
                  : topic
                  ? "Skriv din feedback."
                  : "Skriv det, du gerne vil have ændret her - eller noget, der ikke virker. Vi kan se, hvor du står."
              }
            />
            <button
              type="button"
              className="fb-send"
              disabled={busy || !text.trim()}
              onClick={send}
            >
              {busy ? "Sender…" : "Send"}
            </button>
          </div>
        </div>
      )}

      {step === "tekst" && (
        <TextFeedback
          token={token}
          sent={notes.filter((n) => n.topic === "tekst" && n.oldText).map((n) => ({ oldText: n.oldText!, text: n.text, status: n.status }))}
          onClose={() => setStep(null)}
          onGo={(href) => {
            setStep(null);
            setTextsAway(true);
            onGo(href);
          }}
          onSent={(count) => {
            setStep(null);
            setMsg(`Tak! Vi har fået ${count} ${count === 1 ? "tekst" : "tekster"}.`);
            setTimeout(() => setMsg(null), 3500);
            load();
          }}
        />
      )}
      {textsAway && step !== "tekst" && (
        <button
          type="button"
          className="tf-back"
          onClick={() => {
            setTextsAway(false);
            setStep("tekst");
          }}
        >
          ‹ Tilbage til teksterne
        </button>
      )}

      {step === "hjaelp" && (
        <div className="fb-sheet" role="dialog" aria-label="Sådan giver I feedback" onClick={(e) => e.target === e.currentTarget && setStep(null)}>
          <div className="fb-card">
            <div className="fb-head">
              <b>Sådan giver I feedback</b>
              <button type="button" aria-label="Luk" onClick={() => setStep(null)}>
                ×
              </button>
            </div>
            <ol className="fb-trin">
              <li>
                <span className="fb-trin-k fb-main">Giv feedback</span>
                <p>Gå hen til det sted i touren, det handler om, og tryk Giv feedback. Skriv, hvad der skal ændres - vi kan se, hvor I står, og får et billede af det, I ser. Handler det om noget generelt, så vælg Menuen, Funktioner, Design eller Andet.</p>
              </li>
              <li>
                <span className="fb-trin-k fb-tekster">Tekst-feedback</span>
                <p>Her står alle tourens tekster samlet, efter hvor de står. Skriv den nye tekst under dem, I vil have ændret, og lad resten stå. Vis hvor viser jer stedet i touren. Til sidst sender I alle rettelser på én gang - det, I skriver, bliver gemt imens.</p>
              </li>
              <li>
                <span className="fb-trin-k fb-list">{notes.length ? `${notes.length} indtil nu` : "Ingen endnu"}</span>
                <p>Her ser I det, der er skrevet indtil nu, og hvad vi har rettet.</p>
              </li>
              {mayApprove && (
                <li>
                  <span className="fb-trin-k fb-godkend">Godkend</span>
                  <p>Når alt er, som det skal være, trykker I Godkend. Så gør vi touren klar til jer.</p>
                </li>
              )}
            </ol>
            <button type="button" className="fb-send" onClick={() => setStep(null)}>
              Forstået
            </button>
          </div>
        </div>
      )}

      {step === "approve" && (
        <div className="fb-sheet" role="dialog" aria-label="Godkend touren">
          <div className="fb-card">
            <div className="fb-head">
              <b>Godkend touren?</b>
              <button type="button" aria-label="Luk" onClick={() => setStep(null)}>
                ×
              </button>
            </div>
            <p className="fb-tekst">
              Touren bliver godkendt og meldt færdig, og vi gør den klar til jer med det samme. I får linket på mail.
              {notes.some((n) => n.status !== "done") ? " Jeres rettelser, der ikke er løst endnu, retter vi stadig." : ""}
            </p>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jeres navn (valgfrit)" maxLength={80} />
            <button type="button" className="fb-send fb-send-ok" disabled={busy} onClick={approve}>
              {busy ? "Sender…" : "Ja, godkend touren"}
            </button>
            <button type="button" className="fb-ikke" disabled={busy} onClick={() => setStep(null)}>
              Ikke endnu
            </button>
          </div>
        </div>
      )}

      {step === "list" && (
        <div className="fb-panel">
          <div className="fb-head">
            <b>Feedback indtil nu</b>
            <button
              type="button"
              aria-label="Luk"
              onClick={() => setStep(null)}
            >
              ×
            </button>
          </div>
          {notes.length === 0 && (
            <p className="fb-empty">Ingen har skrevet noget endnu.</p>
          )}
          <ul>
            {notes.map((n) => (
              <li key={n.id} className={n.status === "done" ? "done" : ""}>
                {n.status === "done" && (
                  <span className="fb-k fb-loest">✓ Løst</span>
                )}
                {n.topic === "tekst" && n.oldText ? (
                  <p>
                    <s className="fb-old">{n.oldText}</s>
                    <br />
                    {n.text}
                  </p>
                ) : (
                  <p>{n.text}</p>
                )}
                <small>
                  {n.topic === "tekst" ? `Tekst${n.room ? `: ${n.room}` : ""}` : n.topic ? `Om ${TOPICS.find(([t]) => t === n.topic)?.[1].toLowerCase() ?? n.topic}` : n.room}
                  {n.href && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep(null);
                        onGo(n.href!);
                      }}
                    >
                      Gå hertil ›
                    </button>
                  )}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}

      {msg && <div className="fb-toast">{msg}</div>}
    </>
  );
}

export const FEEDBACK_CSS = `
.fb-bar{position:absolute;top:calc(14px + env(safe-area-inset-top,0px));left:50%;translate:-50% 0;z-index:40;display:flex;align-items:center;gap:6px;padding:5px;border-radius:999px;background:rgba(20,22,24,.86);color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.3);backdrop-filter:blur(8px)}
.fb-tag{padding:0 8px 0 10px;font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#ffcc00}
.fb-bar button{white-space:nowrap;border:0;border-radius:999px;font:inherit;font-weight:700;font-size:13px;cursor:pointer;padding:8px 14px}
.fb-main{background:#ffcc00;color:#1d1d1f}
.fb-tekster{background:#fff;color:#1d1d1f}
.fb-old{color:#8e8e93}
.fb-narrow{display:none}
.fb-bar .fb-hjaelp{width:32px;height:32px;padding:0;background:rgba(255,255,255,.12);color:#fff;font-size:15px}
.fb-trin{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:12px}
.fb-trin li{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.fb-trin p{margin:0;font-size:14px;line-height:1.45;color:#3a3a3c}
.fb-trin-k{display:inline-block;border-radius:999px;padding:6px 12px;font-size:13px;font-weight:700}
.fb-trin-k.fb-tekster{box-shadow:inset 0 0 0 1.5px #d2d2d7}
.fb-trin-k.fb-list{background:#3a3a3c;color:#fff}
.fb-list{background:rgba(255,255,255,.12);color:#fff}
.fb-godkend{background:#34c759;color:#fff}
.fb-ok{padding:8px 12px;font-size:13px;font-weight:700;color:#7ee29a;white-space:nowrap}
.fb-tekst{margin:0;font-size:14px;line-height:1.45;color:#3a3a3c}
.fb-send.fb-send-ok{background:#34c759}
.fb-ikke{display:block;width:100%;margin-top:8px;padding:12px;border:0;border-radius:999px;background:#f2f2f7;color:#1d1d1f;font:inherit;font-weight:700;font-size:15px;cursor:pointer}
.fb-sheet{position:absolute;inset:0;z-index:46;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.4)}
.fb-card,.fb-panel{width:min(440px,100%);max-height:100%;overflow-y:auto;border-radius:20px;background:#fff;color:#1d1d1f;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.4);display:flex;flex-direction:column;gap:10px}
.fb-head{display:flex;align-items:center;justify-content:space-between}
.fb-head b{font-size:17px}
.fb-head button{width:30px;height:30px;border:0;border-radius:50%;background:#f2f2f7;font-size:18px;cursor:pointer}
.fb-card textarea,.fb-card input{width:100%;border:0;border-radius:12px;background:#f2f2f7;font:inherit;font-size:15px;padding:10px 12px;outline:none}
.fb-card textarea{min-height:96px;resize:vertical}
.fb-om{display:flex;flex-wrap:wrap;gap:6px}
.fb-om button{border:0;border-radius:999px;background:#f2f2f7;color:#1d1d1f;font:inherit;font-size:13px;font-weight:600;padding:6px 12px;cursor:pointer}
.fb-om button.on{background:#1d1d1f;color:#fff}
.fb-send{border:0;border-radius:12px;background:#0071e3;color:#fff;font:inherit;font-weight:700;font-size:15px;padding:11px;cursor:pointer}
.fb-send:disabled{opacity:.4}
.fb-panel{position:absolute;top:calc(64px + env(safe-area-inset-top,0px));left:50%;translate:-50% 0;z-index:44;max-height:calc(100% - 90px)}
.fb-panel ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.fb-panel li{padding:10px 12px;border-radius:12px;background:#f5f5f7}
.fb-panel li.done{opacity:.55}
.fb-panel p{margin:6px 0 4px;font-size:14px;line-height:1.4}
.fb-panel small{display:flex;align-items:center;gap:8px;font-size:12px;color:#6e6e73}
.fb-panel small button{margin-left:auto;border:0;background:none;color:#0071e3;font:inherit;font-weight:600;cursor:pointer}
.fb-k{display:inline-block;margin-right:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:#e8f0fe;color:#0058b0}
.fb-k.fb-loest{display:inline-flex;align-items:center;gap:3px;margin:0 0 4px;background:#e3f5e8;color:#248a3d}
.fb-empty{font-size:14px;color:#6e6e73}
.fb-toast{position:absolute;left:50%;bottom:24px;translate:-50% 0;z-index:47;padding:10px 16px;border-radius:999px;background:#1d1d1f;color:#fff;font-weight:600;font-size:14px}
.fb-bar .fb-fold{padding:8px 11px;background:none;color:#fff;opacity:.7;font-size:16px;line-height:1}
.fb-tab{position:absolute;right:0;top:50%;z-index:40;translate:0 -50%;writing-mode:vertical-rl;rotate:180deg;border:0;border-radius:0 10px 10px 0;padding:12px 7px;background:#ffcc00;color:#1d1d1f;font:inherit;font-weight:800;font-size:12px;letter-spacing:.04em;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)}
/* While a story plays, its progress bars own the top of the screen - the bar steps down below them. */
.hv:has(.hv-story-play) .fb-bar{top:86px}
@media (max-width:760px){
  /* On a phone the open bar is a toolbar along the bottom edge, and the tour makes room for it - nothing of the tour (its menu, the overview's boxes, cards) is under it. */
  .hv.hv-fb-aaben{bottom:calc(56px + env(safe-area-inset-bottom,0px))}
  .fb-bar{position:fixed;top:auto;left:0;right:0;bottom:0;translate:none;z-index:60;justify-content:center;gap:4px;padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px));border-radius:0;background:#141618;box-shadow:0 -6px 18px rgba(0,0,0,.25)}
  .hv:has(.hv-story-play) .fb-bar{top:auto}
  .fb-bar .fb-tag{display:none}
  .fb-bar .fb-wide{display:none}
  .fb-bar .fb-narrow{display:inline}
  .fb-bar button{padding:8px 11px}
  .fb-bar .fb-hjaelp{width:30px;height:30px;padding:0}
  .fb-panel{top:auto;bottom:12px;max-height:70%}
  .tf-back{bottom:calc(20px + env(safe-area-inset-bottom,0px))}
}
` + TEXT_FEEDBACK_CSS;
