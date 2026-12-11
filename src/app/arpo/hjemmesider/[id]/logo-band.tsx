"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { logoBandOptions, type LogoCandidate } from "@/lib/actions/site-logos";
import type { SiteBlock } from "@/lib/sites/content";
import { MediaContext, shownAt, useUpload } from "./media";
import { input, label, smallBtn } from "./ui";

/*
 * The logo band block (nextview360.dk's front page, section "customers" variant "logos"): which logos run, in which
 * order, and where each leads. Customers who may be shown as a reference are listed by themselves - a new one waits
 * under "Ikke vist" until it is switched on. Own logos (PNG or SVG) can be added. The block keeps the choice as items:
 * tags = the customer (deal:<id>), or title + image for an own logo; href; label "Case" when it leads to a case page.
 */

type Item = { tags?: string; title?: string; image?: { src: string; alt: string }; href?: string; label?: string };
type LinkKind = "none" | "case" | "url";

const kindOf = (i: Item, cases: { href: string }[]): LinkKind => (!i.href ? "none" : cases.some((c) => c.href === i.href) || i.label === "Case" ? "case" : "url");

export function LogoBandEditor({ block, onChange }: { block: SiteBlock; onChange: (b: SiteBlock) => void }) {
  const { siteId } = useContext(MediaContext);
  const [opts, setOpts] = useState<{ customers: LogoCandidate[]; cases: { href: string; title: string }[] } | null>(null);
  const [error, setError] = useState("");
  const items = (Array.isArray(block.items) ? block.items : []) as Item[];
  const setItems = (next: Item[]) => onChange({ ...block, items: next });

  useEffect(() => {
    let live = true;
    logoBandOptions(siteId)
      .then((r) => live && (r.ok ? setOpts({ customers: r.customers, cases: r.cases }) : setError(r.error)))
      .catch(() => live && setError("Kunne ikke hente kunderne."));
    return () => {
      live = false;
    };
  }, [siteId]);

  if (error) return <p className="text-[13px] text-[#ff3b30]">{error}</p>;
  if (!opts) return <p className="text-[13px] text-[#8e8e93]">Henter kunderne…</p>;

  const byRef = new Map(opts.customers.map((c) => [c.ref, c]));
  const chosen = new Set(items.map((i) => i.tags).filter(Boolean));
  const waiting = opts.customers.filter((c) => !chosen.has(c.ref));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setItems(next);
  };
  const update = (n: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === n ? Object.fromEntries(Object.entries({ ...it, ...patch }).filter(([, v]) => v !== undefined)) : it)));

  const words = (typeof block.variant === "string" ? block.variant : "logos").split(/\s+/).filter(Boolean);
  const colors = words.includes("farver");
  const setColors = (on: boolean) => onChange({ ...block, variant: [...words.filter((w) => w !== "farver"), ...(on ? ["farver"] : [])].join(" ") });

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <span className={label}>Logoerne</span>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Logoerne">
          {([[true, "Med farver"], [false, "Uden farver (grå)"]] as const).map(([on, text]) => (
            <button key={text} type="button" role="radio" aria-checked={colors === on} onClick={() => setColors(on)} className={`rounded-lg border px-3 py-1.5 text-[13px] ${colors === on ? "border-[#0071e3] bg-[#e8f1fd] font-semibold text-[#0071e3]" : "border-[#d2d2d7] bg-white text-[#1d1d1f]"}`}>
              {text}
            </button>
          ))}
        </div>
      </div>
      {items.length === 0 && (
        <div className="space-y-2 rounded-xl bg-[#fff8e6] p-3 text-[13px] text-[#6b5200]">
          <p>Båndet viser lige nu alle kunder, der er online med et logo. Vælg selv, hvilke logoer der kører, og i hvilken rækkefølge.</p>
          <button
            type="button"
            className={smallBtn}
            onClick={() => setItems(opts.customers.filter((c) => c.logo && !c.soon).map((c) => ({ tags: c.ref, title: c.name })))}
          >
            Vælg selv logoerne
          </button>
        </div>
      )}

      {items.length > 0 && (
        <div className="space-y-1.5">
          <span className={label}>Vises i båndet ({items.length})</span>
          {items.map((it, n) => (
            <Row
              key={`${it.tags ?? it.title}-${n}`}
              item={it}
              customer={it.tags ? byRef.get(it.tags) : undefined}
              cases={opts.cases}
              siteId={siteId}
              first={n === 0}
              last={n === items.length - 1}
              onUp={() => move(n, n - 1)}
              onDown={() => move(n, n + 1)}
              onDrop={(from) => move(from, n)}
              index={n}
              onChange={(p) => update(n, p)}
              onOff={() => setItems(items.filter((_, j) => j !== n))}
            />
          ))}
        </div>
      )}

      {waiting.length > 0 && (
        <div className="space-y-1.5">
          <span className={label}>Ikke vist ({waiting.length})</span>
          <p className="text-[12px] text-[#8e8e93]">Kunder, der må vises som reference. Nye kunder kommer her og vises først, når I slår dem til.</p>
          <div className="flex flex-wrap gap-1.5">
            {waiting.map((c) => (
              <button key={c.ref} type="button" className={`${smallBtn} inline-flex items-center gap-2`} onClick={() => setItems([...items, { tags: c.ref, title: c.name }])}>
                {c.logo && (
                  // eslint-disable-next-line @next/next/no-img-element -- the customer's logo as it is shown on the band
                  <img src={c.logo} alt="" className={`h-4 max-w-[48px] object-contain ${c.light ? "rounded-sm bg-[#1d1d1f]" : ""}`} />
                )}
                {c.name}
                {c.soon && <span className="text-[11px] text-[#8e8e93]">kommer snart</span>}
                <span className="text-[#0071e3]">Slå til</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <OwnLogo onAdd={(it) => setItems([...items, it])} />
    </div>
  );
}

function Row(props: {
  item: Item;
  customer?: LogoCandidate;
  cases: { href: string; title: string }[];
  siteId: string;
  first: boolean;
  last: boolean;
  index: number;
  onUp: () => void;
  onDown: () => void;
  onDrop: (from: number) => void;
  onChange: (p: Partial<Item>) => void;
  onOff: () => void;
}) {
  const { item, customer, cases, siteId } = props;
  const [over, setOver] = useState(false);
  const kind = kindOf(item, cases);
  const logo = customer ? customer.logo : item.image?.src ? shownAt(siteId, item.image.src) : null;
  const gone = item.tags && !customer;
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/x-logo", String(props.index))}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("text/x-logo")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const from = Number(e.dataTransfer.getData("text/x-logo"));
        if (Number.isInteger(from) && from !== props.index) props.onDrop(from);
      }}
      className={`flex flex-wrap items-center gap-2 rounded-xl bg-[#f9f9fb] p-2 ring-1 ${over ? "ring-[#0071e3]" : "ring-black/[.04]"}`}
    >
      <span className="cursor-grab select-none px-1 text-[#aeaeb2]" title="Træk for at flytte" aria-hidden="true">
        ⠿
      </span>
      <div className={`flex h-9 w-16 flex-none items-center justify-center overflow-hidden rounded-md ring-1 ring-black/[.06] ${customer?.light ? "bg-[#1d1d1f]" : "bg-white"}`}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the logo as it is
          <img src={logo} alt="" className="max-h-7 max-w-[56px] object-contain" />
        ) : (
          <span className="text-[10px] text-[#aeaeb2]">Navn</span>
        )}
      </div>
      <div className="min-w-[110px] flex-1">
        <p className="text-[14px] font-medium text-[#1d1d1f]">{customer?.name ?? item.title ?? "Eget logo"}</p>
        {gone && <p className="text-[12px] text-[#ff3b30]">Må ikke længere vises - kommer ikke med på siden</p>}
        {!item.tags && <p className="text-[12px] text-[#8e8e93]">Eget logo</p>}
      </div>
      <select
        className={`${input} w-auto py-1.5 text-[13px]`}
        aria-label="Link"
        value={kind}
        onChange={(e) => {
          const k = e.target.value as LinkKind;
          if (k === "none") props.onChange({ href: undefined, label: undefined });
          if (k === "case") props.onChange({ href: cases[0]?.href, label: "Case" });
          if (k === "url") props.onChange({ href: "https://", label: undefined });
        }}
      >
        <option value="none">Intet link</option>
        <option value="case" disabled={!cases.length}>
          Case-side
        </option>
        <option value="url">Eget link</option>
      </select>
      {kind === "case" && (
        <select className={`${input} w-auto py-1.5 text-[13px]`} aria-label="Case" value={item.href} onChange={(e) => props.onChange({ href: e.target.value, label: "Case" })}>
          {cases.map((c) => (
            <option key={c.href} value={c.href}>
              {c.title}
            </option>
          ))}
        </select>
      )}
      {kind === "url" && (
        <input
          className={`${input} w-[200px] py-1.5 text-[13px]`}
          aria-label="Link (https)"
          value={item.href ?? ""}
          onChange={(e) => props.onChange({ href: e.target.value.trim() || undefined })}
          placeholder="https://"
        />
      )}
      {kind === "url" && item.href && !/^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(item.href) && <span className="text-[12px] text-[#ff3b30]">Skal starte med https://</span>}
      <div className="ml-auto flex items-center gap-1">
        <button type="button" className={smallBtn} onClick={props.onUp} disabled={props.first} aria-label="Flyt op">
          ↑
        </button>
        <button type="button" className={smallBtn} onClick={props.onDown} disabled={props.last} aria-label="Flyt ned">
          ↓
        </button>
        <button type="button" className={smallBtn} onClick={props.onOff}>
          Slå fra
        </button>
      </div>
    </div>
  );
}

function OwnLogo({ onAdd }: { onAdd: (it: Item) => void }) {
  const { upload, busy, error } = useUpload("logo");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [href, setHref] = useState("");
  const [src, setSrc] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const hrefOk = !href || /^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(href);
  if (!open)
    return (
      <button type="button" className={smallBtn} onClick={() => setOpen(true)}>
        + Tilføj eget logo
      </button>
    );
  return (
    <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3 ring-1 ring-black/[.04]">
      <span className={label}>Eget logo</span>
      <input className={input} placeholder="Navn (vises for skærmlæsere)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Navn" />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={pick}
          type="file"
          accept="image/png,image/svg+xml,.svg,.png"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const done = await upload(f);
            if (done) setSrc(done.url);
          }}
        />
        <button type="button" className={smallBtn} disabled={busy} onClick={() => pick.current?.click()}>
          {busy ? "Gemmer…" : src ? "Skift fil" : "Vælg PNG eller SVG"}
        </button>
        {src && <span className="text-[12px] text-[#34c759]">Logoet er gemt</span>}
        {error && <span className="text-[12px] text-[#ff3b30]">{error}</span>}
      </div>
      <input className={input} placeholder="Link, fx https://kunde.dk (valgfrit)" value={href} onChange={(e) => setHref(e.target.value.trim())} aria-label="Link" />
      {!hrefOk && <p className="text-[12px] text-[#ff3b30]">Linket skal starte med https://</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className={smallBtn}
          disabled={!name.trim() || !src || !hrefOk}
          onClick={() => {
            onAdd({ title: name.trim().slice(0, 80), image: { src, alt: name.trim().slice(0, 80) }, ...(href ? { href } : {}) });
            setOpen(false);
            setName("");
            setHref("");
            setSrc("");
          }}
        >
          Tilføj til båndet
        </button>
        <button type="button" className={smallBtn} onClick={() => setOpen(false)}>
          Annuller
        </button>
      </div>
    </div>
  );
}
