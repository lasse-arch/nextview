"use client";

/*
 * nextviewAI as a chat in the Website-builder (like the tour editor's): the
 * team writes what they want changed - texts, pages, blocks, design - and the
 * change lands in the draft at once, shown in the preview. "Fortryd" puts the
 * site back as it was before that message. Nothing is published from here.
 * Pictures and films can be attached (button, drop or paste): they are made fit
 * for phones before upload - pictures a WebP of at most 2400 px, films a light
 * .mp4 that plays by itself plus an HD one - and nextviewAI sees the pictures.
 */
import { useContext, useEffect, useRef, useState } from "react";
import { siteChat, type SiteChatAttachment, type SiteChatTurn } from "@/lib/actions/site-chat";
import { MediaContext, uploadFilm, useUpload } from "./media";
import { addSiteMemory } from "@/lib/actions/site-memory";
import { proposeDesign } from "@/lib/actions/design-agent";
import type { SiteContent } from "@/lib/sites/content";

/** design: a change the design's code has to make - the design-agent turns it into a pull request we approve (pictures: the
 * previews from the message that asked, kept in memory only). */
type Msg = SiteChatTurn & {
  undo?: string;
  changed?: number;
  remember?: { shared: boolean; text: string }[];
  design?: { ask: string; pictures?: string[]; busy?: boolean; done?: { summary: string; url?: string }; error?: string };
};

type Attached = { id: number; name: string; size?: number; thumb?: string; label: string; share: number; ready?: SiteChatAttachment; error?: string };

/** A small JPEG of a picture for nextviewAI to look at (it can't open the site's own addresses). */
async function previewOf(file: File): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return undefined;
  }
}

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
  const { siteId: mediaSite } = useContext(MediaContext);
  const { upload: uploadPicture } = useUpload();
  const [files, setFiles] = useState<Attached[]>([]);
  const pick = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const working = files.some((f) => !f.ready && !f.error);

  const patch = (id: number, p: Partial<Attached>) => setFiles((all) => all.map((f) => (f.id === id ? { ...f, ...p } : f)));
  async function attach(dropped: File[]) {
    // Some drags (fx a screenshot straight from macOS) hand over the same file twice; and a file already attached isn't added again.
    const seen = new Set(files.map((f) => f.name + "|" + (f.size ?? "")));
    const list = dropped.filter((file) => {
      const k = file.name + "|" + file.size;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    for (const file of list.slice(0, 6)) {
      const id = ++nextId.current;
      const film = file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
      const picture = file.type.startsWith("image/");
      if (!film && !picture) {
        setFiles((all) => [...all, { id, name: file.name, size: file.size, label: "", share: 0, error: "Kun billeder og film" }]);
        continue;
      }
      setFiles((all) => [...all, { id, name: file.name, size: file.size, thumb: picture ? URL.createObjectURL(file) : undefined, label: picture ? "Gør billedet klar" : "Starter", share: 0 }]);
      try {
        if (picture) {
          const [up, preview] = await Promise.all([uploadPicture(file), previewOf(file)]);
          if (!up) throw new Error("Billedet kunne ikke gemmes");
          patch(id, { ready: { kind: "billede", src: up.url, name: file.name, width: up.width, height: up.height, preview } });
        } else {
          const step = (label: string, share: number) => patch(id, { label, share });
          const web = await uploadFilm(mediaSite || siteId, file, "web", step);
          const hd = await uploadFilm(mediaSite || siteId, file, "hd", step);
          patch(id, { ready: { kind: "film", src: web, hd, name: file.name } });
        }
      } catch (err) {
        patch(id, { error: err instanceof Error ? err.message : "Kunne ikke uploades" });
      }
    }
  }

  useEffect(() => {
    try {
      // Only this tab, and without the undo copies (they can be big).
      sessionStorage.setItem(key, JSON.stringify(msgs.slice(-30).map((m) => ({ ...m, undo: undefined, design: m.design && { ...m.design, pictures: undefined, busy: undefined } }))));
    } catch {}
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [msgs, key]);

  async function send(ask: string) {
    const attachments = files.flatMap((f) => (f.ready ? [f.ready] : []));
    const request = ask.trim();
    if ((!request && !attachments.length) || busy || working) return;
    const shown = [request, attachments.length ? `Vedhæftet: ${attachments.map((a) => a.name).join(", ")}` : ""].filter(Boolean).join("\n\n");
    setError(null);
    setBusy(true);
    const before = JSON.stringify(c);
    const history = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: shown }]);
    setText("");
    try {
      const r = await siteChat(siteId, { content: before, history, request, attachments });
      if (!r.ok) {
        setError(r.error);
        setMsgs((m) => m.slice(0, -1));
        setText(request);
      } else {
        if (r.changed > 0) replace(JSON.parse(r.content) as SiteContent);
        setFiles([]);
        const pictures = attachments.flatMap((a) => (a.kind === "billede" && a.preview ? [a.preview] : []));
        setMsgs((m) => [...m, { role: "assistant", text: r.reply, changed: r.changed, undo: r.changed > 0 ? before : undefined, remember: r.askRemember, design: r.designAsk ? { ask: r.designAsk, pictures } : undefined }]);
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

  const setDesign = (i: number, d: Partial<NonNullable<Msg["design"]>>) => setMsgs((all) => all.map((x, j) => (j === i && x.design ? { ...x, design: { ...x.design, ...d } } : x)));
  const design = async (i: number) => {
    const d = msgs[i].design;
    if (!d || d.busy) return;
    setDesign(i, { busy: true, error: undefined });
    try {
      const r = await proposeDesign(siteId, { request: d.ask, skin: typeof c.skin === "string" ? c.skin : undefined, pictures: d.pictures });
      if (r.ok) setDesign(i, { busy: false, done: { summary: r.summary, url: r.pr?.url } });
      else setDesign(i, { busy: false, error: r.error });
    } catch {
      setDesign(i, { busy: false, error: "Noget gik galt. Prøv igen." });
    }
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
        Skriv, hvad der skal ændres: tekster, sider, blokke eller design. Træk billeder og film ind her, så gør nextviewAI dem klar til telefoner og sætter dem ind. Ændringen kommer i kladden med det samme, så du kan se den i forhåndsvisningen. Intet bliver udgivet, før du trykker Udgiv.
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
            {m.design && (
              <div className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-[13px]">
                {m.design.done ? (
                  <>
                    <p className="font-medium text-[#1d1d1f]">Designforslaget er klar til at blive set igennem</p>
                    <p className="mt-0.5 text-[#6e6e73]">{m.design.done.summary}</p>
                    <p className="mt-1 text-[#6e6e73]">Når det er godkendt og lagt ind, ses det i forhåndsvisningen og kommer på siden ved næste Udgiv.</p>
                    {m.design.done.url && (
                      <a href={m.design.done.url} target="_blank" rel="noreferrer" className="mt-1 inline-block font-medium text-[#0071e3]">
                        Se forslaget
                      </a>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-[#6e6e73]">Det kræver en ændring i designets kode. nextviewAI laver et forslag, som en af jer ser igennem og godkender, før det kommer på siden.</p>
                    <button type="button" disabled={m.design.busy} className="mt-1.5 rounded-full bg-[#0071e3] px-3 py-1 text-[12px] font-medium text-white disabled:opacity-60" onClick={() => void design(i)}>
                      {m.design.busy ? "Laver forslaget… (op til et par minutter)" : "Lav et designforslag"}
                    </button>
                    {m.design.error && <p className="mt-1 text-[#d70015]">{m.design.error}</p>}
                  </>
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
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void attach(Array.from(e.dataTransfer.files));
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {files.map((f) => (
              <div key={f.id} className="flex max-w-full items-center gap-2 rounded-xl bg-[#f5f5f7] py-1 pl-1 pr-2 text-[12px]">
                {f.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.thumb} alt="" className="h-8 w-8 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1d1d1f] text-[10px] font-semibold text-white">FILM</span>
                )}
                <span className="min-w-0">
                  <span className="block max-w-[160px] truncate font-medium">{f.name}</span>
                  <span className={`block ${f.error ? "text-[#d70015]" : "text-[#8e8e93]"}`}>{f.error ?? (f.ready ? (f.ready.kind === "film" ? "Klar: telefon og HD" : "Klar til telefon og computer") : `${f.label}… ${f.share} %`)}</span>
                </span>
                <button type="button" aria-label={`Fjern ${f.name}`} className="ml-1 text-[#8e8e93] hover:text-[#d70015]" onClick={() => setFiles((all) => all.filter((x) => x.id !== f.id))}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files);
            if (pasted.length) {
              e.preventDefault();
              void attach(pasted);
            }
          }}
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
          <div className="flex items-center gap-3">
            <button type="button" className="rounded-full bg-[#f5f5f7] px-3 py-1 text-[12px] font-medium text-[#1d1d1f] hover:bg-[#e8e8ed]" onClick={() => pick.current?.click()}>
              + Billede eller film
            </button>
            {msgs.length > 0 && (
              <button type="button" className="text-[12px] text-[#8e8e93] hover:text-[#1d1d1f]" onClick={() => setMsgs([])}>
                Ny samtale
              </button>
            )}
          </div>
          <input
            ref={pick}
            type="file"
            multiple
            accept="image/*,video/*,.mov,.mp4"
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              e.target.value = "";
              void attach(list);
            }}
          />
          <button type="submit" disabled={busy || working || (!text.trim() && !files.some((f) => f.ready))} className="rounded-full bg-[#0071e3] px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-40">
            {busy ? "Arbejder…" : working ? "Gør klar…" : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}
