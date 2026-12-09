"use client";

/*
 * nextviewAI as a chat in the Website-builder (like the tour editor's): the
 * team writes what they want changed - texts, pages, blocks, design - and the
 * change lands in the draft at once, shown in the preview. "Fortryd" puts the
 * site back as it was before that message. Nothing is published from here.
 */
import { useEffect, useRef, useState } from "react";
import { siteChat, type SiteChatTurn } from "@/lib/actions/site-chat";
import { addSiteMemory } from "@/lib/actions/site-memory";
import type { SiteContent } from "@/lib/sites/content";

type Msg = SiteChatTurn & { undo?: string; changed?: number; remember?: { shared: boolean; text: string }[] };

const IDEAS = ["Gør forsidens øverste tekst kortere og skarpere", "Lav knapperne runde", "Tilføj en side om priser med de samme blokke som forsiden", "Gør farverne varmere"];

export function SiteChat({ siteId, c, replace }: { siteId: string; c: SiteContent; replace: (next: SiteContent) => void }) {
  const key = `site-chat-${siteId}`;
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? "[]") as Msg[];
    } catch {
      return [];
    }
  });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      // Only this tab, and without the undo copies (they can be big).
      sessionStorage.setItem(key, JSON.stringify(msgs.slice(-30).map((m) => ({ ...m, undo: undefined }))));
    } catch {}
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [msgs, key]);

  async function send(ask: string) {
    const request = ask.trim();
    if (!request || busy) return;
    setError(null);
    setBusy(true);
    const before = JSON.stringify(c);
    const history = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: request }]);
    setText("");
    try {
      const r = await siteChat(siteId, { content: before, history, request });
      if (!r.ok) {
        setError(r.error);
        setMsgs((m) => m.slice(0, -1));
        setText(request);
      } else {
        if (r.changed > 0) replace(JSON.parse(r.content) as SiteContent);
        setMsgs((m) => [...m, { role: "assistant", text: r.reply, changed: r.changed, undo: r.changed > 0 ? before : undefined, remember: r.askRemember }]);
      }
    } catch {
      setError("Noget gik galt. Prøv igen.");
      setMsgs((m) => m.slice(0, -1));
      setText(request);
    }
    setBusy(false);
  }

  const undo = (i: number) => {
    const m = msgs[i];
    if (!m.undo || !confirm("Sæt siden tilbage, som den var før denne ændring? Ændringer, du har lavet bagefter, forsvinder også.")) return;
    replace(JSON.parse(m.undo) as SiteContent);
    setMsgs((all) => all.map((x, j) => (j === i ? { ...x, undo: undefined, text: `${x.text}\n\n(Fortrudt.)` } : x)));
  };

  const remember = async (i: number, k: number) => {
    const n = msgs[i].remember?.[k];
    if (!n) return;
    const r = await addSiteMemory(siteId, n.text, n.shared);
    if (!r.ok) return setError(r.error);
    setMsgs((all) => all.map((x, j) => (j === i ? { ...x, remember: x.remember?.filter((_, q) => q !== k) } : x)));
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="px-1 text-[13px] text-[#6e6e73]">
        Skriv, hvad der skal ændres: tekster, sider, blokke eller design. Ændringen kommer i kladden med det samme, så du kan se den i forhåndsvisningen. Intet bliver udgivet, før du trykker Udgiv.
      </p>
      <div ref={log} className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto">
        {msgs.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {IDEAS.map((idea) => (
              <button key={idea} type="button" onClick={() => setText(idea)} className="rounded-full bg-white px-3 py-1.5 text-left text-[13px] text-[#1d1d1f] ring-1 ring-black/[.06] hover:bg-[#f5f5f7]">
                {idea}
              </button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-8 self-end rounded-2xl rounded-br-md bg-[#0071e3] px-3.5 py-2 text-[14px] text-white" : "mr-6 self-start rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-[14px] text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,.06)]"}>
            <p className="whitespace-pre-wrap">{m.text}</p>
            {m.role === "assistant" && (m.undo || (m.changed ?? 0) > 0) && (
              <div className="mt-1.5 flex items-center gap-3 text-[12px] text-[#8e8e93]">
                {(m.changed ?? 0) > 0 && <span>{m.changed === 1 ? "1 ændring" : `${m.changed} ændringer`} i kladden</span>}
                {m.undo && (
                  <button type="button" className="font-medium text-[#0071e3]" onClick={() => undo(i)}>
                    Fortryd
                  </button>
                )}
              </div>
            )}
            {m.remember?.map((n, k) => (
              <div key={k} className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2 text-[13px]">
                <span className="text-[#6e6e73]">Skal jeg huske{n.shared ? " (alle sider)" : ""}: </span>
                {n.text}
                <span className="ml-2 inline-flex gap-2">
                  <button type="button" className="font-medium text-[#0071e3]" onClick={() => void remember(i, k)}>
                    Ja
                  </button>
                  <button type="button" className="text-[#8e8e93]" onClick={() => setMsgs((all) => all.map((x, j) => (j === i ? { ...x, remember: x.remember?.filter((_, q) => q !== k) } : x)))}>
                    Nej
                  </button>
                </span>
              </div>
            ))}
          </div>
        ))}
        {busy && <div className="mr-6 self-start rounded-2xl bg-white px-3.5 py-2 text-[14px] text-[#8e8e93] shadow-[0_1px_3px_rgba(0,0,0,.06)]">nextviewAI arbejder…</div>}
      </div>
      {error && <p className="px-1 text-[13px] text-[#d70015]">{error}</p>}
      <form
        className="flex flex-col gap-2 rounded-2xl bg-white p-2.5 ring-1 ring-black/[.06]"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(text);
            }
          }}
          rows={3}
          maxLength={4000}
          placeholder="Hvad skal nextviewAI gøre?"
          className="w-full resize-none bg-transparent px-1.5 text-[14px] outline-none placeholder:text-[#8e8e93]"
        />
        <div className="flex items-center justify-between">
          {msgs.length > 0 ? (
            <button type="button" className="text-[12px] text-[#8e8e93] hover:text-[#1d1d1f]" onClick={() => setMsgs([])}>
              Ny samtale
            </button>
          ) : (
            <span />
          )}
          <button type="submit" disabled={busy || !text.trim()} className="rounded-full bg-[#0071e3] px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-40">
            {busy ? "Arbejder…" : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}
