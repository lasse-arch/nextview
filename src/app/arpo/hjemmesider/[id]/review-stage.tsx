"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendReview, setFeedbackStatus, setReviewLink } from "@/lib/actions/site-review";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { applyTextFix, FEEDBACK_STATUS, plain, reviewProgress, type FeedbackStatus, type ReviewFeedback, type ReviewView } from "@/lib/sites/review";
import type { Edit, Go } from "./stages";
import { Intro } from "./stages";
import { Area, blueBtn, Choice, Group, input, smallBtn } from "./ui";

/*
 * Kundens gennemsyn, the team's side: sending a saved version to the customer
 * (/gennemsyn/<link>), the secret link with its QR code, how far they are
 * (pages approved, the whole site), and everything they wrote, page by page
 * with a picture of the spot. A text correction goes into the draft with one
 * press ("Sæt ind"); a bigger wish goes to nextviewAI on the block it is
 * about; each one is marked Rettet, Spørgsmål (the customer sees the
 * question) or Ikke ændret.
 */

export type ReviewData = { review: ReviewView | null; feedback: ReviewFeedback[]; token: string | null; hasDeal: boolean; approvedAny: { by: string | null; at: string } | null };

const noSub = () => () => {};
const when = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short" });
const STATUS_COLOR: Record<FeedbackStatus, string> = { ny: "bg-[#0071e3]/10 text-[#0071e3]", rettet: "bg-[#34c759]/15 text-[#1e7a36]", spoergsmaal: "bg-[#ff9500]/15 text-[#a05a00]", ikke: "bg-black/[.06] text-[#6e6e73]" };

export function ReviewStage({ siteId, c, edit, go, data, latest, hasDraft }: { siteId: string; c: SiteContent; edit: Edit; go: Go; data: ReviewData; latest: number; hasDraft: boolean }) {
  const router = useRouter();
  const { review, token, hasDeal } = data;
  /** Corrections put in here: marked at once, without reloading the editor (the draft is still being saved). */
  const [local, setLocal] = useState<Record<string, FeedbackStatus>>({});
  const feedback = data.feedback.map((f) => (local[f.id] ? { ...f, status: local[f.id] } : f));
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<"aabne" | "alle">("aabne");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  // The page's own address, known only in the browser - read after it has loaded, so the server's HTML and the browser's agree.
  const origin = useSyncExternalStore(noSub, () => window.location.origin, () => "");
  const link = token ? `${origin}/gennemsyn/${token}` : null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) =>
    start(async () => {
      setMsg(null);
      const res = await fn().catch(() => ({ ok: false, error: "Det gik ikke. Prøv igen." }));
      if (!res.ok) return setMsg({ ok: false, text: res.error ?? "Det gik ikke." });
      if (ok) setMsg({ ok: true, text: ok });
      router.refresh();
    });

  if (!hasDeal)
    return (
      <div className="space-y-4">
        <Intro>Kundens gennemsyn er til kundernes sider. Kobl siden til en kunde under Opstart for at sende den.</Intro>
      </div>
    );

  const slugs = c.pages.map((p) => p.slug);
  const progress = review ? reviewProgress(review, slugs) : null;
  const shown = feedback.filter((f) => (filter === "aabne" ? f.status === "ny" || f.status === "spoergsmaal" : true));
  const byPage = slugs.map((s) => ({ slug: s, items: shown.filter((f) => f.page === s) })).filter((g) => g.items.length);
  const label = (slug: string) => {
    const p = c.pages.find((x) => x.slug === slug);
    return p ? pageLabel(p) : slug ? `/${slug}` : "Forsiden";
  };

  const putIn = (f: ReviewFeedback) => {
    // Tried on a copy first: edit() hands its change to React for later, so it can't say whether the text was found.
    if (!applyTextFix(structuredClone(c), f)) return setMsg({ ok: false, text: "Teksten kunne ikke findes i kladden. Den er måske ændret siden. Ret den i hånden under Indhold." });
    edit((d) => void applyTextFix(d, f));
    setLocal((x) => ({ ...x, [f.id]: "rettet" }));
    start(async () => {
      const res = await setFeedbackStatus(f.id, "rettet").catch(() => ({ ok: false as const, error: "Rettelsen er sat ind, men kunne ikke markeres som rettet." }));
      setMsg(res.ok ? { ok: true, text: "Rettelsen er sat ind i kladden. Gem en version, og send den igen, når I er klar." } : { ok: false, text: res.error });
    });
  };

  return (
    <div className="space-y-4">
      <Intro>
        Før lanceringen går kunden siden igennem, side for side, på mobil og computer. De peger og skriver, retter tekster direkte, og godkender hver side og til sidst hele hjemmesiden. Det låser op for lanceringen.
      </Intro>

      <Group title="Send til kunden" hint="Kunden ser altid en gemt version, aldrig det, I arbejder på lige nu.">
        {review && (
          <p className="text-[14px]">
            Version {review.version} er sendt {when(review.at)}
            {review.sentByName ? ` af ${review.sentByName}` : ""}.{" "}
            {progress && (progress.done ? <b className="text-[#1e7a36]">Godkendt af {review.approvedByName ?? "kunden"} {review.approvedAt ? when(review.approvedAt) : ""}</b> : <span>{progress.approved} af {progress.total} sider er godkendt.</span>)}
          </p>
        )}
        {review && !progress?.done && (
          <div className="h-1.5 overflow-hidden rounded-full bg-black/[.08]">
            <div className={`h-full rounded-full bg-[#0071e3] ${["w-0", "w-1/12", "w-2/12", "w-3/12", "w-4/12", "w-5/12", "w-6/12", "w-7/12", "w-8/12", "w-9/12", "w-10/12", "w-11/12", "w-full"][Math.round(((progress?.approved ?? 0) / Math.max(1, progress?.total ?? 1)) * 12)]}`} />
          </div>
        )}
        {(!review || review.version !== latest) && (
          <>
            {hasDraft && <p className="text-[13px] text-[#a05a00]">Der er ændringer i kladden, som ikke er gemt som en version. De kommer ikke med. Gem en version under Udgivelse først.</p>}
            <Area value={message} onChange={setMessage} rows={3} placeholder={review ? "Det har vi rettet siden sidst (vises for kunden)" : "En hilsen til kunden (valgfri)"} />
            <button type="button" className={blueBtn} disabled={pending} onClick={() => run(() => sendReview(siteId, message).then((r) => (r.ok && setMessage(""), r)), review ? `Version ${latest} er sendt. Godkendte sider starter forfra.` : `Version ${latest} er sendt til kunden.`)}>
              {review ? `Send version ${latest} i stedet` : `Send version ${latest} til gennemsyn`}
            </button>
          </>
        )}
      </Group>

      {review && (
        <Group title="Kundens link" hint="Alle med linket kan se siden og skrive. Kun den, der godkender, kan godkende, og det sker på kundens eget login (/kunde).">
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
                <p className="min-w-0 flex-1 text-[13px] text-[#6e6e73]">Til mødet: kunden scanner koden og går siden igennem på sin egen telefon.</p>
                <div className="flex gap-1.5">
                  <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setReviewLink(siteId, "new"), "Der er lavet et nyt link. Det gamle virker ikke længere.")}>
                    Nyt link
                  </button>
                  <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setReviewLink(siteId, "off"), "Linket er slået fra.")}>
                    Slå fra
                  </button>
                </div>
              </div>
            </>
          ) : (
            <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setReviewLink(siteId, "on"))}>
              Slå linket til
            </button>
          )}
        </Group>
      )}
      {msg && <p className={`text-[13px] ${msg.ok ? "text-[#1e7a36]" : "text-[#d70015]"}`}>{msg.text}</p>}

      {feedback.length > 0 && (
        <Group
          title={`Det har kunden skrevet (${feedback.filter((f) => f.status === "ny").length} nye)`}
          aside={<Choice value={filter} options={[["aabne", "Åbne"], ["alle", "Alle"]] as const} onChange={setFilter} />}
        >
          {!byPage.length && <p className="text-[13px] text-[#6e6e73]">Intet åbent. Godt arbejde.</p>}
          {byPage.map((g) => (
            <div key={g.slug} className="space-y-2">
              <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[#8e8e93]">
                {label(g.slug)} {review?.pages[g.slug] && <span className="ml-1 normal-case text-[#1e7a36]">✓ godkendt</span>}
              </h3>
              {g.items.map((f) => (
                <Item key={f.id} f={f} siteId={siteId} pending={pending} run={run} onPut={() => putIn(f)} onAi={() => go("indhold", { page: f.page, block: f.block ?? undefined, ask: f.text })} onShow={() => go("indhold", { page: f.page, block: f.block ?? undefined })} />
              ))}
            </div>
          ))}
        </Group>
      )}
    </div>
  );
}

function Item({ f, siteId, pending, run, onPut, onAi, onShow }: { f: ReviewFeedback; siteId: string; pending: boolean; run: (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => void; onPut: () => void; onAi: () => void; onShow: () => void }) {
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState(f.answer ?? "");
  const open = f.status === "ny" || f.status === "spoergsmaal";
  return (
    <div className="rounded-xl p-3 ring-1 ring-black/[.06]">
      <div className="flex gap-3">
        {f.hasImage && (
          <a href={`/api/sites/${siteId}/gennemsyn/${f.id}`} target="_blank" rel="noreferrer" className="flex-none">
            {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route (admins only) */}
            <img src={`/api/sites/${siteId}/gennemsyn/${f.id}`} alt={`Stedet ${f.spot ?? ""}`} className={`rounded-lg object-cover object-top ring-1 ring-black/[.06] ${f.device === "mobil" ? "h-[110px] w-[60px]" : "h-[80px] w-[128px]"}`} />
          </a>
        )}
        <div className="min-w-0 flex-1">
          {f.kind === "tekst" ? (
            <p className="text-[14px]">
              <span className="text-[#8e8e93] line-through">{plain(f.oldText ?? "")}</span>
              <br />
              {f.text}
            </p>
          ) : (
            <p className="whitespace-pre-line text-[14px]">{f.text}</p>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#8e8e93]">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_COLOR[f.status]}`}>{FEEDBACK_STATUS[f.status]}</span>
            {[f.author, when(f.at), f.device, f.block != null ? `blok ${f.block + 1}` : null, f.spot && f.kind === "note" ? `ved "${f.spot}"` : null, `version ${f.version}`].filter(Boolean).join(", ")}
          </p>
          {f.answer && !asking && <p className="mt-1 text-[13px] text-[#6e6e73]">Svar til kunden: {f.answer}</p>}
        </div>
      </div>
      {asking ? (
        <div className="mt-2 space-y-2">
          <Area value={answer} onChange={setAnswer} rows={2} placeholder="Spørgsmålet til kunden (de ser det ved det, de skrev)" />
          <div className="flex gap-1.5">
            <button type="button" className={blueBtn} disabled={pending || !answer.trim()} onClick={() => (run(() => setFeedbackStatus(f.id, "spoergsmaal", answer), "Spørgsmålet er sendt til kunden."), setAsking(false))}>
              Send spørgsmålet
            </button>
            <button type="button" className={smallBtn} onClick={() => setAsking(false)}>
              Fortryd
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {f.kind === "tekst" && open && (
            <button type="button" className={blueBtn} disabled={pending} onClick={onPut}>
              Sæt ind
            </button>
          )}
          {f.kind === "note" && open && f.block != null && (
            <button type="button" className={smallBtn} onClick={onAi}>
              Lad nextviewAI gøre det
            </button>
          )}
          <button type="button" className={smallBtn} onClick={onShow}>
            Vis blokken
          </button>
          {open && (
            <>
              <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setFeedbackStatus(f.id, "rettet"))}>
                Rettet
              </button>
              <button type="button" className={smallBtn} onClick={() => setAsking(true)}>
                Spørg kunden
              </button>
              <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setFeedbackStatus(f.id, "ikke"))}>
                Ikke ændret
              </button>
            </>
          )}
          {!open && (
            <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setFeedbackStatus(f.id, "ny"))}>
              Åbn igen
            </button>
          )}
        </div>
      )}
    </div>
  );
}
