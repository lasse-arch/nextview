"use client";

import { useEffect, useState } from "react";
import type { SiteBlock, SiteContent } from "@/lib/sites/content";
import { pageLabel } from "@/lib/sites/content";
import type { LeadView } from "@/lib/sites/leads";
import { checkLanding } from "@/lib/sites/landing-check";
import { ResearchBox } from "./research-box";
import { isObj, useWork } from "./ad-work";
import { ClipTool } from "./clip-tool";
import { AD_LIMITS, AD_STAGES, adsForMeta, CHANNELS_AD, EMPTY_META_IDS, type AdItem, type Campaign, type MetaIds, type MetaSchedule, type Strategy } from "@/lib/sites/strategy";
import { buildLanding, fixLanding, planAds, type AdResult, type LandingKind } from "@/lib/actions/site-ads";
import { adTours, type AdTour } from "@/lib/actions/ad-tours";
import { metaCheck, metaCreate, metaSchedule, metaState, metaToggle } from "@/lib/actions/meta-ads";
import { shownAt, uploadFilm, useUpload } from "./media";
import type { AdTourStat } from "@/lib/sites/ad-tours";
import type { Edit, EditStrategy } from "./stages";
import { Intro } from "./stages";
import { blueBtn, Group, IconBtn, ICONS, input, smallBtn } from "./ui";

/*
 * Annoncer: the site's ad campaigns (Strategy.campaigns). Each gets links with
 * its own campaign tag for the ads, so every lead it brings carries the tag
 * (SiteLead.utmCampaign, read by the form without cookies) - and the
 * henvendelser, how many came from an ad click and how many were won are
 * counted here per campaign. nextviewAI (lib/actions/site-ads.ts) makes the
 * plan from the strategy - the red thread, the funnel, retargeting through the
 * consent tags, texts within each channel's limits - and improves it from the
 * numbers; what it gives is shown first and only goes in the strategy when the
 * team says so. Running the ads and sending conversions back to Google, Meta and
 * LinkedIn needs access to the ad accounts (not there yet).
 */

const SOURCE: Record<Campaign["channel"], { source: string; medium: string }> = {
  google: { source: "google", medium: "cpc" },
  meta: { source: "facebook", medium: "paid_social" },
  linkedin: { source: "linkedin", medium: "paid_social" },
  andet: { source: "annonce", medium: "paid" },
};

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/** The ad's link: to the page, or straight into the tour (`tourAt` = the published tour's address) - always with the campaign's tags. */
export function linkOf(domain: string, c: Campaign, tourAt?: string): string {
  const { source, medium } = SOURCE[c.channel];
  const q = new URLSearchParams({ utm_source: source, utm_medium: medium, utm_campaign: c.tag || slug(c.name) || "kampagne" });
  // Google fills in the keyword the ad showed for ({keyword}, written as is): the lead gets the search word, and a page
  // with a headline per search word (hero.matches) shows the one that fits.
  const term = c.channel === "google" ? "&utm_term={keyword}" : "";
  if (tourAt) return `${tourAt}?${q}${term}`;
  return `https://${domain || "domæne.dk"}${c.page === "/" ? "/" : c.page}?${q}${term}${c.helper ? "#hjaelper" : ""}`;
}

const lines = (v: string, max: number) => v.split("\n").slice(0, max).map((x) => x.slice(0, 600));

/** One line per entry, with how many are over the channel's limit. */
export function LinesField({ label, value, onChange, limit, max, hint }: { label: string; value: string[]; onChange: (v: string[]) => void; limit?: number; max: number; hint?: string }) {
  const over = limit ? value.filter((x) => [...x.trim()].length > limit).length : 0;
  return (
    <label className="block">
      <span className="text-[12px] font-medium text-[#6e6e73]">
        {label}
        {limit ? `, højst ${limit} tegn hver` : ""}
      </span>
      <textarea className={`${input} mt-1 min-h-[84px] text-[14px]`} rows={Math.min(8, Math.max(3, value.length + 1))} value={value.join("\n")} onChange={(e) => onChange(lines(e.target.value, max))} placeholder={hint} />
      {over > 0 && <span className="text-[12px] font-medium text-[#d70015]">{over === 1 ? "1 linje er for lang" : `${over} linjer er for lange`}</span>}
    </label>
  );
}

type TeamPerson = { name: string; role?: string; phone?: string; photo?: { src: string; alt?: string } };

/**
 * "Man ringer til": the person "Bliv ringet op" names on landing pages (from the site's team blocks, with a phone),
 * remembered for the site. On a landing page that exists already, the opening is changed at once.
 */
function CallerPick({ c, s, set, editContent, page }: { c: SiteContent; s: Strategy; set: EditStrategy; editContent: Edit; page: string }) {
  const people = new Map<string, TeamPerson>();
  for (const p of c.pages) for (const b of p.blocks as unknown as { type: string; people?: TeamPerson[] }[]) if (b.type === "team" && Array.isArray(b.people)) for (const x of b.people) if (x?.name && x.phone && !people.has(x.name.toLowerCase())) people.set(x.name.toLowerCase(), x);
  if (!people.size) return null;
  const pick = (name: string) => {
    set((d) => void (d.landingCaller = name));
    const who = people.get(name.toLowerCase());
    if (!page || !who) return;
    editContent((d) => {
      const caller = { name: who.name, ...(who.photo?.src ? { photo: { src: who.photo.src, alt: who.photo.alt || who.name } } : {}), phone: who.phone };
      // "Bliv ringet op" in the opening, the tours' top bar and the callback form at the end.
      for (const b of (d.pages.find((p) => p.slug === page)?.blocks ?? []) as unknown as { type: string; variant?: string; caller?: unknown; callback?: { caller?: unknown } }[]) {
        if (b.type === "hero" && b.callback) b.callback.caller = caller;
        if (b.type === "contact" && (b.variant === "callback" || b.caller)) b.caller = caller;
        if (b.type === "tours") b.caller = caller;
      }
    });
  };
  return (
    <label className="flex flex-wrap items-center gap-2 text-[13px] text-[#6e6e73]">
      Man ringer til
      <select className="rounded-[10px] bg-white px-2.5 py-1 text-[13px] text-[#1d1d1f] ring-1 ring-black/[.08]" value={s.landingCaller} onChange={(e) => pick(e.target.value)}>
        <option value="">nextviewAI vælger</option>
        {[...people.values()].map((p) => (
          <option key={p.name} value={p.name}>
            {p.name} ({p.phone})
          </option>
        ))}
      </select>
    </label>
  );
}

/** The campaign's landing page: the playbook's check on it, and "Byg landingssiden" (nextviewAI writes it into the draft). */
export function Landing({ siteId, c, s, set, x, school, editContent, editCampaign, reload = 0, openPage }: { siteId: string; c: SiteContent; s: Strategy; set: EditStrategy; x: Campaign; school: boolean; editContent: Edit; editCampaign: (fn: (y: Campaign) => void) => void; reload?: number; openPage?: (slug: string) => void }) {
  const [typed, setAddr] = useState("");
  const [kind, setKind] = useState<LandingKind>("side");
  const suggested = x.landing || "";
  const addr = typed || suggested;
  const [busy, setBusy] = useState<"byg" | "ret" | null>(null);
  // What nextviewAI said about the page (and what to get from the customer) stays, saved with the strategy.
  const [msg, setMsg] = useWork<{ ok: boolean; text: string; check?: string[] } | null>(s, set, `landing:${x.id}`, null, (v) => isObj(v) && typeof v.ok === "boolean" && typeof v.text === "string" && (v.check === undefined || (Array.isArray(v.check) && v.check.every((k) => typeof k === "string"))));
  const [rename, setRename] = useState<string | null>(null);
  /** "Fjern siden": where the page's old links go instead (a page on the site), while the choice is open. */
  const [removeTo, setRemoveTo] = useState<string | null>(null);
  const [device, setDevice] = useState<"mobil" | "computer">("mobil");
  const page = c.pages.find((p) => (p.slug ? `/${p.slug}` : "/") === x.page);
  const own = Boolean(page && page.slug && page.noindex);
  const [shown, setShown] = useState(own);
  const findings = checkLanding(c, x);
  const bad = findings.filter((f) => !f.ok).length;
  // The preview reads the saved draft: it reloads when the studio has saved, a moment after an edit.
  const src = page ? `/api/sites/${siteId}/kladde${page.slug ? `/${page.slug}` : ""}` : "";
  const build = async () => {
    setBusy("byg");
    setMsg(null);
    try {
      const r = await buildLanding(siteId, { campaign: x, slug: addr, kind });
      if (!r.ok) setMsg({ ok: false, text: r.error });
      else if (c.pages.some((p) => p.slug === r.page.slug)) setMsg({ ok: false, text: `Der findes allerede en side på /${r.page.slug}.` });
      else {
        editContent((d) => void d.pages.push(r.page));
        editCampaign((y) => {
          y.page = `/${r.page.slug}`;
          y.landing = "";
        });
        setAddr("");
        setShown(true);
        setMsg({ ok: true, text: `Landingssiden /${r.page.slug} er lagt i kladden, uden for menuen og lukket for Google. Se den herunder, sæt kundens egne billeder på, og ret det, tjekket finder, før annoncerne starter.${r.dropped.length ? ` ${r.dropped.length} afsnit passede ikke til motoren og er sprunget over.` : ""}`, check: r.check });
      }
    } catch {
      setMsg({ ok: false, text: "Noget gik galt. Prøv igen." });
    }
    setBusy(null);
  };
  const fix = async () => {
    if (!page) return;
    setBusy("ret");
    setMsg(null);
    try {
      const r = await fixLanding(siteId, { campaign: x, page });
      if (!r.ok) setMsg({ ok: false, text: r.error });
      else {
        editContent((d) => {
          const p = d.pages.find((q) => q.slug === page.slug);
          if (p) p.blocks = r.blocks;
        });
        setShown(true);
        setMsg({ ok: true, text: `nextviewAI har rettet siden: ${r.changed.join(" ") || "de punkter, der fejlede."} Se den herunder. Er I ikke enige, kan I rette den selv eller fortryde i Indhold.`, check: r.check });
      }
    } catch {
      setMsg({ ok: false, text: "Noget gik galt. Prøv igen." });
    }
    setBusy(null);
  };
  const quickFix = (what: "form" | "menu") => {
    if (!page) return;
    editContent((d) => {
      const p = d.pages.find((q) => q.slug === page.slug);
      if (!p) return;
      if (what === "menu") delete p.nav;
      else
        for (const b of p.blocks as (SiteBlock & { fields?: string[]; askRole?: boolean; interests?: string[] })[])
          if (b.type === "contact") {
            // Name and phone or e-mail stay; of the rest only the first question.
            b.fields = (b.fields ?? []).slice(0, 1);
            b.askRole = false;
            b.interests = [];
          }
    });
  };
  const moveTo = (to: string) => {
    if (!page) return;
    const next = to.toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    if (next.length < 3) return setMsg({ ok: false, text: "Adressen er for kort." });
    if (c.pages.some((p) => p.slug === next)) return setMsg({ ok: false, text: `Der findes allerede en side på /${next}.` });
    const old = page.slug;
    editContent((d) => {
      const p = d.pages.find((q) => q.slug === old);
      if (p) p.slug = next;
    });
    editCampaign((y) => void (y.page = `/${next}`));
    setRename(null);
    setMsg({ ok: true, text: `Siden ligger nu på /${next}. Kører annoncer allerede med det gamle link, så opret dem igen med det nye.` });
  };
  // The landing page is no longer used: it goes, and its address sends visitors on (301) - old ads and links never hit a missing page.
  const remove = (to: string) => {
    if (!page || !own) return;
    const old = page.slug;
    editContent((d) => {
      d.pages = d.pages.filter((q) => q.slug !== old);
      const list = (Array.isArray(d.redirects) ? d.redirects : []) as { from: string; to: string }[];
      d.redirects = [...list.filter((r) => (r.from.replace(/\/+$/, "") || "/") !== `/${old}`), { from: `/${old}`, to }];
    });
    editCampaign((y) => void (y.page = to));
    setRemoveTo(null);
    setShown(false);
    setMsg({ ok: true, text: `Landingssiden /${old} er fjernet fra kladden. Når I udgiver, sendes links til den videre til ${to === "/" ? "forsiden" : to}, så gamle annoncer og links ikke ender på en tom side. Byg en ny her, hvis kampagnen skal have sin egen side igen.` });
  };
  const targets = c.pages.filter((p) => p.slug !== page?.slug && !p.noindex);
  return (
    <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold">
          Landingssiden {x.page}
          {own && rename === null && (
            <button type="button" className="ml-2 text-[12px] font-medium text-[#0066cc] hover:underline" onClick={() => setRename(page?.slug ?? "")}>
              Skift adressen
            </button>
          )}
        </span>
        <span className={`text-[12px] font-medium ${bad ? "text-[#b25000]" : "text-[#248a3d]"}`}>{bad ? `${bad} ting at rette` : "Klar til annoncer"}</span>
      </div>
      {rename !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-[#6e6e73]">/</span>
          <input autoFocus className={`${input} w-auto flex-1 font-mono text-[13px]`} value={rename} onChange={(e) => setRename(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60))} onKeyDown={(e) => e.key === "Enter" && moveTo(rename)} aria-label="Ny adresse" />
          <button type="button" className={smallBtn} onClick={() => moveTo(rename)}>
            Flyt siden
          </button>
          <button type="button" className="text-[13px] text-[#6e6e73]" onClick={() => setRename(null)}>
            Fortryd
          </button>
          <span className="w-full text-[12px] text-[#8e8e93]">Korte ord, folk genkender fra annoncen, fx rundvisning-til-efterskoler. Aldrig meta, video eller kampagnens interne navn.</span>
        </div>
      )}
      <ul className="space-y-1 text-[13px]">
        {findings.map((f) => (
          <li key={f.text} className="flex flex-wrap items-baseline gap-x-2">
            <span aria-hidden className={f.ok ? "text-[#248a3d]" : "text-[#b25000]"}>
              {f.ok ? "✓" : "!"}
            </span>
            <span className={`min-w-0 flex-1 ${f.ok ? "text-[#3a3a3c]" : ""}`}>{f.text}</span>
            {!f.ok && own && f.text.startsWith("Formularen beder") && (
              <button type="button" className="text-[12px] font-medium text-[#0066cc] hover:underline" onClick={() => quickFix("form")}>
                Gør den kort
              </button>
            )}
            {!f.ok && own && f.text.startsWith("Kampagnesiden står i menuen") && (
              <button type="button" className="text-[12px] font-medium text-[#0066cc] hover:underline" onClick={() => quickFix("menu")}>
                Tag den ud
              </button>
            )}
          </li>
        ))}
      </ul>
      {page && (
        <div className="flex flex-wrap gap-2">
          {bad > 0 && page.slug && (
            <button type="button" className={blueBtn} disabled={busy !== null} onClick={fix}>
              {busy === "ret" ? "nextviewAI retter siden..." : "Lad nextviewAI rette det"}
            </button>
          )}
          {openPage && (
            <button type="button" className={smallBtn} onClick={() => openPage(page.slug)}>
              Ret siden selv
            </button>
          )}
          <button type="button" className={smallBtn} onClick={() => setShown((v) => !v)} aria-expanded={shown}>
            {shown ? "Skjul siden" : "Se siden"}
          </button>
          {own && removeTo === null && (
            <button type="button" className="text-[13px] font-medium text-[#d70015] hover:underline" onClick={() => setRemoveTo("/")}>
              Fjern siden
            </button>
          )}
        </div>
      )}
      {page && own && removeTo !== null && (
        <div className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-black/[.06]">
          <p className="text-[13px]">
            Fjern <span className="font-mono">/{page.slug}</span>? Siden bliver slettet, og dem, der stadig klikker på et gammelt link eller en annonce, sendes videre til:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select className={`${input} w-auto flex-1 text-[13px]`} value={removeTo} onChange={(e) => setRemoveTo(e.target.value)} aria-label="Send gamle links til">
              {targets.map((p) => (
                <option key={p.slug} value={`/${p.slug}`}>
                  {p.slug ? `/${p.slug} (${p.title})` : "Forsiden"}
                </option>
              ))}
            </select>
            <button type="button" className="rounded-full bg-[#d70015] px-3 py-1.5 text-[13px] font-medium text-white" onClick={() => remove(removeTo)}>
              Fjern siden
            </button>
            <button type="button" className={smallBtn} onClick={() => setRemoveTo(null)}>
              Fortryd
            </button>
          </div>
          <p className="text-[12px] text-[#8e8e93]">Kører kampagnen stadig, så ret annoncernes link bagefter. Fjernelsen gælder først, når I udgiver.</p>
        </div>
      )}
      {busy === "ret" && <p className="text-[12px] text-[#8e8e93]">nextviewAI retter kun det, tjekket finder, og lader resten stå. Det tager op til et minut.</p>}
      {page && shown && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            {(["mobil", "computer"] as const).map((d) => (
              <button key={d} type="button" onClick={() => setDevice(d)} aria-pressed={device === d} className={`rounded-full px-3 py-1 text-[12px] font-medium ${device === d ? "bg-[#1d1d1f] text-white" : "bg-white ring-1 ring-black/[.08]"}`}>
                {d === "mobil" ? "Mobil" : "Computer"}
              </button>
            ))}
            <a href={src} target="_blank" rel="noopener" className="ml-auto text-[12px] font-medium text-[#0066cc] hover:underline">
              Åbn i nyt vindue
            </a>
          </div>
          <div className="overflow-hidden rounded-xl bg-[#e9e9ee] ring-1 ring-black/[.06]">
            {device === "mobil" ? (
              <div className="flex justify-center py-2">
                <iframe key={`${src}-${reload}`} src={src} title="Landingssiden på mobil" className="h-[560px] w-[375px] max-w-full rounded-lg bg-white" />
              </div>
            ) : (
              <div className="relative h-[480px] overflow-hidden bg-white">
                <iframe key={`${src}-${reload}`} src={src} title="Landingssiden på computer" className="absolute left-0 top-0 origin-top-left" style={{ width: 1280, height: 960, transform: "scale(0.5)" }} />
              </div>
            )}
          </div>
          <p className="text-[12px] text-[#8e8e93]">Sådan ser siden ud i kladden. Rettelser vises her et øjeblik efter, at de er gemt.</p>
        </div>
      )}
      {x.landing && <p className="text-[13px]">nextviewAI anbefaler en side skrevet til kampagnen.</p>}
      <CallerPick c={c} s={s} set={set} editContent={editContent} page={own ? page?.slug ?? "" : ""} />
      <details className="group" open={!own}>
        <summary className="cursor-pointer text-[13px] font-medium text-[#0066cc]">{own ? "Byg en ny landingsside i stedet" : "Byg en landingsside til kampagnen"}</summary>
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Slags landingsside">
            {(
              [
                ["side", "Almindelig side", "Løftet, beviserne og formularen."],
                ["quiz", "Med quiz", "Finder det, der passer til dem, og sender resultatet med henvendelsen."],
                ...(school ? ([["beregner", "Med prisberegner", "Hvad et år koster med statens elevstøtte."]] as const) : []),
              ] as const
            ).map(([k, n, about]) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} title={about} onClick={() => setKind(k)} className={`rounded-full px-3 py-1 text-[13px] font-medium ${kind === k ? "bg-[#1d1d1f] text-white" : "bg-white text-[#1d1d1f] ring-1 ring-black/[.08]"}`}>
                {n}
              </button>
            ))}
          </div>
          {kind !== "side" && <p className="text-[12px] text-[#6e6e73]">{kind === "quiz" ? "Quizzen hjælper dem med at finde det, der passer til dem. Resultatet står i formularen og sendes med henvendelsen, aldrig svarene." : "Familien ser, hvad et år koster efter statens elevstøtte. Indkomsten bliver i browseren og sendes aldrig."}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-[#6e6e73]">/</span>
            <input className={`${input} w-auto flex-1 font-mono text-[13px]`} value={typed} placeholder={suggested || "nextviewAI finder en kort adresse"} onChange={(e) => setAddr(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60))} aria-label="Landingssidens adresse" />
            <button type="button" className={smallBtn} disabled={busy !== null || (addr.length > 0 && addr.length < 3)} onClick={build}>
              {busy === "byg" ? "Bygger siden..." : "Byg landingssiden"}
            </button>
          </div>
          <p className="text-[12px] text-[#8e8e93]">Lad feltet stå tomt, så vælger nextviewAI en kort adresse, folk genkender fra annoncen.</p>
        </div>
      </details>
      {busy === "byg" && <p className="text-[12px] text-[#8e8e93]">nextviewAI skriver siden ud fra kampagnen og strategien. Det tager op til et par minutter.</p>}
      {msg && (
        <div className={`text-[13px] ${msg.ok ? "text-[#1d1d1f]" : "font-medium text-[#d70015]"}`}>
          <p>{msg.text}</p>
          {msg.check && msg.check.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[#3a3a3c]">
              {msg.check.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

type PlanWork = { budget: string; wish: string; res: AdResult | null; used: string[] };
const EMPTY_PLAN: PlanWork = { budget: "", wish: "", res: null, used: [] };
const isPlanWork = (v: unknown) =>
  isObj(v) &&
  typeof v.budget === "string" &&
  typeof v.wish === "string" &&
  Array.isArray(v.used) &&
  (v.res === null || (isObj(v.res) && (v.res.ok === true ? Array.isArray(v.res.campaigns) && Array.isArray(v.res.advice) && isObj(v.res.plan) : typeof v.res.error === "string")));

const STAGE_NAME = Object.fromEntries(AD_STAGES) as Record<string, string>;
const CHANNEL_NAME = Object.fromEntries(CHANNELS_AD) as Record<string, string>;

export function AdAgent({ siteId, s, set, onTake }: { siteId: string; s: Strategy; set: EditStrategy; onTake?: (id: string) => void }) {
  // Saved with the strategy: the idea, the budget and nextviewAI's plan until every campaign in it is taken or a new one is made.
  const [work, setWork] = useWork<PlanWork>(s, set, "plan", EMPTY_PLAN, isPlanWork);
  const { budget, wish, res } = work;
  const used = new Set(work.used);
  const setBudget = (v: string) => setWork((w) => ({ ...w, budget: v }));
  const setWish = (v: string) => setWork((w) => ({ ...w, wish: v }));
  const [busy, setBusy] = useState<"plan" | "forbedr" | null>(null);
  const run = async (mode: "plan" | "forbedr") => {
    setBusy(mode);
    setWork((w) => ({ ...w, res: null, used: [] }));
    let r: AdResult;
    try {
      r = await planAds(siteId, { mode, wish, budget });
    } catch {
      r = { ok: false, error: "Noget gik galt. Prøv igen." };
    }
    setWork((w) => ({ ...w, res: r, used: [] }));
    setBusy(null);
  };
  const take = (x: Campaign & { replaces: string }) => {
    set((d) => {
      const { replaces, ...rest } = x;
      const c: Campaign = { id: rest.id, name: rest.name, channel: rest.channel, page: rest.page, tag: rest.tag, start: rest.start, budget: rest.budget, note: rest.note, stage: rest.stage, audience: rest.audience, headlines: rest.headlines, texts: rest.texts, visual: rest.visual, keywords: rest.keywords, negatives: rest.negatives, settings: rest.settings, materials: rest.materials, landing: rest.landing, tour: rest.tour, helper: rest.helper, metaDaily: rest.metaDaily, meta: rest.meta, ads: rest.ads };
      const i = replaces ? d.campaigns.findIndex((y) => y.id === replaces) : -1;
      if (i >= 0) d.campaigns[i] = c;
      else d.campaigns.push(c);
    });
    setWork((w) => ({ ...w, used: [...new Set([...w.used, x.id])] }));
    onTake?.(x.replaces || x.id);
  };
  const ok = res?.ok ? res : null;
  return (
    <Group title="nextviewAI" hint="nextviewAI bygger på strategien, siderne, jeres noter om kunden og tallene fra henvendelserne (aldrig navne eller adresser). Intet gemmes, før I trykker på det.">
      <div className="grid gap-2">
        <input className={input} placeholder="Samlet budget, fx 5.000 kr. om måneden" value={budget} onChange={(e) => setBudget(e.target.value.slice(0, 120))} aria-label="Samlet budget" />
        <textarea className={`${input} text-[14px]`} rows={3} placeholder="Jeres idé eller tanker, fx: Efterskoler i januar - vis forstanderne, hvordan touren giver flere besøg og elever. Brug klip fra vores film." value={wish} onChange={(e) => setWish(e.target.value.slice(0, 2000))} aria-label="Idé eller tanker til annoncerne" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={blueBtn} disabled={busy !== null} onClick={() => run("plan")}>
          {busy === "plan" ? "Laver planen..." : s.adPlan.thread ? "Lav planen igen" : "Lav annonceplanen"}
        </button>
        <button type="button" className={smallBtn} disabled={busy !== null || !s.campaigns.length} onClick={() => run("forbedr")}>
          {busy === "forbedr" ? "Ser på tallene..." : "Forbedr ud fra tallene"}
        </button>
        {busy && <span className="text-[12px] text-[#8e8e93]">Det tager op til et par minutter.</span>}
      </div>
      {res && !res.ok && <p className="text-[13px] font-medium text-[#d70015]">{res.error}</p>}
      {ok && (
        <div className="space-y-3 border-t border-black/[.06] pt-3">
          {ok.advice.length > 0 && (
            <div>
              <h4 className="text-[13px] font-semibold">Det bør vi ændre</h4>
              <ul className="mt-1 space-y-1.5 text-[13px]">
                {ok.advice.map((a, i) => (
                  <li key={i}>
                    {a.campaign && <span className="font-medium">{a.campaign}: </span>}
                    {a.what} <span className="text-[#6e6e73]">{a.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-xl bg-[#f9f9fb] p-3 text-[13px]">
            <p>
              <span className="font-semibold">Rød tråd: </span>
              {ok.plan.thread}
            </p>
            <button type="button" className={`${smallBtn} mt-2`} onClick={() => set((d) => void (d.adPlan = ok.plan))}>
              {s.adPlan.at === ok.plan.at ? "Gemt i planen" : "Brug den røde tråd og planen"}
            </button>
          </div>
          {ok.campaigns.map((x) => (
            <div key={x.id} className="rounded-xl p-3 ring-1 ring-black/[.06]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[14px] font-semibold">{x.name}</span>
                <span className="text-[12px] text-[#6e6e73]">
                  {CHANNEL_NAME[x.channel]}, {STAGE_NAME[x.stage]?.toLowerCase()}, {x.tour ? "ind i touren" : `til ${x.page}`}
                  {x.budget ? `, ${x.budget}` : ""}
                </span>
              </div>
              <p className="mt-1 text-[13px] text-[#3a3a3c]">{x.why}</p>
              <p className="mt-1 text-[13px]">
                <span className="text-[#6e6e73]">Målgruppe: </span>
                {x.audience}
              </p>
              <ul className="mt-1 text-[13px]">
                {x.headlines.slice(0, 4).map((h) => (
                  <li key={h} className="font-medium">
                    {h}
                  </li>
                ))}
                {x.headlines.length > 4 && <li className="text-[#6e6e73]">og {x.headlines.length - 4} overskrifter mere</li>}
              </ul>
              {x.ads.length > 0 && <p className="mt-1 text-[13px] text-[#3a3a3c]">{x.ads.length} annoncer til {new Set(x.ads.map((a) => a.group)).size} målgrupper: {[...new Set(x.ads.map((a) => a.group))].join(", ")}</p>}
              {x.landing && <p className="mt-1 text-[13px] text-[#3a3a3c]">Anbefaler sin egen landingsside: /{x.landing}</p>}
              {(x.settings.length > 0 || x.materials.length > 0) && (
                <p className="mt-1 text-[12px] text-[#6e6e73]">
                  {x.settings.length} indstillinger til annoncekontoen og {x.materials.length} materialer at lave følger med.
                </p>
              )}
              <button type="button" className={`${smallBtn} mt-2`} disabled={used.has(x.id)} onClick={() => take(x)}>
                {used.has(x.id) ? "Taget med" : x.replaces ? "Brug den nye version" : "Tag kampagnen med"}
              </button>
            </div>
          ))}
          {ok.dropped > 0 && <p className="text-[12px] text-[#8e8e93]">{ok.dropped} tekster var for lange til kanalen og er sorteret fra.</p>}
        </div>
      )}
    </Group>
  );
}

/** The tour as the campaign's landing page: whether it's ready for ads, and what the campaign brought into it. */
/** Annoncer → Meta: the ad account and Facebook page the site's Meta campaigns are created in, and a check that Arpo can reach them. */
export function MetaSetup({ s, set }: { s: Strategy; set: EditStrategy }) {
  const [res, setRes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const r = await metaCheck(s.metaAccount);
      if (!r.ok) setRes(r.error);
      else if (!r.configured) setRes("Meta er ikke forbundet: META_SYSTEM_USER_TOKEN mangler i Vercel.");
      else if (!r.account) setRes("Forbindelsen virker. Skriv annoncekontoens id for at tjekke kontoen.");
      else setRes(`Forbundet til ${r.account.name || "kontoen"} (${r.account.currency})${r.account.active ? "" : ", men kontoen er ikke aktiv i Meta"}.`);
    } catch {
      setRes("Noget gik galt. Prøv igen.");
    }
    setBusy(false);
  };
  return (
    <Group title="Meta (Facebook og Instagram)" hint="Kampagner med kanalen Meta kan oprettes direkte i annoncekontoen herfra, altid på pause. Uden en Facebook-side oprettes kampagnen og annoncesættet, og annoncen laves i Ads Manager.">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Annoncekontoens id</span>
          <input className={`${input} mt-1 font-mono text-[13px]`} inputMode="numeric" placeholder="Tallene efter act_" value={s.metaAccount} onChange={(e) => set((d) => void (d.metaAccount = e.target.value.replace(/^act_/, "").replace(/\D/g, "").slice(0, 25)))} />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Facebook-sidens id (valgfri)</span>
          <input className={`${input} mt-1 font-mono text-[13px]`} inputMode="numeric" placeholder="Siden annoncerne vises fra" value={s.metaPage} onChange={(e) => set((d) => void (d.metaPage = e.target.value.replace(/\D/g, "").slice(0, 25)))} />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-[12px] font-medium text-[#6e6e73]">Instagram-kontoens id (valgfri)</span>
          <input className={`${input} mt-1 font-mono text-[13px]`} inputMode="numeric" placeholder="Kontoen annoncerne vises fra på Instagram" value={s.metaInstagram} onChange={(e) => set((d) => void (d.metaInstagram = e.target.value.replace(/\D/g, "").slice(0, 25)))} />
          <span className="mt-1 block text-[12px] text-[#8e8e93]">Står i Meta Business Suite under Indstillinger, Instagram-konti. Uden den viser Instagram annoncerne med Facebook-sidens navn og billede.</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={smallBtn} disabled={busy} onClick={check}>
          {busy ? "Tjekker…" : "Tjek forbindelsen"}
        </button>
        {res && <span className="text-[13px] text-[#3a3a3c]">{res}</span>}
      </div>
    </Group>
  );
}

/** One ad's picture or film: uploaded and made fit for phones first (a film in HD, which Meta wants for Reels and Stories). */
export function AdMedia({ siteId, a, set }: { siteId: string; a: AdItem; set: (media: string) => void }) {
  const { upload } = useUpload();
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const pick = async (f: File) => {
    setErr("");
    try {
      if (f.type.startsWith("image/")) {
        setStep("Gemmer billedet");
        const up = await upload(f);
        if (!up) throw new Error("Billedet kunne ikke gemmes.");
        set(up.url);
      } else {
        set(await uploadFilm(siteId, f, "hd", (label, share) => setStep(`${label}… ${share} %`)));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kunne ikke uploades.");
    }
    setStep("");
  };
  const src = a.media ? shownAt(siteId, a.media) : "";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {src && a.kind === "billede" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-12 w-12 rounded-lg object-cover" />
      )}
      {src && a.kind === "film" && <video src={src} muted playsInline preload="metadata" className="h-12 w-12 rounded-lg bg-black object-cover" />}
      <label className={`${smallBtn} cursor-pointer`}>
        {step || (a.media ? "Skift billede eller film" : "Tilføj billede eller film")}
        <input type="file" accept="image/*,video/*,.mov,.mp4" className="hidden" disabled={Boolean(step)} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void pick(f);
        }} />
      </label>
      {a.media && !step && (
        <button type="button" className="text-[12px] text-[#8e8e93] hover:text-[#d70015]" onClick={() => set("")}>
          Fjern
        </button>
      )}
      {err && <span className="text-[12px] text-[#d70015]">{err}</span>}
    </div>
  );
}

/** A Meta campaign's ads: per audience its angles, each with a headline, a text and a picture or film. */
function MetaAds({ siteId, x, edit }: { siteId: string; x: Campaign; edit: (fn: (y: Campaign) => void) => void }) {
  const groups = [...new Set(x.ads.map((a) => a.group))];
  const sent = (a: AdItem) => Boolean(x.meta.ads[a.id]);
  const change = (id: string, fn: (a: AdItem) => void) => edit((y) => { const a = y.ads.find((q) => q.id === id); if (a) fn(a); });
  const add = (group: string) => edit((y) => void y.ads.push({ id: Math.random().toString(36).slice(2, 10), group, headline: "", text: "", visual: "", media: "", kind: "" }));
  return (
    <div className="space-y-3 rounded-xl bg-[#f9f9fb] p-3">
      <div>
        <h4 className="text-[13px] font-semibold">Annoncerne ({x.ads.length})</h4>
        <p className="text-[12px] text-[#6e6e73]">Én gruppe pr. målgruppe, og en annonce pr. vinkel. Meta finder selv folkene (Advantage+) og viser mere af de annoncer, der giver henvendelser. {x.ads.length === 0 ? "Lad nextviewAI lave dem ud fra jeres idé ovenfor, eller tilføj selv." : ""}</p>
      </div>
      {groups.map((g) => (
        <div key={g} className="space-y-2">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#8e8e93]">{g || "Uden målgruppe"}</div>
          {x.ads.filter((a) => a.group === g).map((a) => (
            <div key={a.id} className="space-y-1.5 rounded-xl bg-white p-2.5 ring-1 ring-black/[.06]">
              <div className="flex gap-2">
                <input className={`${input} flex-1 font-medium`} value={a.headline} disabled={sent(a)} placeholder="Overskrift (højst 40 tegn)" onChange={(e) => change(a.id, (q) => void (q.headline = e.target.value.slice(0, 90)))} aria-label="Overskrift" />
                {!sent(a) && <IconBtn d={ICONS.trash} title="Fjern annoncen" danger onClick={() => edit((y) => void (y.ads = y.ads.filter((q) => q.id !== a.id)))} />}
              </div>
              {[...a.headline].length > 40 && <p className="text-[12px] text-[#d70015]">{[...a.headline].length} tegn - Meta skærer over 40.</p>}
              <textarea className={`${input} text-[14px]`} rows={3} value={a.text} disabled={sent(a)} placeholder="Teksten over billedet" onChange={(e) => change(a.id, (q) => void (q.text = e.target.value.slice(0, 600)))} aria-label="Tekst" />
              {a.visual && <p className="text-[12px] text-[#6e6e73]">Billede eller film: {a.visual}</p>}
              {sent(a) ? <p className="text-[12px] text-[#34c759]">Oprettet i Meta{a.media ? ` med ${a.kind === "film" ? "film" : "billede"}` : ""}</p> : <AdMedia siteId={siteId} a={a} set={(m) => change(a.id, (q) => void ((q.media = m), (q.kind = m ? (m.endsWith(".mp4") ? "film" : "billede") : "")))} />}
            </div>
          ))}
          <button type="button" className="text-[12px] font-medium text-[#0071e3]" onClick={() => add(g)}>
            + Vinkel til {g || "gruppen"}
          </button>
        </div>
      ))}
      <button
        type="button"
        className={smallBtn}
        onClick={() => {
          const g = window.prompt("Hvem er målgruppen? (fx Forstanderen)")?.trim().slice(0, 60);
          if (g) add(g);
        }}
      >
        + Ny målgruppe
      </button>
    </div>
  );
}

export const STATUS_NAME: Record<string, string> = { ACTIVE: "Kører", PAUSED: "Slukket", CAMPAIGN_PAUSED: "Slukket", IN_PROCESS: "Meta gennemgår den", PENDING_REVIEW: "Meta gennemgår den", WITH_ISSUES: "Har problemer i Meta", DISAPPROVED: "Afvist af Meta", ARCHIVED: "Arkiveret", DELETED: "Slettet i Meta" };

const dkDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("da-DK", { weekday: "short", day: "numeric", month: "short" });
const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000) + 1;

/** How a planned campaign runs, in one line. */
function ScheduleLine({ schedule, daily }: { schedule: MetaSchedule; daily: number }) {
  const [day, time] = schedule.start.split("T");
  return (
    <p className="text-[13px] text-[#0b57b8]">
      {schedule.start > new Date().toISOString().slice(0, 16) ? "Starter" : "Startede"} {dkDate(day)} kl. {time.replace(":", ".")}
      {schedule.end ? ` og stopper ${dkDate(schedule.end)}` : ""}. {daily} kr. om dagen{schedule.max ? `, højst ${schedule.max.toLocaleString("da-DK")} kr. i alt` : ""}.
    </p>
  );
}

/**
 * Planlæg frem i tiden: start, maybe an end, the daily budget and at most in all - the amount is shown before it is
 * sent and must be agreed with the customer. Meta starts and stops the campaign by itself; it can be paused any time.
 */
function PlanDialog({ siteId, x, onClose, onDone }: { siteId: string; x: Campaign; onClose: () => void; onDone: (meta: MetaIds, daily: number, status: string) => void }) {
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [day, setDay] = useState(() => {
    const planned = x.meta.schedule?.start.slice(0, 10) ?? "";
    return planned > today ? planned : new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  });
  const [time, setTime] = useState(x.meta.schedule?.start.slice(11) || "07:00");
  const [end, setEnd] = useState(x.meta.schedule?.end ?? "");
  const [daily, setDaily] = useState(x.metaDaily || 100);
  const [max, setMax] = useState(x.meta.schedule?.max ?? 0);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const days = end && end >= day ? daysBetween(day, end) : 0;
  const most = days ? Math.min(days * daily, max || Infinity) : max;
  const save = async () => {
    const sum = `Planlæg "${x.name}"? Den starter ${dkDate(day)} kl. ${time.replace(":", ".")}${end ? ` og stopper ${dkDate(end)}` : " og kører, til I sætter den på pause"}. Meta bruger op til ${daily} kr. om dagen${most ? `, i alt højst ${most.toLocaleString("da-DK")} kr.` : "."}`;
    if (!window.confirm(sum)) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await metaSchedule(siteId, x.id, { start: `${day}T${time}`, end, daily, max, agreed });
      if (r.ok) onDone(r.meta, r.metaDaily, r.status);
      else setErr(r.error);
    } catch {
      setErr("Noget gik galt. Prøv igen.");
    }
    setBusy(false);
  };
  return (
    <div className="space-y-3 rounded-xl bg-white p-3 ring-1 ring-black/[.06]">
      <div className="text-[14px] font-semibold">Planlæg &quot;{x.name}&quot;</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Starter</span>
          <input className={`${input} mt-1`} type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Kl.</span>
          <input className={`${input} mt-1`} type="time" step={900} value={time} onChange={(e) => setTime(e.target.value.slice(0, 5))} />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Slutter (valgfri)</span>
          <input className={`${input} mt-1`} type="date" min={day} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Dagsbudget (kr.)</span>
          <input className={`${input} mt-1`} type="number" min={10} max={20000} step={5} value={daily || ""} onChange={(e) => setDaily(Math.min(Math.max(Math.round(Number(e.target.value) || 0), 0), 20000))} />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-[12px] font-medium text-[#6e6e73]">Højst i alt (kr., valgfri)</span>
          <input className={`${input} mt-1`} type="number" min={0} step={50} value={max || ""} placeholder="Intet loft" onChange={(e) => setMax(Math.max(Math.round(Number(e.target.value) || 0), 0))} />
        </label>
      </div>
      <p className="text-[13px]">
        Starter {dkDate(day)} kl. {time.replace(":", ".")}
        {end ? ` og stopper ${dkDate(end)}` : " og kører, til I sætter den på pause"}. Den bruger højst <b>{daily} kr. om dagen</b>
        {most ? (
          <>
            , i alt højst <b>{most.toLocaleString("da-DK")} kr.</b>
          </>
        ) : (
          "."
        )}
      </p>
      <label className="flex items-start gap-2 text-[13px]">
        <input type="checkbox" className="mt-[3px]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        Jeg har aftalt beløbet med kunden.
      </label>
      {err && <p className="text-[13px] font-medium text-[#d70015]">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={smallBtn} onClick={onClose} disabled={busy}>
          Fortryd
        </button>
        <button type="button" className={blueBtn} disabled={busy || !agreed || daily < 10 || !day || !time} onClick={save}>
          {busy ? "Planlægger…" : "Planlæg"}
        </button>
      </div>
      <p className="text-[12px] text-[#8e8e93]">Annoncen ligger klar hos Meta og starter af sig selv. Den kan altid sættes på pause. Kun teamet kan planlægge, og hver planlægning skrives i loggen med navn og beløb.</p>
    </div>
  );
}

/**
 * One Meta campaign: the daily budget, "Opret i Meta" (always paused), and then Tænd / Sluk from here - with the
 * budget in the question, and who did it in the log. The state is read from Meta, as it can be changed there too.
 */
export function MetaCreate({ siteId, s, x, link, edit }: { siteId: string; s: Strategy; x: Campaign; link: string; edit: (fn: (y: Campaign) => void) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState<{ status: string; spend: number; leads: number } | null>(null);
  const [planning, setPlanning] = useState(false);
  const leadsKind = x.ads.length > 0 && x.meta.kind !== "trafik";
  const chosen = adsForMeta(x);
  const done = leadsKind ? Boolean(x.meta.campaign) && chosen.length > 0 && chosen.every((a) => x.meta.ads[a.id]) : x.meta.campaign && x.meta.adset && (x.meta.ad || !s.metaPage);
  useEffect(() => {
    if (!x.meta.campaign) return;
    let gone = false;
    metaState(siteId, x.id).then((r) => !gone && r.ok && setLive(r)).catch(() => {});
    return () => void (gone = true);
  }, [siteId, x.id, x.meta.campaign, x.meta.status]);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await metaCreate(siteId, x.id, link);
      if (r.meta) {
        const m = r.meta;
        edit((y) => void (y.meta = m));
      }
      if (!r.ok) setErr(r.error);
    } catch {
      setErr("Noget gik galt. Prøv igen.");
    }
    setBusy(false);
  };
  const toggle = async (on: boolean) => {
    if (on && !window.confirm(`Tænd for kampagnen "${x.name}"? Meta begynder at bruge op til ${x.metaDaily} kr. om dagen, indtil I slukker den.`)) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await metaToggle(siteId, x.id, on);
      if (!r.ok) setErr(r.error);
      else {
        const m = r.meta;
        edit((y) => void (y.meta = m));
        setLive((l) => (l ? { ...l, status: r.status } : { status: r.status, spend: 0, leads: 0 }));
      }
    } catch {
      setErr("Noget gik galt. Prøv igen.");
    }
    setBusy(false);
  };
  const running = live ? live.status === "ACTIVE" || live.status === "IN_PROCESS" || live.status === "PENDING_REVIEW" : x.meta.status === "ACTIVE";
  const manager = x.meta.campaign ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${s.metaAccount}&selected_campaign_ids=${x.meta.campaign}` : "";
  const last = x.meta.log[x.meta.log.length - 1];
  return (
    <div className="space-y-2 rounded-xl bg-[#f4f6fb] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-[12px] font-medium text-[#6e6e73]">Dagligt budget i Meta (kr.)</span>
          <input className={`${input} mt-1 w-36`} type="number" min={10} max={20000} step={5} value={x.metaDaily || ""} disabled={Boolean(x.meta.campaign)} onChange={(e) => edit((y) => void (y.metaDaily = Math.min(Math.max(Math.round(Number(e.target.value) || 0), 0), 20000)))} />
        </label>
        {!done && (
          <button type="button" className={blueBtn} disabled={busy || !s.metaAccount || x.metaDaily < 10 || (leadsKind && !chosen.length)} onClick={go}>
            {busy ? "Opretter…" : x.meta.campaign ? "Gør færdig i Meta" : "Opret i Meta (på pause)"}
          </button>
        )}
        {done && x.meta.campaign && (running ? (
          <button type="button" className="rounded-full bg-[#1d1d1f] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => toggle(false)}>
            {busy ? "Slukker…" : "Sluk"}
          </button>
        ) : (
          <button type="button" className="rounded-full bg-[#34c759] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => toggle(true)}>
            {busy ? "Tænder…" : `Tænd for ${x.metaDaily} kr. om dagen`}
          </button>
        ))}
        {done && x.meta.campaign && (
          <button type="button" className={smallBtn} disabled={busy} onClick={() => setPlanning((p) => !p)}>
            {x.meta.schedule ? "Planlæg om" : "Planlæg"}
          </button>
        )}
        {manager && (
          <a className={smallBtn} href={manager} target="_blank" rel="noopener noreferrer">
            Åbn i Ads Manager
          </a>
        )}
      </div>
      {x.meta.schedule && <ScheduleLine schedule={x.meta.schedule} daily={x.metaDaily} />}
      {planning && (
        <PlanDialog
          siteId={siteId}
          x={x}
          onClose={() => setPlanning(false)}
          onDone={(meta, daily, status) => {
            edit((y) => {
              y.meta = meta;
              y.metaDaily = daily;
            });
            setLive((l) => (l ? { ...l, status } : { status, spend: 0, leads: 0 }));
            setPlanning(false);
          }}
        />
      )}
      {leadsKind && (
        <fieldset className="rounded-xl bg-white p-2.5 ring-1 ring-black/[.06]">
          <legend className="sr-only">Annoncer der sættes i gang</legend>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-semibold">Annoncer der sættes i gang</span>
            <span className="text-[12px] text-[#6e6e73]">{chosen.length} af {x.ads.length} valgt</span>
          </div>
          <ul className="space-y-1">
            {x.ads.map((a) => {
              const ready = Boolean(a.media && a.group && a.headline.trim() && a.text.trim());
              const sent = Boolean(x.meta.ads[a.id]);
              return (
                <li key={a.id}>
                  <label className={`flex items-start gap-2 rounded-lg px-1.5 py-1 text-[13px] ${ready ? "cursor-pointer hover:bg-black/[.03]" : "opacity-60"}`}>
                    <input type="checkbox" className="mt-[3px]" checked={ready && !a.skip} disabled={!ready || busy} onChange={(e) => edit((y) => {
                      const q = y.ads.find((z) => z.id === a.id);
                      if (!q) return;
                      if (e.target.checked) delete q.skip;
                      else q.skip = true;
                    })} />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{a.headline || "Uden overskrift"}</span>
                      <span className="text-[#6e6e73]"> til {a.group || "ingen målgruppe"}</span>
                      <span className={`block text-[12px] ${ready ? "text-[#8e8e93]" : "text-[#a35a00]"}`}>{!a.media ? "Mangler billede eller film og venter" : !ready ? "Mangler overskrift, tekst eller målgruppe" : sent ? (a.skip ? "Oprettet i Meta, holdes på pause" : "Oprettet i Meta") : a.kind === "film" ? "Film" : "Billede"}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-[12px] text-[#6e6e73]">Kun de valgte kommer med. De andre kan sættes i gang senere, når de har billede eller film: vælg dem, og tryk Gør færdig i Meta.</p>
        </fieldset>
      )}
      {x.meta.campaign && (
        <p className="text-[13px]">
          <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${running ? "bg-[#34c759]" : "bg-[#8e8e93]"}`} />
          <span className="font-medium">{live ? (STATUS_NAME[live.status] ?? live.status) : running ? "Kører" : "Slukket"}</span>
          {live && live.spend > 0 && <span className="text-[#6e6e73]">, brugt {Math.round(live.spend).toLocaleString("da-DK")} kr., {live.leads} henvendelse{live.leads === 1 ? "" : "r"} målt af Meta</span>}
          {last && <span className="block text-[12px] text-[#8e8e93]">{last.what} af {last.who || "ukendt"} {new Date(last.at).toLocaleString("da-DK", { dateStyle: "short", timeStyle: "short" })}</span>}
        </p>
      )}
      <p className="text-[12px] text-[#6e6e73]">
        {!s.metaAccount
          ? "Skriv annoncekontoens id under Meta øverst først."
          : leadsKind
            ? "Leads-kampagne: budgettet ligger på kampagnen, ét annoncesæt pr. målgruppe i Danmark med Advantage+ (Meta finder folkene og vælger Facebook, Instagram, Reels og Stories), og Meta går efter henvendelser og bookede møder på siden, målt med pixlen. Billeder og film uploades til Meta. Alt oprettes slukket, og intet bruger penge, før I tænder."
            : "Trafikkampagne til linket herunder, i Danmark, hvor Meta selv finder målgruppen. Den første overskrift og tekst bruges. Intet bruger penge, før den tændes. Tilføj annoncer ovenfor for en leads-kampagne i stedet."}
      </p>
      {err && <p className="text-[13px] text-[#c62828]">{err}</p>}
    </div>
  );
}

export function TourLanding({ tour, stat }: { tour: AdTour | undefined; stat: AdTourStat | undefined }) {
  const v = stat?.visits ?? 0;
  const checks = [
    tour ? { ok: tour.published, text: tour.published ? `Touren ${tour.name} er udgivet.` : `Touren ${tour.name} er ikke udgivet endnu. Annoncen må først starte, når den er.` } : { ok: false, text: "Touren findes ikke længere. Vælg en anden eller en side." },
    { ok: true, text: "Touren tæller besøgene under kampagnen, og kundens knapper i touren sender kampagnen videre, så henvendelser på siden tæller med herunder." },
    { ok: true, text: "Tjek i touren, at der er en tydelig knap til hovedhandlingen (book, kontakt eller besøg), og at annoncens tekst lover det, touren viser." },
  ];
  return (
    <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold">Sender ind i touren</span>
        {tour && (
          <a href={`/arpo/tour-lab/${tour.slug}/rediger`} className="text-[12px] font-medium text-[#0066cc]">
            Åbn touren
          </a>
        )}
      </div>
      <ul className="space-y-1 text-[13px]">
        {checks.map((f) => (
          <li key={f.text} className="flex gap-2">
            <span aria-hidden className={f.ok ? "text-[#248a3d]" : "text-[#b25000]"}>
              {f.ok ? "✓" : "!"}
            </span>
            <span className={f.ok ? "text-[#3a3a3c]" : ""}>{f.text}</span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2 text-center">
        {[
          [v, "besøg i touren fra annoncen"],
          [stat?.actions ?? 0, "trykkede book eller kontakt"],
        ].map(([n, t]) => (
          <div key={t as string} className="rounded-xl bg-white p-2 ring-1 ring-black/[.06]">
            <div className="text-[20px] font-semibold tabular-nums">{n}</div>
            <div className="text-[12px] text-[#6e6e73]">{t}</div>
          </div>
        ))}
      </div>
      {v > 0 && <p className="text-[12px] text-[#8e8e93]">De sidste 120 dage, {Math.round(((stat?.mobile ?? 0) / v) * 100)} % på mobil.</p>}
    </div>
  );
}

export function AdsPanel({ siteId, helperOn, c, edit: editContent, s, set, leads, reload, openPage }: { siteId: string; helperOn: boolean; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; leads: LeadView[]; reload?: number; openPage?: (slug: string) => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [tourInfo, setTourInfo] = useState<{ tours: AdTour[]; stats: Record<string, AdTourStat> }>({ tours: [], stats: {} });
  useEffect(() => {
    let on = true;
    adTours(siteId)
      .then((r) => on && r && setTourInfo(r))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [siteId]);
  const school = /efterskole/i.test(s.profile) || c.pages.some((p) => p.blocks.some((b) => b.type === "support"));
  const pages = c.pages.map((p) => [p.slug ? `/${p.slug}` : "/", pageLabel(p)] as const);
  const edit = (id: string, fn: (x: Campaign) => void) => set((d) => void d.campaigns.filter((x) => x.id === id).forEach(fn));
  const add = () =>
    set((d) => {
      d.campaigns.push({ id: Math.random().toString(36).slice(2, 10), name: "", channel: "google", page: "/", tag: "", start: new Date().toISOString().slice(0, 10), budget: "", note: "", stage: "", audience: "", headlines: [], texts: [], visual: "", keywords: [], negatives: [], settings: [], materials: [], landing: "", tour: "", helper: false, metaDaily: 0, meta: { ...EMPTY_META_IDS }, ads: [] });
    });
  const tags = new Set(s.campaigns.map((x) => x.tag || slug(x.name)));
  const other = [...new Set(leads.map((l) => l.source?.utmCampaign).filter((t): t is string => Boolean(t) && !tags.has(t!)))];
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* the link can be selected by hand */
    }
  };

  return (
    <>
      <Intro>Annoncer, der giver kunden flere af dem, de lever af: kunder, elever, gæster eller salg. nextviewAI laver planen ud fra strategien og branchen, så annoncerne siger det samme som siden: én rød tråd, kampagner til nye folk, varme folk og dem, der har været på siden, tekster til hver kanal, indstillinger og materialer. Hver kampagne får sit eget link, så vi kan se, hvor mange henvendelser og aftaler den giver, uden cookies. Selve annoncerne køres i Google, Meta og LinkedIn, til Arpo har adgang til kontoerne.</Intro>
      {s.mainAction === "koeb" && <Intro>Siden sælger i en webshop. Købene måles i webshoppen (fx Shopify), så tallene her viser kun henvendelser.</Intro>}

      <AdAgent siteId={siteId} s={s} set={set} />
      <MetaSetup s={s} set={set} />
      <ResearchBox siteId={siteId} topic="annoncer" />

      {s.adPlan.thread && (
        <Group title="Planen" aside={<span className="text-[12px] text-[#8e8e93]">{s.adPlan.at ? new Date(s.adPlan.at).toLocaleDateString("da-DK") : ""}</span>}>
          {(
            [
              ["thread", "Den røde tråd", 3],
              ["funnel", "Sådan spiller kampagnerne sammen", 5],
              ["retarget", "Retargeting", 4],
              ["measure", "Måling", 3],
            ] as const
          ).map(([k, t, rows]) => (
            <label key={k} className="block">
              <span className="text-[12px] font-medium text-[#6e6e73]">{t}</span>
              <textarea className={`${input} mt-1 text-[14px]`} rows={rows} value={s.adPlan[k]} onChange={(e) => set((d) => void (d.adPlan[k] = e.target.value.slice(0, k === "funnel" ? 1500 : 1000)))} />
            </label>
          ))}
          {s.adPlan.asks.length > 0 && (
            <div>
              <span className="text-[12px] font-medium text-[#6e6e73]">Spørg kunden om</span>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px]">
                {s.adPlan.asks.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </Group>
      )}

      {s.campaigns.map((x) => {
        const tag = x.tag || slug(x.name);
        const mine = leads.filter((l) => l.source?.utmCampaign === tag);
        const won = mine.filter((l) => l.status === "WON").length;
        const clicks = mine.filter((l) => l.source?.adClick).length;
        const tour = x.tour ? tourInfo.tours.find((t) => t.slug === x.tour) : undefined;
        const link = linkOf(c.domain, { ...x, tag }, tour?.url);
        const page = c.pages.find((p) => (p.slug ? `/${p.slug}` : "/") === x.page);
        return (
          <Group key={x.id} title={x.name || "Ny kampagne"} aside={<IconBtn d={ICONS.trash} title="Fjern kampagnen" danger onClick={() => window.confirm("Fjern kampagnen? Henvendelserne bliver, hvor de er.") && set((d) => void (d.campaigns = d.campaigns.filter((y) => y.id !== x.id)))} />}>
            <div className="grid gap-2 sm:grid-cols-2">
              <input className={input} placeholder="Navn, fx Åbent hus januar" value={x.name} onChange={(e) => edit(x.id, (y) => void (y.name = e.target.value.slice(0, 80)))} aria-label="Kampagnens navn" />
              <select className={input} value={x.channel} onChange={(e) => edit(x.id, (y) => void (y.channel = e.target.value as Campaign["channel"]))} aria-label="Hvor annoncerne kører">
                {CHANNELS_AD.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                className={input}
                value={x.tour ? `tour:${x.tour}` : x.page}
                onChange={(e) =>
                  edit(x.id, (y) => {
                    const v = e.target.value;
                    if (v.startsWith("tour:")) y.tour = v.slice(5);
                    else {
                      y.tour = "";
                      y.page = v;
                    }
                  })
                }
                aria-label="Hvor annoncen sender hen"
              >
                <optgroup label="Sider">
                  {pages.map(([p, n]) => (
                    <option key={p} value={p}>
                      {n} ({p})
                    </option>
                  ))}
                </optgroup>
                {(tourInfo.tours.length > 0 || x.tour) && (
                  <optgroup label="Direkte ind i touren">
                    {tourInfo.tours.map((t) => (
                      <option key={t.slug} value={`tour:${t.slug}`}>
                        {t.name}
                        {t.published ? "" : " (ikke udgivet)"}
                      </option>
                    ))}
                    {x.tour && !tourInfo.tours.some((t) => t.slug === x.tour) && <option value={`tour:${x.tour}`}>{x.tour}</option>}
                  </optgroup>
                )}
              </select>
              <input className={`${input} font-mono text-[13px]`} placeholder={slug(x.name) || "kampagnens-maerke"} value={x.tag} onChange={(e) => edit(x.id, (y) => void (y.tag = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60)))} aria-label="Kampagnens mærke i linket" />
              <input className={input} type="date" value={x.start} onChange={(e) => edit(x.id, (y) => void (y.start = e.target.value))} aria-label="Start" />
              <input className={input} placeholder="Budget, fx 3.000 kr. om måneden" value={x.budget} onChange={(e) => edit(x.id, (y) => void (y.budget = e.target.value.slice(0, 80)))} aria-label="Budget" />
              <select className={input} value={x.stage} onChange={(e) => edit(x.id, (y) => void (y.stage = e.target.value as Campaign["stage"]))} aria-label="Hvem kampagnen er til">
                <option value="">Hvem er den til?</option>
                {AD_STAGES.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <label className="block">
              <span className="text-[12px] font-medium text-[#6e6e73]">Målgruppe</span>
              <textarea className={`${input} mt-1 text-[14px]`} rows={2} value={x.audience} onChange={(e) => edit(x.id, (y) => void (y.audience = e.target.value.slice(0, 600)))} placeholder="Sted, alder, interesser, eller hvem der har været på siden" />
            </label>
            <LinesField label="Overskrifter" value={x.headlines} limit={AD_LIMITS[x.channel][0]} max={15} onChange={(v) => edit(x.id, (y) => void (y.headlines = v))} hint="Én pr. linje" />
            <LinesField label={x.channel === "google" ? "Beskrivelser" : "Tekster"} value={x.texts} limit={AD_LIMITS[x.channel][1]} max={5} onChange={(v) => edit(x.id, (y) => void (y.texts = v))} hint="Én pr. linje" />
            {x.channel === "google" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <LinesField label="Søgeord" value={x.keywords} max={40} onChange={(v) => edit(x.id, (y) => void (y.keywords = v.map((k) => k.slice(0, 80))))} hint="Ét pr. linje" />
                <LinesField label="Aldrig vis for" value={x.negatives} max={40} onChange={(v) => edit(x.id, (y) => void (y.negatives = v.map((k) => k.slice(0, 80))))} hint="Ét pr. linje, fx gratis" />
              </div>
            )}
            <label className="block">
              <span className="text-[12px] font-medium text-[#6e6e73]">Billede eller film</span>
              <textarea className={`${input} mt-1 text-[14px]`} rows={2} value={x.visual} onChange={(e) => edit(x.id, (y) => void (y.visual = e.target.value.slice(0, 600)))} placeholder="Hvad det viser" />
            </label>
            <LinesField label="Materialer at lave" value={x.materials} max={10} onChange={(v) => edit(x.id, (y) => void (y.materials = v.map((k) => k.slice(0, 400))))} hint="Format og idé, én pr. linje, fx Reel 9:16, 8 sek: ..." />
            <LinesField label="Indstillinger i annoncekontoen" value={x.settings} max={15} onChange={(v) => edit(x.id, (y) => void (y.settings = v.map((k) => k.slice(0, 300))))} hint="Én pr. linje, fx Budstrategi: Maksimér konverteringer" />
            {!x.tour && (helperOn || x.helper) && (
              <label className="flex items-start gap-2 text-[13px]">
                <input type="checkbox" className="mt-0.5" checked={x.helper} onChange={(e) => edit(x.id, (y) => void (y.helper = e.target.checked))} />
                <span>
                  Åbn hjælperen, når de kommer
                  <span className="block text-[12px] text-[#6e6e73]">Til dem, der hellere vil spørge end udfylde en formular. Den besøgende skriver selv det første spørgsmål.{helperOn ? "" : " Hjælperen er ikke slået til under Tilvalg."}</span>
                </span>
              </label>
            )}
            {x.tour ? <TourLanding tour={tour} stat={tourInfo.stats[tag]} /> : <Landing siteId={siteId} c={c} s={s} set={set} x={x} school={school} editContent={editContent} editCampaign={(fn) => edit(x.id, fn)} reload={reload} openPage={openPage} />}
            {(x.headlines.some(Boolean) || x.texts.some(Boolean)) && (
              <button
                type="button"
                className={smallBtn}
                onClick={() => {
                  const all = [x.headlines.filter(Boolean).join("\n"), x.texts.filter(Boolean).join("\n\n"), x.keywords.length ? `Søgeord:\n${x.keywords.filter(Boolean).join("\n")}` : "", x.negatives.length ? `Aldrig vis for:\n${x.negatives.filter(Boolean).join("\n")}` : "", link].filter(Boolean).join("\n\n");
                  void copy(all);
                }}
              >
                {copied?.endsWith(link) && copied !== link ? "Kopieret" : "Kopiér teksterne til annoncekontoen"}
              </button>
            )}
            {!x.tour && page && !page.noindex && page.nav && <p className="text-[12px] text-[#8e8e93]">Tip: en kampagneside uden for menuen og lukket for Google (under Struktur) kan skrives præcist til annoncen.</p>}
            {x.channel === "meta" && x.ads.length > 0 && <ClipTool siteId={siteId} c={c} s={s} set={set} x={x} edit={(fn) => edit(x.id, fn)} />}
            {x.channel === "meta" && <MetaAds siteId={siteId} x={x} edit={(fn) => edit(x.id, fn)} />}
            {x.channel === "meta" && <MetaCreate siteId={siteId} s={s} x={x} link={link} edit={(fn) => edit(x.id, fn)} />}
            <div className="flex items-center gap-2 rounded-xl bg-[#f9f9fb] p-2">
              <code className="min-w-0 flex-1 truncate text-[12px]">{link}</code>
              <button type="button" className={smallBtn} onClick={() => copy(link)}>
                {copied === link ? "Kopieret" : "Kopiér link"}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                [mine.length, "henvendelser"],
                [clicks, "fra annonceklik"],
                [won, "blev til en aftale"],
              ].map(([n, t]) => (
                <div key={t as string} className="rounded-xl bg-white p-2 ring-1 ring-black/[.06]">
                  <div className="text-[20px] font-semibold tabular-nums">{n}</div>
                  <div className="text-[12px] text-[#6e6e73]">{t}</div>
                </div>
              ))}
            </div>
            {x.budget && won > 0 && <p className="text-[12px] text-[#6e6e73]">Budget {x.budget}, {won} aftale{won === 1 ? "" : "r"} indtil videre.</p>}
          </Group>
        );
      })}

      <button type="button" className={smallBtn} onClick={add}>
        + Kampagne
      </button>

      {other.length > 0 && (
        <Group title="Andre kampagner i henvendelserne" hint="Henvendelser med et kampagnemærke, der ikke står herover, fx fra links lavet uden for Arpo.">
          <ul className="text-[13px]">
            {other.map((t) => (
              <li key={t} className="flex justify-between py-1">
                <span className="font-mono">{t}</span>
                <span className="tabular-nums">{leads.filter((l) => l.source?.utmCampaign === t).length}</span>
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group title="Kommer, når Arpo har adgang til annoncekontiene">
        <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#3a3a3c]">
          <li>Annoncernes tal (visninger, klik, pris) ved siden af henvendelserne her.</li>
          <li>Henvendelser sendt tilbage som konverteringer fra serveren, så annoncerne lærer, hvem der bliver kunder, uden cookies på siden.</li>
          <li>Google-kampagnerne oprettet direkte i kontoen, som Meta-kampagnerne allerede kan.</li>
        </ul>
        <p className="text-[12px] text-[#8e8e93]">Det kræver en Google Ads-managerkonto med udvikleradgang og LinkedIn Marketing-adgang under Nextview360. Meta er forbundet.</p>
      </Group>
    </>
  );
}
