"use client";

import { useEffect, useRef, useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { pageLabel } from "@/lib/sites/content";
import type { LeadView } from "@/lib/sites/leads";
import { checkLanding } from "@/lib/sites/landing-check";
import { AD_LIMITS, AD_STAGES, adsForMeta, CHANNELS_AD, EMPTY_META_IDS, type AdItem, type Campaign, type Strategy } from "@/lib/sites/strategy";
import { adTours, type AdTour } from "@/lib/actions/ad-tours";
import { writeAdFromMedia, type MediaAd } from "@/lib/actions/ad-media-ai";
import type { AdTourStat } from "@/lib/sites/ad-tours";
import { AdAgent, AdMedia, Landing, LinesField, linkOf, MetaCreate, MetaSetup, slug, TourLanding } from "./ads-panel";
import { ClipTool } from "./clip-tool";
import { shownAt } from "./media";
import { isObj, useWork } from "./ad-work";
import { ResearchBox } from "./research-box";
import type { Edit, EditStrategy } from "./stages";
import { blueBtn, input, smallBtn } from "./ui";

/*
 * Annoncer in full screen: the same campaigns and the same tools as the panel (ads-panel.tsx), but as a guide in six
 * steps that takes the team by the hand - idea, plan, the ads (shown as they look on a phone), landing page, check,
 * and create and turn on. On the right it always says what to do next. Everything is saved as the rest of the editor
 * (the strategy's autosave); nothing goes to Meta before "Opret i Meta", and that is always paused.
 */

const STEPS = [
  [1, "Mål og idé"],
  [2, "Planen"],
  [3, "Annoncerne"],
  [4, "Landingsside"],
  [5, "Tjek"],
  [6, "Opret og tænd"],
] as const;
type Pos = { sel: string; step: number };
type Step = (typeof STEPS)[number][0];

const CHANNEL_SHORT: Record<Campaign["channel"], string> = { google: "Google", meta: "Meta", linkedin: "LinkedIn", andet: "Andet" };
const STAGE_NAME = Object.fromEntries(AD_STAGES) as Record<string, string>;
const kr = (n: number) => n.toLocaleString("da-DK");
const newId = () => Math.random().toString(36).slice(2, 10);

type Check = { ok: boolean; label: string; sub: string; step: Step };

/** What a campaign still needs before it can run, in the order the steps take it. */
function checksOf(c: SiteContent, s: Strategy, x: Campaign, tour: AdTour | undefined): Check[] {
  const out: Check[] = [];
  if (x.channel === "meta") {
    const pixel = typeof (c as { tags?: { metaPixel?: unknown } }).tags?.metaPixel === "string" && Boolean(((c as { tags?: { metaPixel?: string } }).tags?.metaPixel ?? "").trim());
    const ads = x.ads.filter((a) => a.headline.trim());
    const chosen = adsForMeta(x).length;
    const waiting = ads.filter((a) => !a.media).length;
    out.push({ ok: Boolean(s.metaAccount && s.metaPage), label: "Annoncekonto og Facebook-side", sub: s.metaAccount && s.metaPage ? "Skrevet ind" : !s.metaAccount ? "Annoncekontoens id mangler" : "Facebook-sidens id mangler", step: 5 });
    out.push({ ok: pixel, label: "Pixel på siden", sub: pixel ? "Henvendelser tælles som Lead" : "Sæt Meta-pixlen under Google og måling", step: 5 });
    out.push({ ok: true, label: "Instagram-konto", sub: s.metaInstagram ? "Skrevet ind" : "Valgfri. Uden den vises annoncerne på Instagram med Facebook-sidens navn og billede", step: 5 });
    out.push({ ok: chosen > 0, label: "Annoncer der sættes i gang", sub: !ads.length ? "Ingen annoncer endnu" : chosen ? `${chosen} valgt${waiting ? `, ${waiting} uden billede eller film venter` : ""}` : "Vælg mindst én annonce med billede eller film", step: 3 });
  } else if (x.channel === "google") {
    out.push({ ok: x.headlines.filter(Boolean).length >= 3 && x.texts.filter(Boolean).length >= 2, label: "Overskrifter og beskrivelser", sub: `${x.headlines.filter(Boolean).length} overskrifter, ${x.texts.filter(Boolean).length} beskrivelser (mindst 3 og 2)`, step: 3 });
    out.push({ ok: x.keywords.filter(Boolean).length > 0, label: "Søgeord", sub: x.keywords.length ? `${x.keywords.length} søgeord` : "Ingen søgeord endnu", step: 3 });
  } else {
    out.push({ ok: x.headlines.some(Boolean) && x.texts.some(Boolean), label: "Overskrift og tekst", sub: x.headlines.some(Boolean) ? "Skrevet" : "Mangler", step: 3 });
  }
  if (x.tour) out.push({ ok: Boolean(tour?.published), label: "Touren som landingsside", sub: tour ? (tour.published ? `${tour.name} er udgivet` : `${tour.name} er ikke udgivet`) : "Touren findes ikke længere", step: 4 });
  else {
    const bad = checkLanding(c, x).filter((f) => !f.ok);
    out.push({ ok: bad.length === 0, label: "Landingsside", sub: bad.length ? `${x.page}: ${bad.length} ting at rette` : `${x.page} er klar`, step: 4 });
  }
  if (x.channel === "meta") out.push({ ok: x.metaDaily >= 10, label: "Budget", sub: x.metaDaily >= 10 ? `${kr(x.metaDaily)} kr. om dagen, cirka ${kr(x.metaDaily * 30)} kr. om måneden` : "Dagligt budget mangler", step: 6 });
  else out.push({ ok: Boolean(x.budget.trim()), label: "Budget", sub: x.budget || "Mangler", step: 2 });
  return out;
}

/** One Meta ad as it looks in the feed on a phone. */
function AdPhone({ siteId, a, brand, logo, domain, sent, onEdit, editing, onMedia, onClip }: { siteId: string; a: AdItem; brand: string; logo: string; domain: string; sent: boolean; onEdit: () => void; editing: boolean; onMedia: (m: string) => void; onClip: (() => void) | null }) {
  const src = a.media ? shownAt(siteId, a.media) : "";
  const ready = Boolean(a.headline.trim() && a.media);
  return (
    <div className={`relative flex w-[188px] flex-none flex-col overflow-hidden rounded-[22px] border bg-white ${editing ? "border-[#0071e3] ring-2 ring-[#0071e3]/30" : "border-[#e5e5ea]"}`}>
      <span className={`px-2.5 py-1 text-[10.5px] font-bold ${sent ? "bg-[#e7f1fb] text-[#0a5aa8]" : ready ? "bg-[#e5f4e4] text-[#1e7b34]" : "bg-[#fff4e5] text-[#a35a00]"}`}>{sent ? "Oprettet i Meta" : ready ? "Klar" : !a.media ? "Mangler billede eller film" : "Mangler overskrift"}</span>
      <div className="flex items-center gap-1.5 px-2.5 py-2">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the customer's own logo, as it is
          <img src={logo} alt="" className="h-6 w-6 flex-none rounded-full bg-[#f2f2f7] object-contain p-0.5" />
        ) : (
          <span className="h-6 w-6 flex-none rounded-full bg-[#f2f2f7]" />
        )}
        <span className="min-w-0 leading-tight">
          <b className="block truncate text-[11px]">{brand}</b>
          <span className="text-[10px] text-[#8e8e93]">Sponsoreret</span>
        </span>
      </div>
      <button type="button" onClick={onEdit} className="px-2.5 pb-2 text-left text-[11.5px] leading-snug text-[#1d1d1f] hover:bg-[#f9f9fb]" title="Ret teksten">
        {a.text.trim() ? (a.text.length > 150 ? `${a.text.slice(0, 150)}…` : a.text) : <span className="text-[#8e8e93]">Teksten over billedet</span>}
      </button>
      <div className="relative aspect-[4/5] bg-black">
        {src && a.kind === "film" && <video src={src} muted loop playsInline autoPlay preload="metadata" className="h-full w-full object-cover" />}
        {src && a.kind !== "film" && (
          // eslint-disable-next-line @next/next/no-img-element -- the ad's own picture
          <img src={src} alt="" className="h-full w-full object-cover" />
        )}
        {src && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">{a.kind === "film" ? "Film" : "Billede"}</span>}
        {!src && (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-[repeating-linear-gradient(45deg,#f7f7f9,#f7f7f9_8px,#f0f0f3_8px,#f0f0f3_16px)] p-3 text-center">
            <span className="text-[11.5px] text-[#6e6e73]">{a.visual ? a.visual.slice(0, 110) : "Billede eller film"}</span>
            {!sent && onClip && (
              <button type="button" className="text-[12px] font-semibold text-[#0071e3]" onClick={onClip}>
                Klip fra jeres film
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 bg-[#f7f7f9] px-2.5 py-2">
        <button type="button" onClick={onEdit} className="min-w-0 text-left" title="Ret overskriften">
          <b className="block text-[11.5px] leading-tight">{a.headline || <span className="text-[#8e8e93]">Overskrift</span>}</b>
          <span className="text-[10px] text-[#8e8e93]">{domain}</span>
        </button>
        <span className="flex-none rounded-md bg-[#e4e6eb] px-2 py-1 text-[10.5px] font-semibold">Læs mere</span>
      </div>
      {!sent && (
        <div className="border-t border-[#f2f2f7] p-2">
          <AdMedia siteId={siteId} a={a} set={onMedia} />
        </div>
      )}
    </div>
  );
}

/** A Google search ad as it looks in the results: the first three headlines and the first description. */
function SearchAd({ x, domain }: { x: Campaign; domain: string }) {
  const h = x.headlines.filter(Boolean);
  return (
    <div className="max-w-[560px] rounded-2xl bg-white p-4 ring-1 ring-black/[.06]">
      <div className="text-[12px]">
        <b>Sponsoreret</b>
        <span className="block text-[#4d5156]">{domain}</span>
      </div>
      <div className="mt-1 text-[18px] leading-snug text-[#1a0dab]">{h.length ? h.slice(0, 3).join(" | ") : "Overskrifterne kommer her"}</div>
      <p className="mt-1 text-[13px] text-[#4d5156]">{x.texts.find(Boolean) || "Beskrivelsen kommer her"}</p>
    </div>
  );
}

/** A LinkedIn (or other) post: intro text, picture and headline. */
function PostAd({ x, brand, logo }: { x: Campaign; brand: string; logo: string }) {
  return (
    <div className="w-[340px] overflow-hidden rounded-2xl bg-white ring-1 ring-black/[.06]">
      <div className="flex items-center gap-2 p-3">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the customer's own logo
          <img src={logo} alt="" className="h-8 w-8 rounded bg-[#f2f2f7] object-contain p-0.5" />
        ) : (
          <span className="h-8 w-8 rounded bg-[#f2f2f7]" />
        )}
        <span className="leading-tight">
          <b className="block text-[13px]">{brand}</b>
          <span className="text-[11px] text-[#8e8e93]">Promoveret</span>
        </span>
      </div>
      <p className="px-3 pb-2 text-[13px]">{x.texts.find(Boolean) || <span className="text-[#8e8e93]">Introteksten kommer her</span>}</p>
      <div className="flex aspect-[1.91/1] items-center justify-center bg-[#f2f2f7] p-4 text-center text-[12px] text-[#6e6e73]">{x.visual || "Billedet"}</div>
      <div className="bg-[#f7f7f9] p-3 text-[13px] font-semibold">{x.headlines.find(Boolean) || <span className="font-normal text-[#8e8e93]">Overskriften</span>}</div>
    </div>
  );
}

/**
 * nextviewAI writes the ad from the ad's own picture or film: it looks at it (and hears a film), and suggests the
 * headline, the text and the audience, with what Meta needs checked. The team takes the suggestion or not.
 */
function MediaWriter({ siteId, s, set, x, a, take }: { siteId: string; s: Strategy; set: EditStrategy; x: Campaign; a: AdItem; take: (m: MediaAd) => void }) {
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  // The suggestion waits, saved with the strategy, until the team takes it or throws it away.
  const [out, setOut] = useWork<MediaAd | null>(s, set, `writer:${a.id}`, null, (v) => isObj(v) && typeof v.headline === "string" && typeof v.text === "string" && typeof v.group === "string" && Array.isArray(v.checks));
  const kind = a.kind === "film" || a.media.endsWith(".mp4") ? "film" : "billede";
  const run = async () => {
    setErr("");
    setOut(null);
    try {
      const { lookAt } = await import("./media-look");
      const look = await lookAt(shownAt(siteId, a.media), kind, setStep);
      setStep(kind === "film" ? "nextviewAI ser og hører filmen" : "nextviewAI ser på billedet");
      const form = new FormData();
      form.set("campaign", x.id);
      form.set("ad", a.id);
      form.set("kind", kind);
      form.set("duration", String(look.duration));
      form.set("width", String(look.width));
      form.set("height", String(look.height));
      look.frames.forEach((f, i) => form.append("frames", f, `billede-${i}.jpg`));
      if (look.audio) form.set("audio", look.audio, "lyd.m4a");
      const r = await writeAdFromMedia(siteId, form);
      if (!r.ok) throw new Error(r.error);
      setOut(r.ad);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Det gik galt. Prøv igen.");
    }
    setStep("");
  };
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-black/[.06]">
      {!out && (
        <button type="button" className={blueBtn} disabled={Boolean(step)} onClick={run}>
          {step ? `${step}…` : kind === "film" ? "Lad nextviewAI skrive annoncen ud fra filmen" : "Lad nextviewAI skrive annoncen ud fra billedet"}
        </button>
      )}
      {!out && !step && <p className="mt-1.5 text-[12px] text-[#6e6e73]">nextviewAI {kind === "film" ? "ser filmen og hører, hvad der bliver sagt" : "ser på billedet"}, og skriver overskrift og tekst i kampagnens røde tråd. Den tjekker også, om {kind === "film" ? "filmen" : "billedet"} passer til Meta.</p>}
      {err && <p className="mt-1.5 text-[13px] text-[#d70015]">{err}</p>}
      {out && (
        <div className="space-y-2">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#8e8e93]">Forslag fra nextviewAI, til {out.group}</div>
          <b className="block text-[15px]">{out.headline}</b>
          <p className="whitespace-pre-line text-[13.5px]">{out.text}</p>
          {out.note && <p className="text-[12px] text-[#6e6e73]">{out.note}</p>}
          {out.checks.length > 0 && (
            <ul className="space-y-1 border-t border-[#f2f2f7] pt-2">
              {out.checks.map((k) => (
                <li key={k.text} className="flex items-start gap-2 text-[12.5px]">
                  <span className={`mt-0.5 grid h-4 w-4 flex-none place-items-center rounded-full text-[9px] font-bold ${k.ok ? "bg-[#34c759] text-white" : "bg-[#ff9f0a] text-white"}`}>{k.ok ? "✓" : "!"}</span>
                  <span>
                    {k.text}
                    {!k.ok && k.fix && <span className="block text-[#6e6e73]">{k.fix}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={blueBtn} onClick={() => (take(out), setOut(null))}>
              Brug forslaget
            </button>
            <button type="button" className={smallBtn} onClick={run}>
              Prøv igen
            </button>
            <button type="button" className="text-[12px] text-[#8e8e93]" onClick={() => setOut(null)}>
              Kassér
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[18px] bg-white p-4 shadow-[0_1px_0_rgba(0,0,0,.04)] ${className}`}>
      {title && <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[.06em] text-[#8e8e93]">{title}</h3>}
      {children}
    </section>
  );
}

export function AdsStudio({ siteId, helperOn, c, edit: editContent, s, set, leads, onClose, reload, openPage }: { siteId: string; helperOn: boolean; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; leads: LeadView[]; onClose: () => void; reload?: number; openPage?: (slug: string) => void }) {
  // Where the team was (the campaign and the step) is saved with the strategy and opened again next time.
  const [pos, setPos] = useWork<Pos | null>(s, set, "studio", null, (v) => isObj(v) && typeof v.sel === "string" && typeof v.step === "number" && v.step >= 1 && v.step <= 6);
  const sel = pos && (pos.sel === "" || s.campaigns.some((y) => y.id === pos.sel)) ? pos.sel : (s.campaigns.find((y) => y.channel === "meta")?.id ?? s.campaigns[0]?.id ?? "");
  const setSel = (id: string) => setPos((p) => ({ sel: id, step: p?.step ?? 1 }));
  const x = s.campaigns.find((y) => y.id === sel) ?? null;
  const [tourInfo, setTourInfo] = useState<{ tours: AdTour[]; stats: Record<string, AdTourStat> }>({ tours: [], stats: {} });
  const [editing, setEditing] = useState<string | null>(null);
  const [clipOpen, setClipOpen] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let on = true;
    adTours(siteId)
      .then((r) => on && r && setTourInfo(r))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [siteId]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const tour = x?.tour ? tourInfo.tours.find((t) => t.slug === x.tour) : undefined;
  const checks = x ? checksOf(c, s, x, tour) : [];
  const adsReady = x ? checks.filter((k) => k.step === 3).every((k) => k.ok) : false;
  const landingReady = x ? checks.filter((k) => k.step === 4).every((k) => k.ok) : false;
  const allReady = x ? checks.every((k) => k.ok) : false;
  const created = x?.channel === "meta" && Boolean(x.meta.campaign);
  const done: Record<Step, boolean> = {
    1: Boolean(s.adPlan.thread) || s.campaigns.length > 0,
    2: Boolean(x),
    3: adsReady,
    4: landingReady,
    5: allReady,
    6: created,
  };
  const first = (STEPS.find(([n]) => !done[n])?.[0] ?? 6) as Step;
  const step = (pos?.step ?? first) as Step;
  const go = (n: Step) => {
    setPos({ sel, step: n });
    top.current?.scrollIntoView({ block: "start" });
  };

  const editX = (fn: (y: Campaign) => void) => x && set((d) => void d.campaigns.filter((y) => y.id === x.id).forEach(fn));
  const changeAd = (id: string, fn: (a: AdItem) => void) => editX((y) => { const a = y.ads.find((q) => q.id === id); if (a) fn(a); });
  const addAd = (group: string) => {
    const id = newId();
    editX((y) => void y.ads.push({ id, group, headline: "", text: "", visual: "", media: "", kind: "" }));
    setEditing(id);
  };
  const addCampaign = (channel: Campaign["channel"]) => {
    const id = newId();
    set((d) => void d.campaigns.push({ id, name: "", channel, page: "/", tag: "", start: new Date().toISOString().slice(0, 10), budget: "", note: "", stage: "", audience: "", headlines: [], texts: [], visual: "", keywords: [], negatives: [], settings: [], materials: [], landing: "", tour: "", helper: false, metaDaily: 0, meta: { ...EMPTY_META_IDS }, ads: [] }));
    setSel(id);
    go(2);
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* the text can be selected by hand */
    }
  };

  const brand = c.business.shortName || c.business.name || c.domain;
  const logo = c.business.logo?.src ? shownAt(siteId, c.business.logo.src) : "";
  const tag = x ? x.tag || slug(x.name) : "";
  const link = x ? linkOf(c.domain, { ...x, tag }, tour?.url) : "";
  const mine = x ? leads.filter((l) => l.source?.utmCampaign === tag) : [];
  const pages = c.pages.map((p) => [p.slug ? `/${p.slug}` : "/", pageLabel(p)] as const);
  const school = /efterskole/i.test(s.profile) || c.pages.some((p) => p.blocks.some((b) => b.type === "support"));
  const landingPage = x && !x.tour ? c.pages.find((p) => (p.slug ? `/${p.slug}` : "/") === x.page) : undefined;
  const missingMedia = x?.channel === "meta" ? x.ads.filter((a) => a.headline.trim() && !a.media).length : 0;

  // What to do now, said once, with the button that does it.
  const next: { text: string; label: string; act: () => void } = (() => {
    if (!x) return s.campaigns.length ? { text: "Vælg kampagnen til venstre, som I vil arbejde med.", label: "Til planen", act: () => go(2) } : { text: "Skriv jeres idé, og lad nextviewAI lave annonceplanen. Den foreslår kampagner med målgrupper, vinkler og tekster.", label: "Skriv idéen", act: () => go(1) };
    if (x.channel === "meta" && !x.ads.length) return { text: "Kampagnen har ingen annoncer endnu. Lav planen med nextviewAI, eller tilføj en målgruppe og en vinkel selv.", label: "Til annoncerne", act: () => go(3) };
    if (missingMedia > 0 && !adsForMeta(x).length)
      return {
        text: `${missingMedia === 1 ? "Én annonce mangler" : `${missingMedia} annoncer mangler`} billede eller film.${s.adFilm ? " nextviewAI har hørt jeres film og kan finde de bedste stykker." : " Upload et billede eller en film, eller lad nextviewAI høre jeres film og finde stykkerne."}`,
        label: s.adFilm ? "Find klippene" : "Til annoncerne",
        act: () => {
          go(3);
          setClipOpen((n) => n + 1);
          setTimeout(() => clipRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
        },
      };
    const miss = checks.find((k) => !k.ok);
    if (miss) return { text: `${miss.label}: ${miss.sub}.`, label: `Til ${STEPS[miss.step - 1][1].toLowerCase()}`, act: () => go(miss.step) };
    if (x.channel === "meta" && !x.meta.campaign) return { text: "Alt er klar. Opret kampagnen i Meta. Den oprettes på pause, så intet koster noget, før I tænder.", label: "Opret i Meta", act: () => go(6) };
    if (x.channel === "meta" && x.meta.status !== "ACTIVE") return { text: "Kampagnen ligger i Meta på pause. Se den efter i Ads Manager, og tænd den herfra, når I er klar.", label: "Tænd", act: () => go(6) };
    if (x.channel === "meta") return { text: "Kampagnen kører. Henvendelserne fra den tælles her, og Meta lærer af dem.", label: "Se tallene", act: () => go(6) };
    return { text: "Teksterne er klar. Kopiér dem ind i annoncekontoen med kampagnens link, så henvendelserne kan følges her.", label: "Kopiér teksterne", act: () => go(6) };
  })();

  const groups = x ? [...new Set(x.ads.map((a) => a.group))] : [];
  const stepIndex = step - 1;

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#f5f5f7] text-[#1d1d1f]" role="dialog" aria-label="Annoncer">
      <div ref={top} />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[#e5e5ea] bg-white/90 px-4 py-3 backdrop-blur sm:px-7">
        <b className="text-[15px]">Annoncer</b>
        <span className="min-w-0 truncate text-[14px] text-[#8e8e93]">{c.domain}</span>
        <span className="flex-1" />
        <span className="hidden text-[12px] text-[#8e8e93] sm:inline">Gemmes af sig selv</span>
        <button type="button" className="rounded-full bg-[#f2f2f7] px-3.5 py-1.5 text-[13px] font-semibold hover:bg-[#e9e9eb]" onClick={onClose}>
          Luk fuld skærm
        </button>
      </header>

      {/* The six steps, each with how far it is. */}
      <nav className="flex gap-1.5 overflow-x-auto px-4 pt-4 sm:px-7" aria-label="Trin">
        {STEPS.map(([n, name]) => {
          const on = n === step;
          const sub = n === 1 ? (s.adPlan.thread ? "Planen er lavet" : "Idé og budget") : n === 2 ? (x ? x.name || "Kampagne uden navn" : `${s.campaigns.length} kampagner`) : n === 3 ? (x?.channel === "meta" ? `${x.ads.filter((a) => a.headline.trim() && a.media).length} af ${x.ads.length} klar` : x ? `${x.headlines.filter(Boolean).length} overskrifter` : "") : n === 4 ? (x ? (x.tour ? tour?.name ?? "Touren" : landingPage ? pageLabel(landingPage) : x.page) : "") : n === 5 ? (x ? `${checks.filter((k) => k.ok).length} af ${checks.length} i orden` : "") : x?.channel === "meta" ? (x.meta.campaign ? (x.meta.status === "ACTIVE" ? "Kører" : "I Meta, på pause") : "I Meta, på pause først") : "Kopiér til kontoen";
          return (
            <button key={n} type="button" onClick={() => go(n)} className={`flex min-w-[170px] flex-1 items-center gap-2.5 rounded-[14px] bg-white px-3 py-2.5 text-left shadow-[0_1px_0_rgba(0,0,0,.04)] ${on ? "outline outline-2 outline-[#0071e3]" : ""}`}>
              <span className={`grid h-[26px] w-[26px] flex-none place-items-center rounded-full text-[12px] font-bold ${done[n] && !on ? "bg-[#34c759] text-white" : on ? "bg-[#0071e3] text-white" : "bg-[#f2f2f7] text-[#6e6e73]"}`}>{done[n] && !on ? "✓" : n}</span>
              <span className="min-w-0">
                <span className={`block text-[13px] ${on ? "font-semibold" : "text-[#3a3a3c]"}`}>{name}</span>
                <span className="block truncate text-[11.5px] text-[#8e8e93]">{sub}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="grid gap-5 px-4 pb-10 pt-5 sm:px-7 lg:grid-cols-[250px_minmax(0,1fr)_300px]">
        {/* Left: the campaigns and the film. */}
        <aside className="order-2 space-y-4 lg:order-1">
          <Card title="Kampagner">
            {s.campaigns.length === 0 && <p className="text-[13px] text-[#6e6e73]">Ingen endnu. Lav planen med nextviewAI, eller opret en selv.</p>}
            {s.campaigns.map((y) => {
              const dot = y.channel === "meta" && y.meta.campaign ? (y.meta.status === "ACTIVE" ? "bg-[#34c759]" : "bg-[#0071e3]") : "bg-[#c7c7cc]";
              const state = y.channel === "meta" ? (y.meta.campaign ? (y.meta.status === "ACTIVE" ? `kører, ${kr(y.metaDaily)} kr. om dagen` : "i Meta, på pause") : "ikke oprettet") : y.budget || "tekster";
              return (
                <button key={y.id} type="button" onClick={() => setSel(y.id)} className={`mb-1 block w-full rounded-xl px-3 py-2 text-left ${y.id === sel ? "bg-[#e8f1fc]" : "hover:bg-[#f5f5f7]"}`}>
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold">
                    <span className={`h-2 w-2 flex-none rounded-full ${dot}`} />
                    <span className="truncate">{y.name || "Uden navn"}</span>
                  </span>
                  <span className="block pl-4 text-[12px] text-[#6e6e73]">
                    {CHANNEL_SHORT[y.channel]}, {state}
                  </span>
                </button>
              );
            })}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(["meta", "google", "linkedin"] as const).map((ch) => (
                <button key={ch} type="button" className={smallBtn} onClick={() => addCampaign(ch)}>
                  + {CHANNEL_SHORT[ch]}
                </button>
              ))}
            </div>
          </Card>
          <Card title="Jeres film">
            {s.adFilm ? (
              <div className="flex items-center gap-3">
                <video src={shownAt(siteId, s.adFilm.src)} muted playsInline preload="metadata" className="h-14 w-20 flex-none rounded-lg bg-black object-cover" />
                <span className="min-w-0 text-[13px]">
                  <b className="block truncate">{s.adFilm.name || "Filmen"}</b>
                  <span className="text-[12px] text-[#6e6e73]">
                    Hørt af nextviewAI, {Math.floor(s.adFilm.duration / 60)}:{String(Math.floor(s.adFilm.duration % 60)).padStart(2, "0")}
                  </span>
                </span>
              </div>
            ) : (
              <p className="text-[13px] text-[#6e6e73]">Har I en film, hvor I fortæller? nextviewAI kan høre den og klippe annoncerne ud af den.</p>
            )}
            <button type="button" className={`${smallBtn} mt-2`} onClick={() => go(1)}>
              {s.adFilm ? "Skift film" : "Lad nextviewAI høre filmen"}
            </button>
          </Card>
        </aside>

        {/* Middle: the step. */}
        <main className="order-1 min-w-0 space-y-4 lg:order-2">
          {step === 1 && (
            <>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-.02em]">Mål og idé</h2>
                <p className="mt-1 max-w-[720px] text-[14px] text-[#6e6e73]">Skriv, hvem I vil have fat i, og hvad I vil vise dem. nextviewAI laver planen ud fra jeres strategi, siderne og branchen: målgrupper, vinkler og tekster, der siger det samme som siden. Har I en film, så lad nextviewAI høre den først, så kan annoncerne klippes ud af den.</p>
              </div>
              <AdAgent siteId={siteId} s={s} set={set} onTake={(id) => setSel(id)} />
              <ClipTool siteId={siteId} c={c} s={s} set={set} startOpen />
              <ResearchBox siteId={siteId} topic="annoncer" />
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-.02em]">Planen</h2>
                <p className="mt-1 max-w-[720px] text-[14px] text-[#6e6e73]">Den røde tråd alle annoncer bygger på, og kampagnerne. Vælg den kampagne, I vil gøre klar.</p>
              </div>
              {s.adPlan.thread ? (
                <Card title="Den røde tråd">
                  <textarea className={`${input} text-[15px]`} rows={2} value={s.adPlan.thread} onChange={(e) => set((d) => void (d.adPlan.thread = e.target.value.slice(0, 1000)))} aria-label="Den røde tråd" />
                  <details className="mt-2 text-[13px]">
                    <summary className="cursor-pointer text-[#0071e3]">Tragten, retargeting og måling</summary>
                    <div className="mt-2 space-y-2">
                      {(
                        [
                          ["funnel", "Sådan spiller kampagnerne sammen", 4],
                          ["retarget", "Retargeting", 3],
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
                          <ul className="mt-1 list-disc space-y-1 pl-5">
                            {s.adPlan.asks.map((a) => (
                              <li key={a}>{a}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </details>
                </Card>
              ) : (
                <Card>
                  <p className="text-[14px] text-[#6e6e73]">Ingen plan endnu.</p>
                  <button type="button" className={`${blueBtn} mt-2`} onClick={() => go(1)}>
                    Lav planen med nextviewAI
                  </button>
                </Card>
              )}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {s.campaigns.map((y) => (
                  <button key={y.id} type="button" onClick={() => setSel(y.id)} className={`rounded-[18px] bg-white p-4 text-left shadow-[0_1px_0_rgba(0,0,0,.04)] ${y.id === sel ? "outline outline-2 outline-[#0071e3]" : "hover:bg-[#fbfbfd]"}`}>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8e8e93]">
                      {CHANNEL_SHORT[y.channel]}
                      {y.stage ? `, ${STAGE_NAME[y.stage]?.toLowerCase()}` : ""}
                    </span>
                    <b className="mt-0.5 block text-[15px]">{y.name || "Uden navn"}</b>
                    <span className="mt-1 block text-[12.5px] text-[#6e6e73]">{y.channel === "meta" ? `${y.ads.length} annoncer til ${new Set(y.ads.map((a) => a.group)).size} målgrupper` : `${y.headlines.filter(Boolean).length} overskrifter`}</span>
                    <span className="block text-[12.5px] text-[#6e6e73]">{y.tour ? "Ind i touren" : `Til ${y.page}`}</span>
                  </button>
                ))}
              </div>
              {x && (
                <Card title="Kampagnen">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[12px] font-medium text-[#6e6e73]">Navn</span>
                      <input className={`${input} mt-1`} placeholder="Fx Åbent hus januar" value={x.name} onChange={(e) => editX((y) => void (y.name = e.target.value.slice(0, 80)))} />
                    </label>
                    <label className="block">
                      <span className="text-[12px] font-medium text-[#6e6e73]">Hvor annoncerne kører</span>
                      <select className={`${input} mt-1`} value={x.channel} disabled={Boolean(x.meta.campaign)} onChange={(e) => editX((y) => void (y.channel = e.target.value as Campaign["channel"]))}>
                        {CHANNELS_AD.map(([k, n]) => (
                          <option key={k} value={k}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[12px] font-medium text-[#6e6e73]">Hvem den er til</span>
                      <select className={`${input} mt-1`} value={x.stage} onChange={(e) => editX((y) => void (y.stage = e.target.value as Campaign["stage"]))}>
                        <option value="">Vælg</option>
                        {AD_STAGES.map(([k, n]) => (
                          <option key={k} value={k}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[12px] font-medium text-[#6e6e73]">Start</span>
                      <input className={`${input} mt-1`} type="date" value={x.start} onChange={(e) => editX((y) => void (y.start = e.target.value))} />
                    </label>
                    {x.channel !== "meta" && (
                      <label className="block">
                        <span className="text-[12px] font-medium text-[#6e6e73]">Budget</span>
                        <input className={`${input} mt-1`} placeholder="Fx 3.000 kr. om måneden" value={x.budget} onChange={(e) => editX((y) => void (y.budget = e.target.value.slice(0, 80)))} />
                      </label>
                    )}
                    <label className="block">
                      <span className="text-[12px] font-medium text-[#6e6e73]">Mærke i linket</span>
                      <input className={`${input} mt-1 font-mono text-[13px]`} placeholder={slug(x.name) || "kampagnens-maerke"} value={x.tag} onChange={(e) => editX((y) => void (y.tag = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60)))} />
                    </label>
                  </div>
                  <label className="mt-2 block">
                    <span className="text-[12px] font-medium text-[#6e6e73]">Målgruppe</span>
                    <textarea className={`${input} mt-1 text-[14px]`} rows={2} value={x.audience} onChange={(e) => editX((y) => void (y.audience = e.target.value.slice(0, 600)))} placeholder="Sted, alder, interesser, eller hvem der har været på siden" />
                  </label>
                  <button type="button" className="mt-2 text-[12px] text-[#8e8e93] hover:text-[#d70015]" onClick={() => window.confirm("Fjern kampagnen? Henvendelserne bliver, hvor de er.") && (set((d) => void (d.campaigns = d.campaigns.filter((y) => y.id !== x.id))), setSel(""))}>
                    Fjern kampagnen
                  </button>
                </Card>
              )}
            </>
          )}

          {step === 3 && x && (
            <>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-.02em]">Annoncerne til {x.name || "kampagnen"}</h2>
                <p className="mt-1 max-w-[760px] text-[14px] text-[#6e6e73]">
                  {x.channel === "meta"
                    ? "Sådan ser de ud på Facebook og Instagram. Én annonce pr. vinkel, og Meta viser mest af dem, der giver henvendelser. Tryk på teksten eller overskriften for at rette den, og tilføj billede eller film, hvor det mangler."
                    : x.channel === "google"
                      ? "Sådan ser annoncen ud på Google. Google blander overskrifterne og beskrivelserne, så hver skal give mening alene."
                      : "Sådan ser opslaget ud. Skriv overskrift og tekst herunder."}
                </p>
              </div>

              {x.channel === "meta" && (
                <>
                  <div ref={clipRef}>{(s.adFilm || clipOpen > 0) && x.ads.length > 0 && <ClipTool key={clipOpen} siteId={siteId} c={c} s={s} set={set} x={x} edit={editX} startOpen={clipOpen > 0} />}</div>
                  {groups.map((g) => (
                    <Card key={g}>
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <h4 className="text-[15px] font-semibold">{g || "Uden målgruppe"}</h4>
                          <p className="text-[12.5px] text-[#6e6e73]">{x.ads.filter((a) => a.group === g).length} vinkler</p>
                        </div>
                      </div>
                      <div className="flex gap-3 overflow-x-auto pb-1">
                        {x.ads
                          .filter((a) => a.group === g)
                          .map((a) => (
                            <AdPhone
                              key={a.id}
                              siteId={siteId}
                              a={a}
                              brand={brand}
                              logo={logo}
                              domain={c.domain}
                              sent={Boolean(x.meta.ads[a.id])}
                              editing={editing === a.id}
                              onEdit={() => setEditing(editing === a.id ? null : a.id)}
                              onMedia={(m) => (changeAd(a.id, (q) => void ((q.media = m), (q.kind = m ? (m.endsWith(".mp4") ? "film" : "billede") : ""))), m && setEditing(a.id))}
                              onClip={
                                s.adFilm
                                  ? () => {
                                      setClipOpen((n) => n + 1);
                                      setTimeout(() => clipRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
                                    }
                                  : null
                              }
                            />
                          ))}
                        <button type="button" onClick={() => addAd(g)} className="grid w-[96px] flex-none place-items-center rounded-[22px] border-2 border-dashed border-[#d1d1d6] text-[13px] text-[#8e8e93] hover:border-[#0071e3] hover:text-[#0071e3]">
                          + Vinkel
                        </button>
                      </div>
                      {(() => {
                        const a = x.ads.find((q) => q.id === editing && q.group === g);
                        if (!a) return null;
                        const sent = Boolean(x.meta.ads[a.id]);
                        return (
                          <div className="mt-3 space-y-2 rounded-xl bg-[#f9f9fb] p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold">Ret annoncen</span>
                              <button type="button" className="text-[12px] text-[#8e8e93]" onClick={() => setEditing(null)}>
                                Luk
                              </button>
                            </div>
                            {a.media && !sent && (
                              <MediaWriter s={s} set={set}
                                key={a.media}
                                siteId={siteId}
                                x={x}
                                a={a}
                                take={(m) =>
                                  changeAd(a.id, (q) => {
                                    q.headline = m.headline;
                                    q.text = m.text;
                                    q.group = m.group || q.group;
                                    if (!q.visual) q.visual = m.visual;
                                  })
                                }
                              />
                            )}
                            <input className={`${input} font-medium`} value={a.headline} disabled={sent} placeholder="Overskrift (højst 40 tegn)" onChange={(e) => changeAd(a.id, (q) => void (q.headline = e.target.value.slice(0, 90)))} aria-label="Overskrift" />
                            {[...a.headline].length > 40 && <p className="text-[12px] text-[#d70015]">{[...a.headline].length} tegn. Meta skærer over 40.</p>}
                            <textarea className={`${input} text-[14px]`} rows={4} value={a.text} disabled={sent} placeholder="Teksten over billedet" onChange={(e) => changeAd(a.id, (q) => void (q.text = e.target.value.slice(0, 600)))} aria-label="Tekst" />
                            <input className={`${input} text-[13px]`} value={a.visual} disabled={sent} placeholder="Hvad billedet eller filmen skal vise" onChange={(e) => changeAd(a.id, (q) => void (q.visual = e.target.value.slice(0, 300)))} aria-label="Hvad billedet viser" />
                            {sent ? (
                              <p className="text-[12px] text-[#6e6e73]">Annoncen er oprettet i Meta og rettes der.</p>
                            ) : (
                              <button type="button" className="text-[12px] text-[#8e8e93] hover:text-[#d70015]" onClick={() => (editX((y) => void (y.ads = y.ads.filter((q) => q.id !== a.id))), setEditing(null))}>
                                Fjern vinklen
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </Card>
                  ))}
                  <button
                    type="button"
                    className={smallBtn}
                    onClick={() => {
                      const g = window.prompt("Hvem er målgruppen? (fx Forstanderen)")?.trim().slice(0, 60);
                      if (g) addAd(g);
                    }}
                  >
                    + Ny målgruppe
                  </button>
                </>
              )}

              {x.channel === "google" && (
                <>
                  <SearchAd x={x} domain={c.domain} />
                  <Card>
                    <div className="grid gap-3 md:grid-cols-2">
                      <LinesField label="Overskrifter" value={x.headlines} limit={AD_LIMITS.google[0]} max={15} onChange={(v) => editX((y) => void (y.headlines = v))} hint="Én pr. linje, 8-15 stk." />
                      <LinesField label="Beskrivelser" value={x.texts} limit={AD_LIMITS.google[1]} max={5} onChange={(v) => editX((y) => void (y.texts = v))} hint="Én pr. linje, 3-4 stk." />
                      <LinesField label="Søgeord" value={x.keywords} max={40} onChange={(v) => editX((y) => void (y.keywords = v.map((k) => k.slice(0, 80))))} hint="Ét pr. linje" />
                      <LinesField label="Aldrig vis for" value={x.negatives} max={40} onChange={(v) => editX((y) => void (y.negatives = v.map((k) => k.slice(0, 80))))} hint="Ét pr. linje, fx gratis" />
                    </div>
                  </Card>
                </>
              )}

              {(x.channel === "linkedin" || x.channel === "andet") && (
                <>
                  <PostAd x={x} brand={brand} logo={logo} />
                  <Card>
                    <div className="grid gap-3 md:grid-cols-2">
                      <LinesField label="Overskrifter" value={x.headlines} limit={AD_LIMITS[x.channel][0]} max={15} onChange={(v) => editX((y) => void (y.headlines = v))} hint="Én pr. linje" />
                      <LinesField label="Tekster" value={x.texts} limit={AD_LIMITS[x.channel][1]} max={5} onChange={(v) => editX((y) => void (y.texts = v))} hint="Én pr. linje" />
                    </div>
                    <label className="mt-2 block">
                      <span className="text-[12px] font-medium text-[#6e6e73]">Billedet</span>
                      <textarea className={`${input} mt-1 text-[14px]`} rows={2} value={x.visual} onChange={(e) => editX((y) => void (y.visual = e.target.value.slice(0, 600)))} placeholder="Hvad det viser" />
                    </label>
                  </Card>
                </>
              )}

              {x.materials.length > 0 && (
                <Card title="Materialer at lave">
                  <ul className="list-disc space-y-1 pl-5 text-[13px]">
                    {x.materials.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}

          {step === 4 && x && (
            <>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-.02em]">Her lander de</h2>
                <p className="mt-1 max-w-[720px] text-[14px] text-[#6e6e73]">Siden skal fortsætte annoncens løfte med de samme ord øverst, og hovedhandlingen skal være lige ved hånden. Det kan være en side på hjemmesiden, en landingsside bygget til kampagnen, eller direkte ind i touren.</p>
              </div>
              <Card title="Hvor annoncen sender hen">
                <select
                  className={input}
                  value={x.tour ? `tour:${x.tour}` : x.page}
                  onChange={(e) =>
                    editX((y) => {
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
                {!x.tour && (helperOn || x.helper) && (
                  <label className="mt-3 flex items-start gap-2 text-[13px]">
                    <input type="checkbox" className="mt-0.5" checked={x.helper} onChange={(e) => editX((y) => void (y.helper = e.target.checked))} />
                    <span>
                      Åbn hjælperen, når de kommer
                      <span className="block text-[12px] text-[#6e6e73]">Til dem, der hellere vil spørge end udfylde en formular.{helperOn ? "" : " Hjælperen er ikke slået til under Tilvalg."}</span>
                    </span>
                  </label>
                )}
              </Card>
              {x.tour ? <TourLanding tour={tour} stat={tourInfo.stats[tag]} /> : <Landing siteId={siteId} c={c} s={s} set={set} x={x} school={school} editContent={editContent} editCampaign={editX} reload={reload} openPage={openPage} />}
            </>
          )}

          {step === 5 && x && (
            <>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-.02em]">Tjek før start</h2>
                <p className="mt-1 max-w-[720px] text-[14px] text-[#6e6e73]">Det hele skal være på plads, før annoncerne bruger penge. Tryk på et punkt for at rette det.</p>
              </div>
              <Card>
                <ul>
                  {checks.map((k) => (
                    <li key={k.label}>
                      <button type="button" onClick={() => !k.ok && k.step !== 5 && go(k.step)} className="flex w-full items-start gap-3 border-b border-[#f2f2f7] py-2.5 text-left last:border-0">
                        <span className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold ${k.ok ? "bg-[#34c759] text-white" : "border-2 border-[#d1d1d6]"}`}>{k.ok ? "✓" : ""}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px]">{k.label}</span>
                          <span className="block text-[12.5px] text-[#6e6e73]">{k.sub}</span>
                        </span>
                        {!k.ok && k.step !== 5 && <span className="text-[12px] font-medium text-[#0071e3]">Ret</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
              {x.channel === "meta" && <MetaSetup s={s} set={set} />}
              {x.settings.length > 0 && (
                <Card title={x.channel === "meta" ? "Det sætter Arpo op i Meta" : "Indstillinger i annoncekontoen"}>
                  <ul className="list-disc space-y-1 pl-5 text-[13px]">
                    {x.settings.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}

          {step === 6 && x && (
            <>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-.02em]">{x.channel === "meta" ? "Opret og tænd" : "Kør annoncerne"}</h2>
                <p className="mt-1 max-w-[720px] text-[14px] text-[#6e6e73]">
                  {x.channel === "meta"
                    ? "Arpo opretter kampagnen i jeres annoncekonto på pause: ét annoncesæt pr. målgruppe med Advantage+, og billederne og filmene uploades. Se den efter i Ads Manager, og tænd den herfra. Henvendelserne fra den tælles her."
                    : "Arpo kan ikke oprette kampagnen i kontoen endnu. Kopiér teksterne og linket ind i annoncekontoen. Linket gør, at henvendelserne fra kampagnen tælles her."}
                </p>
              </div>
              {!allReady && (
                <Card>
                  <p className="text-[13.5px]">
                    {checks.filter((k) => !k.ok).length} ting mangler stadig.{" "}
                    <button type="button" className="font-medium text-[#0071e3]" onClick={() => go(5)}>
                      Se tjeklisten
                    </button>
                  </p>
                </Card>
              )}
              {x.channel === "meta" ? (
                <MetaCreate siteId={siteId} s={s} x={x} link={link} edit={editX} />
              ) : (
                <Card>
                  <button
                    type="button"
                    className={blueBtn}
                    onClick={() => {
                      const all = [x.headlines.filter(Boolean).join("\n"), x.texts.filter(Boolean).join("\n\n"), x.keywords.length ? `Søgeord:\n${x.keywords.filter(Boolean).join("\n")}` : "", x.negatives.length ? `Aldrig vis for:\n${x.negatives.filter(Boolean).join("\n")}` : "", link].filter(Boolean).join("\n\n");
                      void copy(all);
                    }}
                  >
                    {copied && copied !== link ? "Kopieret" : "Kopiér teksterne og linket"}
                  </button>
                </Card>
              )}
              <Card title="Kampagnens link">
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate text-[12px]">{link}</code>
                  <button type="button" className={smallBtn} onClick={() => copy(link)}>
                    {copied === link ? "Kopieret" : "Kopiér"}
                  </button>
                </div>
              </Card>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  [mine.length, "henvendelser"],
                  [mine.filter((l) => l.source?.adClick).length, "fra annonceklik"],
                  [mine.filter((l) => l.status === "WON").length, "blev til en aftale"],
                ].map(([n, t]) => (
                  <div key={t as string} className="rounded-[18px] bg-white p-3 shadow-[0_1px_0_rgba(0,0,0,.04)]">
                    <div className="text-[24px] font-semibold tabular-nums">{n}</div>
                    <div className="text-[12px] text-[#6e6e73]">{t}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {step >= 3 && !x && (
            <Card>
              <p className="text-[14px] text-[#6e6e73]">Vælg eller opret en kampagne først.</p>
              <button type="button" className={`${blueBtn} mt-2`} onClick={() => go(s.campaigns.length ? 2 : 1)}>
                {s.campaigns.length ? "Til planen" : "Lav planen med nextviewAI"}
              </button>
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-3 rounded-[18px] bg-white px-4 py-3 shadow-[0_1px_0_rgba(0,0,0,.04)]">
            <span className="text-[12.5px] text-[#6e6e73]">Trin {step} af 6</span>
            <div className="h-2 min-w-[80px] flex-1 overflow-hidden rounded-full bg-[#f2f2f7]">
              <i className="block h-full bg-[#0071e3]" style={{ width: `${(step / 6) * 100}%` }} />
            </div>
            {step > 1 && (
              <button type="button" className={smallBtn} onClick={() => go((step - 1) as Step)}>
                Tilbage
              </button>
            )}
            {step < 6 && (
              <button type="button" className={blueBtn} onClick={() => go((step + 1) as Step)}>
                Næste: {STEPS[stepIndex + 1][1]}
              </button>
            )}
          </div>
        </main>

        {/* Right: what to do now, the checklist, and where they land. */}
        <aside className="order-3 space-y-4">
          <section className="rounded-[18px] bg-[#1d1d1f] p-4 text-white">
            <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[.06em] text-[#a1a1a6]">Næste skridt</h3>
            <p className="text-[14px] leading-snug">{next.text}</p>
            <button type="button" className={`${blueBtn} mt-3`} onClick={next.act}>
              {next.label}
            </button>
          </section>
          {x && (
            <Card title={x.channel === "meta" ? "Klar til Meta?" : "Klar?"}>
              <ul>
                {checks.map((k) => (
                  <li key={k.label}>
                    <button type="button" onClick={() => go(k.step)} className="flex w-full items-start gap-2.5 border-b border-[#f2f2f7] py-2 text-left last:border-0">
                      <span className={`mt-0.5 grid h-[18px] w-[18px] flex-none place-items-center rounded-full text-[10px] font-bold ${k.ok ? "bg-[#34c759] text-white" : "border-2 border-[#d1d1d6]"}`}>{k.ok ? "✓" : ""}</span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px]">{k.label}</span>
                        <span className="block text-[12px] text-[#6e6e73]">{k.sub}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {x && (
            <Card title="Her lander de">
              <button type="button" onClick={() => go(4)} className="block text-left">
                <b className="block text-[14px]">{x.tour ? tour?.name ?? "Touren" : landingPage ? pageLabel(landingPage) : x.page}</b>
                <span className="block text-[12.5px] text-[#6e6e73]">{x.tour ? "Direkte ind i touren" : `${c.domain}${x.page === "/" ? "" : x.page}`}</span>
              </button>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
