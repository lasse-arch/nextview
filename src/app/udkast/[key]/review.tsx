"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { answerDesignRound } from "@/lib/actions/site-design-answer";
import { DESIGN_STEPS, roundName, type DesignNote, type DesignRound } from "@/lib/sites/design";

/*
 * The customer's page for a website's design (page.tsx): the newest round on
 * top - the brief to approve, the directions side by side on phones to choose
 * from, or the udkast to approve - with notes written on the spot ("Peg på
 * stedet" picks the section in the page itself), what others have written,
 * and the earlier rounds below. Answering is only for the one who may
 * approve, logged in; everyone with the link may write notes.
 */

type Props = {
  k: string;
  site: { id: string; name: string };
  via: "link" | "login";
  canApprove: boolean;
  who: string | null;
  rounds: DesignRound[];
  notes: DesignNote[];
  status: { label: string; step: number; waiting: boolean };
};

const date = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "long" });
const btn = "rounded-full bg-[#0071e3] px-5 py-2.5 text-[15px] font-semibold text-white hover:bg-[#0077ed] disabled:opacity-50";
const ghost = "rounded-full bg-black/[.05] px-4 py-2 text-[14px] font-medium hover:bg-black/[.08] disabled:opacity-50";
const card = "rounded-3xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,.06)] sm:p-7";

/** Phone frames: a real phone sees the page full width; a computer sees phones side by side, drawn at 390 px and scaled. */
const FRAME_CSS = `
.dz-phone{position:relative;width:100%;height:72vh;border-radius:28px;overflow:hidden;background:#fff;box-shadow:0 0 0 8px #1d1d1f,0 12px 40px rgba(0,0,0,.18)}
.dz-phone iframe{border:0;width:100%;height:100%}
.dz-wide{position:relative;width:100%;height:72vh;border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.08),0 12px 40px rgba(0,0,0,.12)}
.dz-wide iframe{border:0;width:100%;height:100%}
@media (min-width:640px){
  .dz-phone{width:300px;height:649px}
  .dz-phone iframe{width:390px;height:844px;transform:scale(.7692);transform-origin:0 0}
  .dz-wide{height:620px}
  .dz-wide iframe{width:1280px;height:${Math.round(620 / 0.75)}px;transform:scale(.75);transform-origin:0 0}
}`;

export function DesignReview({ k, site, via, canApprove, who, rounds, notes, status }: Props) {
  const last = rounds[rounds.length - 1];
  const earlier = rounds.slice(0, -1).reverse();
  return (
    <main className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f]">
      <style>{FRAME_CSS}</style>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-[#6e6e73]">Nextview360</p>
        <h1 className="mt-1 text-[28px] font-bold tracking-tight sm:text-[34px]">Design til {site.name}</h1>
        <Steps status={status} />
        {!last ? (
          <section className={`${card} mt-6`}>
            <p className="text-[16px]">Vi har ikke sendt noget endnu. Når det første udkast er klar, kommer det her.</p>
          </section>
        ) : (
          <Round key={last.id} k={k} all={rounds} round={last} prev={rounds.filter((r) => r.number < last.number && r.kind !== "brief").pop() ?? null} notes={notes.filter((n) => n.round === last.number)} via={via} canApprove={canApprove} who={who} siteId={site.id} newest />
        )}
        {earlier.length > 0 && (
          <section className="mt-10">
            <h2 className="text-[20px] font-bold tracking-tight">Tidligere runder</h2>
            <div className="mt-3 space-y-3">
              {earlier.map((r) => (
                <details key={r.id} className={card}>
                  <summary className="cursor-pointer text-[16px] font-semibold">
                    {roundName(r, rounds)} <span className="font-normal text-[#6e6e73]">({answerText(r)})</span>
                  </summary>
                  <div className="mt-4">
                    <Round k={k} all={rounds} round={r} prev={null} notes={notes.filter((n) => n.round === r.number)} via={via} canApprove={false} who={who} siteId={site.id} />
                  </div>
                </details>
              ))}
            </div>
          </section>
        )}
        <p className="mt-10 text-center text-[13px] text-[#86868b]">Siden er kun til jer og os. Den kan ikke findes på Google.</p>
      </div>
    </main>
  );
}

function answerText(r: DesignRound) {
  if (!r.answer) return `sendt ${date(r.sentAt)}`;
  const chosen = r.directions.find((d) => d.key === r.chosen)?.name;
  return `${r.answer === "valgt" ? `valgt: ${chosen ?? r.chosen}` : "godkendt"} af ${r.answeredByName ?? "jer"} ${r.answeredAt ? date(r.answeredAt) : ""}`.trim();
}

function thanks(r: DesignRound) {
  const by = r.answeredByName ?? "I";
  if (r.answer === "valgt") return `Tak. ${by} valgte ${r.directions.find((d) => d.key === r.chosen)?.name ?? "en retning"}. Nu laver vi det første udkast i den retning.`;
  return r.kind === "brief" ? `Tak. ${by} godkendte briefen. Nu tegner vi retningerne.` : `Tak. ${by} godkendte designet. Nu fylder vi siderne og gør dem klar.`;
}

function Steps({ status }: { status: Props["status"] }) {
  return (
    <div className="mt-5">
      <ol className="flex gap-1">
        {DESIGN_STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <div className={`h-1.5 rounded-full ${i < status.step ? "bg-[#34c759]" : i === status.step ? "bg-[#0071e3]" : "bg-black/[.08]"}`} />
            <span className={`mt-1.5 hidden text-[12px] sm:block ${i === status.step ? "font-semibold" : "text-[#6e6e73]"}`}>{s}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[15px]">
        <b>{status.label}</b>
        {status.waiting && <span className="text-[#6e6e73]">: venter på jeres svar</span>}
      </p>
    </div>
  );
}

function Round({ k, all, round, prev, notes, via, canApprove, who, siteId, newest }: { k: string; all: DesignRound[]; round: DesignRound; prev: DesignRound | null; notes: DesignNote[]; via: Props["via"]; canApprove: boolean; who: string | null; siteId: string; newest?: boolean }) {
  const [active, setActive] = useState(round.chosen ?? round.directions[0]?.key ?? "");
  const [wide, setWide] = useState(false);
  const [compare, setCompare] = useState(false);
  const frames = useRef<Record<string, HTMLIFrameElement | null>>({});
  const src = (r: DesignRound, dir: string) => `/udkast/${k}/r${r.number}/${dir}`;
  const open = newest && !round.answer;

  return (
    <section className={newest ? `${card} mt-6` : ""}>
      {newest && (
        <>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-[#0071e3]">
            {roundName(round, all)}
          </p>
          <h2 className="mt-1 text-[24px] font-bold tracking-tight">{round.kind === "brief" ? "Har vi forstået jer rigtigt?" : round.kind === "retninger" ? "Vælg den retning, I bedst kan lide" : prev?.kind === "udkast" ? "Det nye udkast" : "Udkastet til jeres hjemmeside"}</h2>
        </>
      )}
      {round.message && <p className="mt-3 max-w-3xl whitespace-pre-line text-[16px] leading-relaxed">{round.message}</p>}
      {open && round.deadline && <p className="mt-2 text-[14px] text-[#6e6e73]">Svar gerne senest {date(round.deadline)}, så holder vi tidsplanen.</p>}

      {round.kind === "brief" && round.brief && (
        <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {round.brief.map((r) => (
            <div key={r.label}>
              <dt className="text-[13px] font-semibold text-[#6e6e73]">{r.label}</dt>
              <dd className="mt-0.5 whitespace-pre-line text-[16px] leading-relaxed">{r.text}</dd>
            </div>
          ))}
        </dl>
      )}

      {round.kind !== "brief" && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {round.directions.length > 1 && (
              <div className="flex gap-1 sm:hidden">
                {round.directions.map((d) => (
                  <button key={d.key} type="button" onClick={() => setActive(d.key)} className={`rounded-full px-3.5 py-1.5 text-[14px] font-medium ${active === d.key ? "bg-[#1d1d1f] text-white" : "bg-black/[.05]"}`}>
                    {d.name}
                  </button>
                ))}
              </div>
            )}
            {round.kind === "udkast" && (
              <button type="button" className={`${ghost} hidden sm:inline-block`} onClick={() => setWide((w) => !w)}>
                {wide ? "Se på mobil" : "Se på computer"}
              </button>
            )}
            {round.kind === "udkast" && prev && (
              <button type="button" className={ghost} onClick={() => setCompare((c) => !c)}>
                {compare ? "Skjul den forrige" : `Sammenlign med ${roundName(prev, all).replace(/^R/, "r").replace(/^U/, "u")}`}
              </button>
            )}
          </div>
          <div className={`mt-4 flex flex-wrap justify-center gap-8 ${wide ? "" : "sm:items-end sm:justify-start"}`}>
            {compare && prev && (
              <figure className="min-w-0 max-w-full flex-1 sm:flex-none">
                <figcaption className="mb-3 text-[14px] font-semibold text-[#6e6e73]">Før: {roundName(prev, all)}</figcaption>
                <div className={wide ? "dz-wide" : "dz-phone"}>
                  <iframe title={roundName(prev, all)} src={src(prev, prev.chosen && prev.directions.some((d) => d.key === prev.chosen) ? prev.chosen : prev.directions[0].key)} loading="lazy" />
                </div>
              </figure>
            )}
            {round.directions.map((d) => (
              <figure key={d.key} className={`min-w-0 max-w-full ${wide ? "w-full" : "flex-1 sm:flex-none"} ${round.directions.length > 1 && active !== d.key ? "hidden sm:block" : ""}`}>
                <figcaption className={`mb-3 sm:max-w-[300px]`}>
                  {compare && <span className="block text-[14px] font-semibold text-[#6e6e73]">Nu: {roundName(round, all)}</span>}
                  <span className="block text-[17px] font-semibold">
                    {d.name}
                    {round.chosen === d.key && <span className="ml-2 rounded-full bg-[#34c759]/15 px-2 py-0.5 text-[12px] font-semibold text-[#1e7a36]">Valgt</span>}
                  </span>
                  {d.note && round.kind === "retninger" && <span className="mt-0.5 block text-[14px] text-[#6e6e73]">{d.note}</span>}
                </figcaption>
                <div className={wide ? "dz-wide" : "dz-phone"}>
                  <iframe ref={(el) => void (frames.current[d.key] = el)} title={d.name} src={src(round, d.key)} loading="lazy" />
                </div>
                {open && round.kind === "retninger" && via === "login" && canApprove && <Answer k={k} round={round} chosen={d.key} label={`Vælg ${d.name}`} via={via} canApprove={canApprove} siteId={siteId} />}
              </figure>
            ))}
          </div>
        </>
      )}

      {open && round.kind === "retninger" && !(via === "login" && canApprove) && <Answer k={k} round={round} label="" via={via} canApprove={canApprove} siteId={siteId} />}
      {open && round.kind !== "retninger" && (
        <div className="mt-6">
          <Answer k={k} round={round} label={round.kind === "brief" ? "Godkend briefen" : "Godkend designet"} via={via} canApprove={canApprove} siteId={siteId} />
        </div>
      )}
      {round.answer && newest && <p className="mt-6 rounded-2xl bg-[#34c759]/10 p-4 text-[15px] text-[#1e7a36]">{thanks(round)}</p>}

      <Notes k={k} round={round} notes={notes} frames={frames} active={round.kind === "brief" ? null : active} via={via} who={who} open={Boolean(newest)} />
    </section>
  );
}

function Answer({ k, round, chosen, label, via, canApprove, siteId }: { k: string; round: DesignRound; chosen?: string; label: string; via: Props["via"]; canApprove: boolean; siteId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  if (via === "link")
    return (
      <p className="mt-4 text-[14px] text-[#6e6e73]">
        Den, der godkender hos jer, svarer på jeres egen kundeside. <a className="text-[#0071e3] underline" href={`/udkast/kunde-${siteId}`}>Log ind og svar</a>
      </p>
    );
  if (!canApprove) return <p className="mt-4 text-[14px] text-[#6e6e73]">Den, der godkender hos jer, svarer her. I kan skrive noter nedenfor.</p>;
  return (
    <div className="mt-3">
      <button
        type="button"
        className={btn}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setErr(null);
            const res = await answerDesignRound(k, round.number, chosen).catch(() => ({ ok: false as const, error: "Det gik ikke. Prøv igen." }));
            if (!res.ok) return setErr(res.error);
            router.refresh();
          })
        }
      >
        {pending ? "Sender…" : label}
      </button>
      {err && <p className="mt-2 text-[14px] text-[#d70015]">{err}</p>}
    </div>
  );
}

/** The part of the page that was clicked: its section's heading, or a bit of its text. */
function spotOf(target: Element): string {
  const sec = target.closest("section,header,footer,nav");
  const head = sec?.querySelector("h1,h2,h3")?.textContent?.trim();
  if (sec?.tagName === "HEADER" || sec?.tagName === "NAV") return "Toppen og menuen";
  if (sec?.tagName === "FOOTER") return "Bunden af siden";
  return (head || target.textContent || "").replace(/\s+/g, " ").trim().slice(0, 140);
}

function Notes({ k, round, notes, frames, active, via, who, open }: { k: string; round: DesignRound; notes: DesignNote[]; frames: React.RefObject<Record<string, HTMLIFrameElement | null>>; active: string | null; via: Props["via"]; who: string | null; open: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [spot, setSpot] = useState<{ spot: string; page: string; direction: string } | null>(null);
  const [pointing, setPointing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dirName = (key: string | null) => round.directions.find((d) => d.key === key)?.name ?? key;

  // "Peg på stedet": the next click in a page being shown (any of the directions) picks its section instead of following a link.
  useEffect(() => {
    if (!pointing) return;
    const offs: (() => void)[] = [];
    for (const [dir, frame] of Object.entries(frames.current)) {
      const doc = frame?.contentDocument;
      if (!frame || !doc) continue;
      let lit: HTMLElement | null = null;
      const over = (e: MouseEvent) => {
        const sec = (e.target as Element).closest("section,header,footer") as HTMLElement | null;
        if (lit && lit !== sec) lit.style.outline = "";
        if (sec) sec.style.outline = "3px solid #0071e3";
        lit = sec;
      };
      const click = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const base = `/udkast/${k}/r${round.number}/${dir}`;
        const path = frame.contentWindow?.location.pathname ?? base;
        setSpot({ spot: spotOf(e.target as Element), page: path.startsWith(base) ? path.slice(base.length) || "/" : "/", direction: dir });
        setPointing(false);
      };
      doc.addEventListener("mouseover", over, true);
      doc.addEventListener("click", click, true);
      doc.documentElement.style.cursor = "crosshair";
      offs.push(() => {
        doc.removeEventListener("mouseover", over, true);
        doc.removeEventListener("click", click, true);
        doc.documentElement.style.cursor = "";
        if (lit) lit.style.outline = "";
      });
    }
    return () => offs.forEach((off) => off());
  }, [pointing, frames, k, round.number]);

  const send = () =>
    start(async () => {
      setMsg(null);
      const res = await fetch("/api/udkast", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: k, round: round.number, text, author, direction: spot?.direction ?? active, page: spot?.page, spot: spot?.spot }),
      })
        .then((r) => r.json())
        .catch(() => ({ error: "Det gik ikke. Prøv igen." }));
      if (res.error) return setMsg({ ok: false, text: res.error });
      setText("");
      setSpot(null);
      setMsg({ ok: true, text: "Tak. Vi har fået din note." });
      router.refresh();
    });

  return (
    <div className="mt-8 border-t border-black/[.06] pt-6">
      <h3 className="text-[17px] font-semibold">{notes.length ? `Noter (${notes.length})` : "Noter"}</h3>
      {open && (
        <div className="mt-3 max-w-2xl space-y-2">
          <textarea className="w-full rounded-2xl bg-[#f5f5f7] p-3.5 text-[16px] outline-none focus:ring-2 focus:ring-[#0071e3]" rows={3} placeholder={round.kind === "brief" ? "Er der noget, vi har misforstået eller glemt?" : "Hvad skal ændres? Peg gerne på stedet først."} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
          <div className="flex flex-wrap items-center gap-2">
            {active && (
              <button type="button" className={ghost} onClick={() => setPointing((p) => !p)}>
                {pointing ? "Klik på stedet i siden …" : "Peg på stedet"}
              </button>
            )}
            {spot && (
              <span className="rounded-full bg-[#0071e3]/10 px-3 py-1.5 text-[13px] text-[#0071e3]">
                Ved: {spot.spot || "stedet"}
                {spot.page !== "/" ? ` (${spot.page})` : ""}
                <button type="button" className="ml-1.5" aria-label="Fjern stedet" onClick={() => setSpot(null)}>
                  ×
                </button>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {via === "link" ? (
              <input className="min-w-0 flex-1 rounded-full bg-[#f5f5f7] px-4 py-2.5 text-[15px] outline-none focus:ring-2 focus:ring-[#0071e3]" placeholder="Dit navn" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} />
            ) : (
              <span className="flex-1 text-[14px] text-[#6e6e73]">Skrives som {who}</span>
            )}
            <button type="button" className={btn} disabled={pending || !text.trim()} onClick={send}>
              {pending ? "Sender…" : "Send noten"}
            </button>
          </div>
          {msg && <p className={`text-[14px] ${msg.ok ? "text-[#1e7a36]" : "text-[#d70015]"}`}>{msg.text}</p>}
        </div>
      )}
      {notes.length > 0 && (
        <ul className="mt-4 max-w-2xl space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-2xl bg-[#f5f5f7] p-3.5">
              <p className="whitespace-pre-line text-[15px]">{n.text}</p>
              <p className="mt-1 text-[12px] text-[#6e6e73]">
                {[n.author, date(n.at), n.direction && round.directions.length > 1 ? dirName(n.direction) : null, n.spot ? `ved "${n.spot}"` : null].filter(Boolean).join(", ")}
                {n.status === "rettet" && <span className="ml-2 font-semibold text-[#1e7a36]">Rettet</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
