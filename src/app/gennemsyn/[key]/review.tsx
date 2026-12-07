"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveReviewPage, approveReviewSite } from "@/lib/actions/site-review-answer";
import { FEEDBACK_STATUS, plain, reviewProgress, type PageText, type ReviewDevice, type ReviewFeedback, type ReviewView } from "@/lib/sites/review";

/*
 * The customer's review of their new website (page.tsx). The page itself in
 * a frame, as a phone or a computer, with four ways to work: look around
 * (links work), point and write (the next click picks the spot), correct text
 * (click a text on the page and write in it) and every text of the page as a
 * list. Beside it: what was written about the page and what happened to it,
 * and approving the page. When every page is approved, the whole site.
 */

type PageInfo = { slug: string; label: string; texts: PageText[] };
type Props = {
  k: string;
  site: { id: string; name: string };
  via: "link" | "login";
  canApprove: boolean;
  who: string | null;
  review: ReviewView | null;
  pages: PageInfo[];
  feedback: ReviewFeedback[];
};
type Mode = "se" | "peg" | "ret" | "liste";
type Spot = { block: number | null; spot: string };
type Edit = { id: number; block: number | null; field: string | null; oldText: string; text: string; spot: string; el?: HTMLElement };

const MODES: [Mode, string][] = [
  ["se", "Kig rundt"],
  ["peg", "Peg og skriv"],
  ["ret", "Ret tekst"],
  ["liste", "Alle tekster"],
];
const HINT: Record<Mode, string> = {
  se: "Klik rundt på siden som en besøgende. Links virker.",
  peg: "Klik på det, der skal ændres, og skriv, hvad I tænker.",
  ret: "Klik på en tekst på siden, og skriv direkte i den.",
  liste: "Alle sidens tekster. Ret dem her, og send rettelserne.",
};
const date = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "long" });
const btn = "rounded-full bg-[#0071e3] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#0077ed] disabled:opacity-50";
const card = "rounded-3xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,.06)]";
const field = "w-full rounded-2xl bg-[#f5f5f7] p-3 text-[15px] outline-none focus:ring-2 focus:ring-[#0071e3]";
const STATUS_COLOR: Record<ReviewFeedback["status"], string> = { ny: "bg-black/[.06] text-[#6e6e73]", rettet: "bg-[#34c759]/15 text-[#1e7a36]", spoergsmaal: "bg-[#ff9500]/15 text-[#a05a00]", ikke: "bg-black/[.06] text-[#6e6e73]" };

/** The part of the page that was clicked: its section's heading, or a bit of its text. */
function spotOf(target: Element): string {
  if (target.closest("header,nav")) return "Toppen og menuen";
  if (target.closest("footer")) return "Bunden af siden";
  const b = target.closest("[data-b]");
  const head = b?.querySelector("h1,h2,h3")?.textContent?.trim();
  return (head || target.textContent || "").replace(/\s+/g, " ").trim().slice(0, 140);
}
const blockOf = (target: Element): number | null => {
  const n = Number(target.closest("[data-b]")?.getAttribute("data-b"));
  return Number.isInteger(n) && n >= 0 ? n : null;
};
/** The elements of a block ([data-b] is display:contents - it has no box of its own to outline). */
const boxesOf = (target: Element): HTMLElement[] => {
  const b = target.closest("[data-b]") ?? target.closest("header,footer");
  if (!b) return [];
  return b.hasAttribute("data-b") ? ([...b.children] as HTMLElement[]) : [b as HTMLElement];
};
const TEXT_TAGS = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,figcaption,blockquote,label";
const INLINE_TAGS = "a,button,span,small,strong,em,b";

export function SiteReviewPage({ k, site, via, canApprove, who, review, pages, feedback }: Props) {
  const [slug, setSlug] = useState(pages[0]?.slug ?? "");
  const [device, setDevice] = useState<ReviewDevice>("computer");
  const [phone, setPhone] = useState(false);
  const [mode, setMode] = useState<Mode>("peg");

  useEffect(() => {
    const m = window.matchMedia("(max-width: 639px)");
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);

  if (!review)
    return (
      <Shell site={site}>
        <section className={`${card} mt-6`}>
          <p className="text-[16px]">Vi har ikke sendt hjemmesiden til gennemsyn endnu. Når den er klar, kommer den her.</p>
        </section>
      </Shell>
    );

  const page = pages.find((p) => p.slug === slug) ?? pages[0];
  const shown: ReviewDevice = phone ? "mobil" : device;
  const progress = reviewProgress(review, pages.map((p) => p.slug));
  const open = !review.approvedAt;
  const count = (s: string) => feedback.filter((f) => f.page === s && f.version === review.version).length;

  return (
    <Shell site={site}>
      <Progress review={review} progress={progress} />
      {review.message && <p className="mt-4 max-w-3xl whitespace-pre-line text-[16px] leading-relaxed">{review.message}</p>}
      {review.approvedAt && (
        <p className="mt-5 rounded-2xl bg-[#34c759]/10 p-4 text-[15px] text-[#1e7a36]">
          Tak. {review.approvedByName ?? "I"} godkendte hjemmesiden {date(review.approvedAt)}. Nu gør vi klar til lanceringen.
        </p>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* The pages */}
        <nav aria-label="Sider" className="min-w-0">
          <select className={`${field} lg:hidden`} value={page.slug} onChange={(e) => setSlug(e.target.value)} aria-label="Side">
            {pages.map((p) => (
              <option key={p.slug} value={p.slug}>
                {review.pages[p.slug] ? "✓ " : ""}
                {p.label}
              </option>
            ))}
          </select>
          <ul className="hidden max-h-[78vh] space-y-0.5 overflow-y-auto lg:block">
            {pages.map((p) => (
              <li key={p.slug}>
                <button type="button" onClick={() => setSlug(p.slug)} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[14px] ${p.slug === page.slug ? "bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,.08)]" : "hover:bg-black/[.04]"}`}>
                  <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] ${review.pages[p.slug] ? "bg-[#34c759] text-white" : "ring-1 ring-black/[.12]"}`}>{review.pages[p.slug] ? "✓" : ""}</span>
                  <span className="min-w-0 flex-1 truncate">{p.label}</span>
                  {count(p.slug) > 0 && <span className="rounded-full bg-[#0071e3]/10 px-1.5 text-[11px] font-semibold text-[#0071e3]">{count(p.slug)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1 rounded-full bg-black/[.05] p-1" role="tablist" aria-label="Hvad vil I gøre">
              {MODES.filter(([m]) => open || m === "se").map(([m, name]) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-full px-3.5 py-1.5 text-[14px] font-medium ${mode === m ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,.1)]" : "text-[#1d1d1f]/75"}`}>
                  {name}
                </button>
              ))}
            </div>
            {!phone && (
              <div className="ml-auto flex gap-1 rounded-full bg-black/[.05] p-1" aria-label="Skærm">
                {(["mobil", "computer"] as const).map((d) => (
                  <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={`rounded-full px-3.5 py-1.5 text-[14px] font-medium ${device === d ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,.1)]" : "text-[#1d1d1f]/75"}`}>
                    {d === "mobil" ? "Mobil" : "Computer"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p className="mt-2 text-[14px] text-[#6e6e73]">{HINT[open ? mode : "se"]}</p>

          <Work key={`${page.slug}`} k={k} version={review.version} page={page} pages={pages} device={shown} phone={phone} mode={open ? mode : "se"} via={via} who={who} onPage={setSlug} feedback={feedback.filter((f) => f.page === page.slug)} approval={review.pages[page.slug] ?? null} canApprove={canApprove && via === "login" && open} siteId={site.id} />

          {open && progress.allPages && <ApproveSite k={k} version={review.version} via={via} canApprove={canApprove} siteId={site.id} />}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ site, children }: { site: Props["site"]; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f]">
      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:py-10">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-[#6e6e73]">Nextview360</p>
        <h1 className="mt-1 text-[28px] font-bold tracking-tight sm:text-[34px]">Gennemsyn af {site.name}</h1>
        {children}
        <p className="mt-10 text-center text-[13px] text-[#86868b]">Siden er kun til jer og os. Den kan ikke findes på Google.</p>
      </div>
    </main>
  );
}

function Progress({ review, progress }: { review: ReviewView; progress: ReturnType<typeof reviewProgress> }) {
  return (
    <div className="mt-5 max-w-xl">
      <div className="h-1.5 overflow-hidden rounded-full bg-black/[.08]">
        <div className={`h-full rounded-full ${progress.done ? "bg-[#34c759]" : "bg-[#0071e3]"} ${["w-0", "w-1/12", "w-2/12", "w-3/12", "w-4/12", "w-5/12", "w-6/12", "w-7/12", "w-8/12", "w-9/12", "w-10/12", "w-11/12", "w-full"][Math.round((progress.approved / Math.max(1, progress.total)) * 12)]}`} />
      </div>
      <p className="mt-2 text-[15px]">
        <b>{progress.done ? "Hele hjemmesiden er godkendt" : `${progress.approved} af ${progress.total} sider godkendt`}</b>
        <span className="text-[#6e6e73]">: version {review.version}, sendt {date(review.at)}</span>
      </p>
    </div>
  );
}

/** One page: the frame, and beside it the work on it. */
function Work({ k, version, page, pages, device, phone, mode, via, who, onPage, feedback, approval, canApprove, siteId }: { k: string; phone: boolean; version: number; page: PageInfo; pages: PageInfo[]; device: ReviewDevice; mode: Mode; via: Props["via"]; who: string | null; onPage: (s: string) => void; feedback: ReviewFeedback[]; approval: { by: string | null; at: string } | null; canApprove: boolean; siteId: string }) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [width, setWidth] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [edits, setEdits] = useState<Edit[]>([]);
  const [listed, setListed] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const base = `/gennemsyn/${k}/v${version}`;
  const src = `${base}${page.slug ? `/${page.slug}` : ""}`;
  const nextId = useRef(1);
  const marked = useRef<HTMLElement[]>([]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const unmark = useCallback(() => {
    for (const el of marked.current) el.style.outline = "";
    marked.current = [];
  }, []);

  // The page in the frame: follow it when a link is used, and catch clicks in the ways that point or write.
  useEffect(() => {
    const win = frame.current?.contentWindow;
    const doc = frame.current?.contentDocument;
    if (!win || !doc || !doc.body) return;
    const at = win.location.pathname;
    if (at.startsWith(base)) {
      const s = at.slice(base.length).replace(/^\//, "");
      if (s !== page.slug && pages.some((p) => p.slug === s)) return onPage(s);
    }
    if (mode !== "peg" && mode !== "ret") return;
    let lit: HTMLElement[] = [];
    const light = (els: HTMLElement[]) => {
      for (const el of lit) if (!marked.current.includes(el)) el.style.outline = "";
      for (const el of els) el.style.outline = "3px solid #0071e3";
      lit = els;
    };
    const over = (e: MouseEvent) => {
      const t = e.target as Element;
      if (mode === "peg") light(boxesOf(t));
      else {
        const el = (t.closest(TEXT_TAGS) ?? t.closest(INLINE_TAGS)) as HTMLElement | null;
        light(el && el.closest("[data-b]") && (el.textContent ?? "").trim() ? [el] : []);
      }
    };
    const click = (e: MouseEvent) => {
      const t = e.target as Element;
      if (mode === "ret" && (t as HTMLElement).isContentEditable) return;
      e.preventDefault();
      e.stopPropagation();
      if (mode === "peg") {
        unmark();
        marked.current = boxesOf(t);
        for (const el of marked.current) el.style.outline = "3px solid #0071e3";
        setSpot({ block: blockOf(t), spot: spotOf(t) });
        return;
      }
      const el = (t.closest(TEXT_TAGS) ?? t.closest(INLINE_TAGS)) as HTMLElement | null;
      if (!el || !el.closest("[data-b]") || !(el.textContent ?? "").trim()) return setMsg({ ok: false, text: "Menuen og bunden af siden rettes med Peg og skriv." });
      const oldText = el.innerText;
      try {
        el.contentEditable = "plaintext-only";
      } catch {
        el.contentEditable = "true";
      }
      if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
      el.style.outline = "3px solid #ff9500";
      el.focus();
      const done = () => {
        el.removeEventListener("blur", done);
        el.contentEditable = "false";
        el.style.outline = "";
        const now = el.innerText;
        if (plain(now) === plain(oldText)) return;
        setEdits((x) => [...x, { id: nextId.current++, block: blockOf(el), field: null, oldText, text: now.trim(), spot: spotOf(el), el }]);
      };
      el.addEventListener("blur", done);
    };
    // A link pressed while pointing or writing must not take the page away.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.target as HTMLElement).isContentEditable && !(e.target as HTMLElement).closest(TEXT_TAGS)) e.preventDefault();
    };
    doc.addEventListener("mouseover", over, true);
    doc.addEventListener("click", click, true);
    doc.addEventListener("keydown", key, true);
    doc.documentElement.style.cursor = mode === "peg" ? "crosshair" : "text";
    return () => {
      doc.removeEventListener("mouseover", over, true);
      doc.removeEventListener("click", click, true);
      doc.removeEventListener("keydown", key, true);
      doc.documentElement.style.cursor = "";
      light([]);
    };
  }, [mode, loaded, base, page.slug, pages, onPage, unmark]);

  const post = async (body: Record<string, unknown>) =>
    fetch("/api/gennemsyn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: k, version, page: page.slug, device, author, ...body }) })
      .then((r) => r.json() as Promise<{ ok?: boolean; error?: string }>)
      .catch(() => ({ error: "Det gik ikke. Prøv igen." }));

  const sendNote = () =>
    start(async () => {
      setMsg(null);
      const res = await post({ kind: "note", text, block: spot?.block ?? null, spot: spot?.spot ?? null });
      if (res.error) return setMsg({ ok: false, text: res.error });
      setText("");
      setSpot(null);
      unmark();
      setMsg({ ok: true, text: "Tak. Vi har fået det." });
      router.refresh();
    });

  const fromList = useMemo(
    () =>
      page.texts
        .filter((t) => listed[`${t.block}:${t.field}`] !== undefined && plain(listed[`${t.block}:${t.field}`]) !== plain(t.value))
        .map((t) => ({ block: t.block, field: t.field, oldText: t.value, text: listed[`${t.block}:${t.field}`].trim(), spot: t.label })),
    [page.texts, listed]
  );
  const all = [...edits.map((e) => ({ block: e.block, field: e.field, oldText: e.oldText, text: e.text, spot: e.spot })), ...fromList];

  const sendEdits = () =>
    start(async () => {
      setMsg(null);
      let sent = 0;
      for (const e of all) {
        const res = await post({ kind: "tekst", ...e });
        if (res.error) {
          setMsg({ ok: false, text: sent ? `${sent} rettelser er sendt. ${res.error}` : res.error });
          return;
        }
        sent++;
      }
      setEdits([]);
      setListed({});
      setMsg({ ok: true, text: sent === 1 ? "Tak. Vi har fået rettelsen." : `Tak. Vi har fået ${sent} rettelser.` });
      router.refresh();
    });

  const undo = (e: Edit) => {
    if (e.el) e.el.innerText = e.oldText;
    setEdits((x) => x.filter((y) => y.id !== e.id));
  };

  // The frame: a phone drawn at 390 px, a computer at 1280 px - scaled to the room there is.
  const W = device === "mobil" ? 390 : 1280;
  const H = device === "mobil" ? 844 : 800;
  const scale = width ? Math.min(1, width / W) : 1;
  const frameW = device === "mobil" ? Math.min(width || 390, 390) : width;

  return (
    <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div ref={box} className="min-w-0">
        <div className={`mx-auto overflow-hidden bg-white ${phone ? "rounded-xl ring-1 ring-black/[.08]" : device === "mobil" ? "rounded-[28px] shadow-[0_0_0_8px_#1d1d1f,0_12px_40px_rgba(0,0,0,.18)]" : "rounded-2xl shadow-[0_0_0_1px_rgba(0,0,0,.08),0_12px_40px_rgba(0,0,0,.12)]"}`} style={{ width: frameW, height: Math.round(H * (device === "mobil" ? Math.min(1, frameW / 390) : scale)) }}>
          <iframe
            ref={frame}
            key={`${src}-${device}`}
            title={page.label}
            src={src}
            onLoad={() => setLoaded((n) => n + 1)}
            className="origin-top-left border-0"
            style={{ width: W, height: H, transform: `scale(${device === "mobil" ? Math.min(1, frameW / 390) : scale})` }}
          />
        </div>
      </div>

      <aside className="min-w-0 space-y-4">
        {mode === "peg" && (
          <section className={card}>
            <h2 className="text-[17px] font-semibold">Peg og skriv</h2>
            {spot ? (
              <p className="mt-2 rounded-full bg-[#0071e3]/10 px-3 py-1.5 text-[13px] text-[#0071e3]">
                Ved: {spot.spot || "stedet"}
                <button type="button" className="ml-1.5" aria-label="Fjern stedet" onClick={() => (setSpot(null), unmark())}>
                  ×
                </button>
              </p>
            ) : (
              <p className="mt-1 text-[14px] text-[#6e6e73]">Klik på stedet i siden. I kan også skrive om siden som helhed.</p>
            )}
            <textarea className={`${field} mt-3`} rows={4} placeholder="Hvad skal ændres?" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
            <Who via={via} who={who} author={author} setAuthor={setAuthor} />
            <button type="button" className={`${btn} mt-3 w-full`} disabled={pending || !text.trim()} onClick={sendNote}>
              {pending ? "Sender…" : "Send"}
            </button>
          </section>
        )}

        {(mode === "ret" || mode === "liste" || all.length > 0) && mode !== "peg" && (
          <section className={card}>
            <h2 className="text-[17px] font-semibold">{all.length ? `Jeres rettelser (${all.length})` : "Jeres rettelser"}</h2>
            {mode === "liste" && (
              <div className="mt-3 max-h-[52vh] space-y-3 overflow-y-auto pr-1">
                {page.texts.map((t) => {
                  const id = `${t.block}:${t.field}`;
                  return (
                    <label key={id} className="block">
                      <span className="text-[12px] font-semibold text-[#6e6e73]">
                        Blok {t.block + 1}: {t.label}
                      </span>
                      <textarea className={`${field} mt-1 text-[14px]`} rows={Math.min(6, Math.max(1, Math.ceil(t.value.length / 38)))} value={listed[id] ?? t.value.replace(/\*/g, "")} onChange={(e) => setListed((x) => ({ ...x, [id]: e.target.value }))} />
                    </label>
                  );
                })}
                {!page.texts.length && <p className="text-[14px] text-[#6e6e73]">Siden har ingen tekster at rette her.</p>}
              </div>
            )}
            {edits.length > 0 && (
              <ul className="mt-3 space-y-2">
                {edits.map((e) => (
                  <li key={e.id} className="rounded-2xl bg-[#f5f5f7] p-3 text-[14px]">
                    <p className="text-[#6e6e73] line-through">{plain(e.oldText).slice(0, 160)}</p>
                    <p className="mt-1">{e.text.slice(0, 300)}</p>
                    <button type="button" className="mt-1 text-[13px] text-[#0071e3]" onClick={() => undo(e)}>
                      Fortryd
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {mode === "ret" && !edits.length && <p className="mt-1 text-[14px] text-[#6e6e73]">Klik på en tekst i siden, ret den, og klik et andet sted. Rettelsen kommer her.</p>}
            {all.length > 0 && (
              <>
                <Who via={via} who={who} author={author} setAuthor={setAuthor} />
                <button type="button" className={`${btn} mt-3 w-full`} disabled={pending} onClick={sendEdits}>
                  {pending ? "Sender…" : all.length === 1 ? "Send rettelsen" : `Send ${all.length} rettelser`}
                </button>
              </>
            )}
          </section>
        )}
        {msg && <p className={`text-[14px] ${msg.ok ? "text-[#1e7a36]" : "text-[#d70015]"}`}>{msg.text}</p>}

        <Approve k={k} version={version} page={page} approval={approval} canApprove={canApprove} via={via} siteId={siteId} />

        <section className={card}>
          <h2 className="text-[17px] font-semibold">{feedback.length ? `Skrevet om siden (${feedback.length})` : "Skrevet om siden"}</h2>
          {!feedback.length && <p className="mt-1 text-[14px] text-[#6e6e73]">Intet endnu.</p>}
          <ul className="mt-3 space-y-2">
            {feedback.map((f) => (
              <li key={f.id} className="rounded-2xl bg-[#f5f5f7] p-3">
                {f.kind === "tekst" ? (
                  <p className="text-[14px]">
                    <span className="text-[#6e6e73] line-through">{plain(f.oldText ?? "").slice(0, 120)}</span>
                    <br />
                    {f.text.slice(0, 300)}
                  </p>
                ) : (
                  <p className="whitespace-pre-line text-[14px]">{f.text}</p>
                )}
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#6e6e73]">
                  <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_COLOR[f.status]}`}>{FEEDBACK_STATUS[f.status]}</span>
                  {[f.author, date(f.at), f.device === "mobil" ? "på mobil" : "på computer", f.spot && f.kind === "note" ? `ved "${f.spot}"` : null, f.version !== version ? `version ${f.version}` : null].filter(Boolean).join(", ")}
                </p>
                {f.answer && <p className="mt-1.5 rounded-xl bg-white p-2.5 text-[14px]">Nextview360: {f.answer}</p>}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

function Who({ via, who, author, setAuthor }: { via: Props["via"]; who: string | null; author: string; setAuthor: (s: string) => void }) {
  return via === "link" ? (
    <input className={`${field} mt-2 rounded-full px-4 py-2.5`} placeholder="Dit navn" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} />
  ) : (
    <p className="mt-2 text-[13px] text-[#6e6e73]">Skrives som {who}</p>
  );
}

function Approve({ k, version, page, approval, canApprove, via, siteId }: { k: string; version: number; page: PageInfo; approval: { by: string | null; at: string } | null; canApprove: boolean; via: Props["via"]; siteId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const set = (on: boolean) =>
    start(async () => {
      setErr(null);
      const res = await approveReviewPage(k, version, page.slug, on).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
      if (!res.ok) return setErr(res.error);
      router.refresh();
    });
  return (
    <section className={card}>
      {approval ? (
        <p className="text-[15px] text-[#1e7a36]">
          ✓ Siden er godkendt{approval.by ? ` af ${approval.by}` : ""} {date(approval.at)}.
          {canApprove && (
            <button type="button" className="ml-2 text-[13px] text-[#0071e3]" disabled={pending} onClick={() => set(false)}>
              Fortryd
            </button>
          )}
        </p>
      ) : canApprove ? (
        <>
          <p className="text-[14px] text-[#6e6e73]">Er siden, som den skal være, når det I har skrevet er rettet?</p>
          <button type="button" className={`${btn} mt-3 w-full`} disabled={pending} onClick={() => set(true)}>
            {pending ? "Godkender…" : "Godkend siden"}
          </button>
        </>
      ) : via === "link" ? (
        <p className="text-[14px] text-[#6e6e73]">
          Den, der godkender hos jer, godkender på jeres egen kundeside.{" "}
          <a className="text-[#0071e3] underline" href={`/gennemsyn/kunde-${siteId}`}>
            Log ind og godkend
          </a>
        </p>
      ) : (
        <p className="text-[14px] text-[#6e6e73]">Den, der godkender hos jer, godkender siderne her.</p>
      )}
      {err && <p className="mt-2 text-[14px] text-[#d70015]">{err}</p>}
    </section>
  );
}

function ApproveSite({ k, version, via, canApprove, siteId }: { k: string; version: number; via: Props["via"]; canApprove: boolean; siteId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <section className="mt-6 rounded-3xl bg-gradient-to-br from-[#0071e3] to-[#0a3d91] p-6 text-white">
      <h2 className="text-[22px] font-bold tracking-tight">Alle sider er godkendt</h2>
      <p className="mt-1 max-w-2xl text-[15px] text-white/85">Godkend hele hjemmesiden, så gør vi klar til lanceringen. Det, I har skrevet, retter vi først.</p>
      {via === "login" && canApprove ? (
        <button
          type="button"
          className="mt-4 rounded-full bg-white px-5 py-2.5 text-[15px] font-semibold text-[#0a3d91] disabled:opacity-60"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (!confirm("Godkend hele hjemmesiden?")) return;
              setErr(null);
              const res = await approveReviewSite(k, version).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
              if (!res.ok) return setErr(res.error);
              router.refresh();
            })
          }
        >
          {pending ? "Godkender…" : "Godkend hele hjemmesiden"}
        </button>
      ) : (
        <p className="mt-3 text-[14px] text-white/85">
          Den, der godkender hos jer, gør det på jeres egen kundeside.{" "}
          {via === "link" && (
            <a className="underline" href={`/gennemsyn/kunde-${siteId}`}>
              Log ind
            </a>
          )}
        </p>
      )}
      {err && <p className="mt-2 text-[14px] text-white">{err}</p>}
    </section>
  );
}
