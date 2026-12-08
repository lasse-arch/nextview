"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitSiteEdit } from "@/lib/actions/site-edit-customer";
import { CONTACT_FIELDS, MAX_EDIT_NOTE, MAX_EDIT_TEXT, type ContactField, type Editable, type EditImage, type EditKind } from "@/lib/sites/site-edit";
import { TEXT, type Lang } from "./text";

/*
 * "Ret hjemmesiden" in /kunde: the published site's texts, opening hours, contact details and pictures, page by page,
 * to correct and send (lib/sites/site-edit.ts). What is sent goes to the team, who put it on the site - nothing is
 * published from here. The server checks every change against the published site again (site-edit-customer.ts).
 */

export type EditorSite = { id: string; name: string; domain: string; editable: Editable; edits: { id: string; at: string; status: string; answer: string | null; count: number; note: string | null }[] };
type Draft = { kind: EditKind; page: string; block: number | null; field: string; text: string };

const keyOf = (d: Pick<Draft, "kind" | "page" | "block" | "field">) => `${d.kind}|${d.page}|${d.block}|${d.field}`;
const card = "rounded-3xl bg-white p-5 sm:p-6";
const input = "w-full rounded-xl border border-black/[.08] bg-[#fafafc] px-3 py-2 text-[15px] leading-snug focus:border-[#0071e3] focus:bg-white focus:outline-none";

export function SiteEditor({ site, lang, readOnly }: { site: EditorSite; lang: Lang; readOnly: boolean }) {
  const t = TEXT[lang].editor;
  const router = useRouter();
  const [slug, setSlug] = useState(site.editable.pages[0]?.slug ?? "");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const page = site.editable.pages.find((p) => p.slug === slug);
  const count = Object.keys(drafts).length;
  const perPage = useMemo(() => {
    const m: Record<string, number> = {};
    for (const d of Object.values(drafts)) if (d.kind !== "kontakt") m[d.page] = (m[d.page] ?? 0) + 1;
    return m;
  }, [drafts]);

  const put = (d: Draft, original: string) =>
    setDrafts((all) => {
      const next = { ...all };
      if (d.text === original) delete next[keyOf(d)];
      else next[keyOf(d)] = d;
      return next;
    });

  const send = () =>
    start(async () => {
      setMsg(null);
      const r = await submitSiteEdit(site.id, Object.values(drafts), note);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setDrafts({});
      setNote("");
      setMsg({ ok: true, text: t.sent(r.count) });
      router.refresh();
    });

  return (
    <>
      <section className={card}>
        <h2 className="text-[18px] font-bold tracking-tight">{t.contact}</h2>
        <p className="mb-3 mt-0.5 text-[14px] text-[#6e6e73]">{t.contactLead}</p>
        <div className="grid grid-cols-2 gap-3">
          {CONTACT_FIELDS.map(([f, label]) => {
            const d: Draft = { kind: "kontakt", page: "", block: null, field: f, text: "" };
            const original = site.editable.contact[f as ContactField];
            const value = drafts[keyOf(d)]?.text ?? original;
            return (
              <label key={f} className={f === "street" ? "col-span-2" : f === "zip" || f === "city" ? "" : "col-span-2 sm:col-span-1"}>
                <span className="mb-1 block text-[13px] font-medium text-[#6e6e73]">
                  {label}
                  {drafts[keyOf(d)] && <span className="ml-2 text-[#0071e3]">{t.changed}</span>}
                </span>
                <input className={input} value={value} maxLength={200} disabled={readOnly} inputMode={f === "phone" || f === "zip" ? "tel" : f === "email" ? "email" : "text"} onChange={(e) => put({ ...d, text: e.target.value }, original)} />
              </label>
            );
          })}
        </div>
      </section>

      {site.editable.pages.length === 0 ? (
        <section className={card}>
          <p className="text-[14px] text-[#6e6e73]">{t.none}</p>
        </section>
      ) : (
        <section className={card}>
          <span className="mb-2 block text-[13px] font-medium text-[#6e6e73]">{t.page}</span>
          <div className="flex flex-wrap gap-1.5">
            {site.editable.pages.map((p) => (
              <button key={p.slug} type="button" onClick={() => setSlug(p.slug)} className={`rounded-full px-3 py-1.5 text-[14px] font-medium ${p.slug === slug ? "bg-[#1d1d1f] text-white" : "bg-[#f2f2f7] text-[#1d1d1f] hover:bg-[#e9e9eb]"}`}>
                {p.title}
                {perPage[p.slug] ? <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${p.slug === slug ? "bg-white/20" : "bg-[#0071e3] text-white"}`}>{perPage[p.slug]}</span> : null}
              </button>
            ))}
          </div>
          <div className="mt-4 space-y-5">
            {page?.blocks.map((b, i) => (
              <div key={b.block} className="space-y-3 border-t border-black/[.06] pt-4 first:border-0 first:pt-0">
                <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[#8e8e93]">{b.title || t.block(i + 1)}</h3>
                {b.images.map((im) => (
                  <Picture key={im.field} siteId={site.id} im={im} page={slug} draft={drafts[keyOf({ kind: "billede", page: slug, block: b.block, field: im.field })]} readOnly={readOnly} lang={lang} onPick={(src) => put({ kind: "billede", page: slug, block: b.block, field: im.field, text: src }, im.src)} />
                ))}
                {b.texts.map((x) => {
                  const d: Draft = { kind: "tekst", page: slug, block: b.block, field: x.field, text: "" };
                  const value = drafts[keyOf(d)]?.text ?? x.value;
                  const long = x.value.length > 70 || x.value.includes("\n");
                  return (
                    <label key={x.field} className="block">
                      <span className="mb-1 block text-[13px] font-medium text-[#6e6e73]">
                        {x.label}
                        {drafts[keyOf(d)] && <span className="ml-2 text-[#0071e3]">{t.changed}</span>}
                      </span>
                      {long ? (
                        <textarea className={input} rows={Math.min(10, Math.ceil(value.length / 70) + 1)} value={value} maxLength={MAX_EDIT_TEXT} disabled={readOnly} onChange={(e) => put({ ...d, text: e.target.value }, x.value)} />
                      ) : (
                        <input className={input} value={value} maxLength={MAX_EDIT_TEXT} disabled={readOnly} onChange={(e) => put({ ...d, text: e.target.value }, x.value)} />
                      )}
                    </label>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      )}

      {!readOnly && count > 0 && (
        <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-full bg-white/95 py-2 pl-5 pr-2 shadow-[0_8px_30px_rgba(0,0,0,.12)] backdrop-blur">
          <span className="text-[14px] font-medium">{t.count(count)}</span>
          <button type="button" className="text-[14px] text-[#0071e3]" onClick={() => setDrafts({})}>
            {t.undo}
          </button>
          <button type="button" disabled={pending} onClick={send} className="ml-auto rounded-full bg-[#0071e3] px-4 py-1.5 text-[14px] font-semibold text-white disabled:opacity-40">
            {pending ? t.sending : t.send}
          </button>
        </div>
      )}

      <section className={card}>
        {readOnly ? (
          <p className="text-[14px] text-[#6e6e73]">{t.previewOnly}</p>
        ) : (
          <>
            <label className="block">
              <span className="mb-1 block text-[13px] font-medium text-[#6e6e73]">{t.note}</span>
              <textarea className={input} rows={2} value={note} maxLength={MAX_EDIT_NOTE} placeholder={t.notePlaceholder} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" disabled={pending || (!count && !note.trim())} onClick={send} className="rounded-full bg-[#0071e3] px-5 py-2 text-[15px] font-semibold text-white disabled:opacity-40">
                {pending ? t.sending : t.send}
              </button>
              <span className="text-[14px] text-[#6e6e73]">{t.count(count)}</span>
              {count > 0 && (
                <button type="button" className="ml-auto text-[14px] text-[#0071e3]" onClick={() => setDrafts({})}>
                  {t.undo}
                </button>
              )}
            </div>
          </>
        )}
        {msg && <p className={`mt-2 text-[14px] ${msg.ok ? "text-[#1e7a36]" : "text-[#d70015]"}`}>{msg.text}</p>}
      </section>

      {site.edits.length > 0 && (
        <section className={card}>
          <h2 className="text-[18px] font-bold tracking-tight">{t.history}</h2>
          <ul className="mt-2 divide-y divide-black/[.06]">
            {site.edits.map((e) => (
              <li key={e.id} className="py-2.5 text-[14px]">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{t.count(e.count)}</span>
                  <span className="shrink-0 text-[12px] text-[#6e6e73]">{new Date(e.at).toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "short", year: "numeric" })}</span>
                </div>
                <p className={e.status === "lagt-ind" ? "text-[#1e7a36]" : e.status === "afvist" ? "text-[#6e6e73]" : "text-[#0071e3]"}>{t.status[e.status] ?? e.status}</p>
                {e.answer && <p className="mt-0.5 text-[#1d1d1f]">{e.answer}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Picture({ siteId, im, draft, readOnly, lang, onPick }: { siteId: string; im: EditImage; page: string; draft?: Draft; readOnly: boolean; lang: Lang; onPick: (src: string) => void }) {
  const t = TEXT[lang].editor;
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = draft?.text ?? im.src;
  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    const r = await fetch(`/api/kunde/hjemmeside/${siteId}/billede`, { method: "POST", body: form }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { url?: string; error?: string } | null;
    setBusy(false);
    if (!r?.ok || !j?.url) return setError(j?.error ?? "Billedet kunne ikke lægges op.");
    onPick(j.url);
  };
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/kunde/hjemmeside/${siteId}/billede?f=${encodeURIComponent(src)}`} alt={im.alt} className="h-20 w-28 flex-none rounded-xl bg-[#f2f2f7] object-cover" />
      <div className="min-w-0 space-y-1">
        <p className="text-[13px] font-medium text-[#6e6e73]">
          {t.picture}
          {draft && <span className="ml-2 text-[#0071e3]">{t.changed}</span>}
        </p>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="rounded-full bg-[#f2f2f7] px-3 py-1 text-[13px] font-medium hover:bg-[#e9e9eb] disabled:opacity-40">
              {busy ? t.uploading : t.change}
            </button>
            {draft && (
              <button type="button" onClick={() => onPick(im.src)} className="text-[13px] text-[#0071e3]">
                {t.undo}
              </button>
            )}
          </div>
        )}
        {error && <p className="text-[13px] text-[#d70015]">{error}</p>}
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
      </div>
    </div>
  );
}
