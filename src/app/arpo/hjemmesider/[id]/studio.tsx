"use client";

import { LanguagesPanel } from "./languages";
import { StudioSearch } from "./studio-search";
import { SiteChat } from "./site-chat";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyOwnPatch, checkSiteContent, discardSiteDraft, importOwnSiteFile, restoreSiteVersion, saveSiteDraft, saveSiteVersion } from "@/lib/actions/sites";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { flowOf, STAGE_LABEL, STAGES, STEPS, stageTodo, type FlowStage } from "@/lib/sites/flow";
import type { Strategy } from "@/lib/sites/strategy";
import { ContentStage, DesignStage, QualityStage, StrategyStage, StructureStage, type Go } from "./stages";
import { filmStartFor, MediaContext, type SiteFile } from "./media";
import { OnboardingStage, type ProfileOption } from "./onboarding";
import { SeoStage } from "./seo-stage";
import { PrelaunchPanel } from "./prelaunch";
import { SeoCheck } from "./seo-check";
import { SpeedCheck } from "./speed-check";
import { LaunchStage, type Missing } from "./launch-stage";
import { DesignRounds, type DesignData } from "./design-rounds";
import { ReviewStage, type ReviewData } from "./review-stage";
import { InspirationStage } from "./inspiration";
import { SeoWatch } from "./seo-watch";
import { CustomerEdits } from "./customer-edits";
import type { SiteEditView } from "@/lib/sites/site-edit-db";
import { MonthlyReports, type SiteReportRow } from "./monthly-report";
import { MobileCheckPanel, type MobileCheckView } from "./mobile-check";
import type { LaunchWatchView } from "@/lib/sites/launch-watch";
import type { WatchData } from "@/lib/sites/seo-watch";
import type { Inspiration } from "@/lib/sites/inspiration";
import { designApproved } from "@/lib/sites/design";
import { ResultsView } from "./results-view";
import { LeadBoard } from "@/components/lead-board";
import { FamilyMailsPanel, FeaturesView, LeadKeepPanel, LeadMailsToggle } from "./features-view";
import { FamilyMailEditor } from "@/components/family-mail-editor";
import type { FamilyMailKey, MailText, VisitSettings } from "@/lib/sites/family-mail-text";
import type { LeadView } from "@/lib/sites/leads";
import type { SiteResults } from "@/lib/sites/results";
import { blueBtn, Choice, Group, Icon, ICONS, input, smallBtn } from "./ui";
import { AdsPanel } from "./ads-panel";
import { AdsStudio } from "./ads-studio";
import { focusBlock, installPicker, rememberFrame, showInFrame, slugOfFrame, updateFrame } from "./live-preview";
import type { Suggestion } from "./proposal";
import { setAt, shownText, textLeaves } from "./text-leaves";
import { blockLabel } from "@/lib/sites/distinct";
import { AdOverview } from "./ad-overview";
import type { UptimeView } from "@/lib/sites/uptime";
import { UptimePanel } from "./uptime-panel";
import { ConsentPanel } from "./consent-panel";
import { OwnSharePanel } from "./own-share";

/*
 * The Website-builder for one site, full screen like the tour editor: the
 * flow's stages on the left (strategy, structure, design, content, særpræg,
 * publishing), the stage in the middle and the site itself on the right -
 * rendered by the engine, exactly what goes live. Everything is saved as you
 * work: at once on this computer, and as the site's draft in Arpo a moment
 * after you stop typing (the preview reloads from it). A version is made when
 * you save one; publishing needs a version with nothing red in the særpræg check.
 */

type Version = { number: number; note: string | null; by: string | null; at: string; publishedAt: string | null };
type Props = {
  site: { id: string; name: string; liveVersion: number | null; liveAt: string | null; liveUrl: string | null; liveIndexable: boolean; own: boolean; features: string[]; hasDeal: boolean; leadMails: boolean; leadKeep: { months: number | null; by: string | null; at: string | null }; reportMails: boolean; mail: { on: boolean; from: string | null; status: string | null; texts: Partial<Record<FamilyMailKey, MailText>>; settings: VisitSettings; sender: { name: string; address: string; own: boolean } | null; policyUrl: string | null } };
  profiles: ProfileOption[];
  missing: Missing[];
  /** Designudkast: the rounds sent to the customer, their notes and the secret link. */
  design: DesignData;
  /** Kundens gennemsyn: the version sent, the customer's feedback and approvals, and the secret link. */
  review: ReviewData;
  /** Inspiration: the sites the customer likes, read for the mix. */
  inspirations: Inspiration[];
  versions: Version[];
  content: SiteContent;
  strategy: Strategy;
  draft: { at: string; by: string | null } | null;
  canPublish: boolean;
  leads: LeadView[];
  results: SiteResults | null;
  /** Open on Resultater (the bell's link to new suggestions). */
  openResults?: boolean;
  /** SEO-overvågning: the weekly watches and the SEO agent's cards. */
  watch: WatchData;
  /** Open on SEO-overvågning (the bell's link to the agent's new suggestions). */
  openWatch?: boolean;
  /** The monthly reports, newest month first. */
  reports: SiteReportRow[];
  /** The launch watch and the before-and-after report (Flytning og lancering). */
  launchWatch: LaunchWatchView;
  launchReport: SiteReportRow | null;
  rankReady: boolean;
  /** The newest mobile check. */
  mobileCheck: MobileCheckView | null;
  uptime: UptimeView | null;
  /** Open on Månedsrapport (?fane=rapport). */
  openReports?: boolean;
  /** What the customer sent from Ret hjemmesiden in /kunde. */
  edits: SiteEditView[];
  /** Open on this stage (the bell's link to a customer's design note or answer). */
  openTab?: FlowStage | "henvendelser" | "tilvalg";
  /** Site #0: the engine's content file holds a newer version from development (lib/sites/own-site.ts). */
  newFile?: { pages: number } | null;
  /** A change from development to lay on top of the content as it is (lib/sites/own-patch.ts). */
  ownPatch?: { tag: string; title: string; changes: string[] } | null;
  files: SiteFile[];
};
type Tab = FlowStage | "resultater" | "henvendelser" | "tilvalg" | "overvaagning" | "rapport" | "sprog" | "annoncer" | "ai";

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" });
const WIDE = "site-editor-wide";

export function SiteStudio({ site, versions, content: initial, strategy: initialStrategy, draft, canPublish, leads, results, openResults, watch, openWatch, reports, openReports, edits, launchWatch, launchReport, rankReady, mobileCheck, uptime, newFile, ownPatch, files: initialFiles, profiles, missing, design, review, inspirations, openTab }: Props) {
  const [files, setFiles] = useState(initialFiles);
  const media = useMemo(() => ({ siteId: site.id, files, added: (f: SiteFile) => setFiles((x) => [f, ...x]), filmStart: filmStartFor(String(initial.skin ?? "")) }), [site.id, files, initial.skin]);
  const router = useRouter();
  const latest = versions[0];
  const [content, setContent] = useState(initial);
  const [strategy, setStrategy] = useState(initialStrategy);
  const [tab, setTab] = useState<Tab>(() => {
    if (openResults) return "resultater";
    if (openWatch) return "overvaagning";
    if (openReports) return "rapport";
    if (openTab) return openTab;
    const at = flowOf(initial, initialStrategy, { liveVersion: site.liveVersion, latest: latest.number, hasDraft: Boolean(draft), own: site.own, designApproved: designApproved(design.rounds), siteApproved: Boolean(review.approvedAny) }).current;
    return at === "live" ? "udgiv" : at;
  });
  /** Annoncer opens in full screen: the 420 px panel is too small for the ads and the steps. */
  const [adsFull, setAdsFull] = useState(() => tab === "annoncer");
  // Annoncer: the overview first once a campaign is out in Meta, else the campaigns.
  const [adsView, setAdsView] = useState<"overblik" | "kampagner">(() => (initialStrategy.campaigns.some((x) => x.meta.campaign) ? "overblik" : "kampagner"));
  const [lastTab, setLastTab] = useState(tab);
  if (lastTab !== tab) {
    setLastTab(tab);
    setAdsFull(tab === "annoncer");
  }
  const [page, setPage] = useState("");
  /** The Design stage's two parts: the rounds with the customer, and the directions themselves. */
  const [designPart, setDesignPart] = useState<"kunden" | "stil" | "inspiration">(() => (design.rounds.length || openTab === "design" ? "kunden" : "stil"));
  const [openBlock, setOpenBlock] = useState<number | null>(null);
  /** The SEO agent's cards nobody has answered yet (the menu's badge). */
  const [newCards, setNewCards] = useState(() => watch.cards.filter((k) => k.status === "ny").length);
  /** A suggestion from Resultater handed to nextviewAI for the block it points at. */
  const [ask, setAsk] = useState<string>("");
  const [device, setDevice] = useState<"mobil" | "computer">("computer");
  const [shown, setShown] = useState<number | null>(null);
  /** "Klik og ret": pointing and clicking in the preview picks blocks, a double click edits a text there. */
  const [pick, setPick] = useState(true);
  /** nextviewAI's suggestion shown in the preview until it is approved or dropped (proposal.tsx). */
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const suggest = useCallback((x: Suggestion | null, owner: string) => setSuggestion((cur) => (x ? x : cur?.owner === owner ? null : cur)), []);
  const frameApi = useRef<{ focus: (slug: string, block: number) => boolean } | null>(null);
  const pendingFocus = useRef<{ slug: string; block: number } | null>(null);
  const [pane, setPane] = useState<"nav" | "stage" | "preview">("stage");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [contract, setContract] = useState<{ path: string; message: string }[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [pending, start] = useTransition();

  // ---- Autosave: this computer at once, Arpo a moment later ----
  const [hasDraft, setHasDraft] = useState(Boolean(draft));
  const [saved, setSaved] = useState<{ state: "saved" | "saving" | "waiting" | "failed"; at: string | null }>({ state: "saved", at: draft?.at ?? null });
  const dirty = useRef<{ content: boolean; strategy: boolean }>({ content: false, strategy: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef({ content, strategy });
  useEffect(() => {
    latestRef.current = { content, strategy };
  }, [content, strategy]);
  const [reload, setReload] = useState(0);
  const localKey = `site-draft:${site.id}`;

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const what = dirty.current;
    if (!what.content && !what.strategy) return;
    dirty.current = { content: false, strategy: false };
    setSaved((s) => ({ ...s, state: "saving" }));
    const res = await saveSiteDraft(site.id, { content: what.content ? JSON.stringify(latestRef.current.content) : undefined, strategy: what.strategy ? latestRef.current.strategy : undefined }).catch(() => null);
    if (!res?.ok) {
      dirty.current = { content: dirty.current.content || what.content, strategy: dirty.current.strategy || what.strategy };
      setSaved((s) => ({ ...s, state: "failed" }));
      return;
    }
    if (what.content) {
      setHasDraft(true);
      setReload((n) => n + 1);
    }
    try {
      if (!dirty.current.content) localStorage.removeItem(localKey);
    } catch {}
    setSaved({ state: dirty.current.content || dirty.current.strategy ? "waiting" : "saved", at: res.at });
  }, [site.id, localKey]);

  const schedule = useCallback(
    (kind: "content" | "strategy") => {
      dirty.current[kind] = true;
      setSaved((s) => ({ ...s, state: "waiting" }));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush]
  );

  const edit = useCallback(
    (fn: (d: SiteContent) => void) => {
      setContent((c) => {
        const next = structuredClone(c);
        fn(next);
        // A page that is there again (a new page on an address that was removed) wins over the moving list.
        const moved = (next as { redirects?: { from: string }[] }).redirects;
        if (Array.isArray(moved) && moved.length) {
          const live = new Set(next.pages.map((p) => `/${p.slug}`));
          const kept = moved.filter((r) => !live.has(r.from.replace(/\/+$/, "") || "/"));
          if (kept.length !== moved.length) (next as { redirects?: unknown }).redirects = kept;
        }
        try {
          localStorage.setItem(localKey, JSON.stringify({ at: new Date().toISOString(), content: next }));
        } catch {}
        return next;
      });
      setShown(null);
      schedule("content");
    },
    [localKey, schedule]
  );
  const ai = useMemo(() => ({ siteId: site.id, c: content, replace: (next: SiteContent) => replaceRef.current(next), suggest }), [site.id, content, suggest]);
  /** Brings a block into view in the preview - on another page, once that page has loaded. */
  const focus = useCallback((slug: string, block: number) => {
    if (frameApi.current?.focus(slug, block)) return;
    pendingFocus.current = { slug, block };
    setShown(null);
    setPage(slug);
  }, []);
  const registerFrame = useCallback((a: { focus: (slug: string, block: number) => boolean } | null) => {
    frameApi.current = a;
  }, []);
  const takeFocus = useCallback((slug: string) => {
    const want = pendingFocus.current;
    if (!want || want.slug !== slug) return null;
    pendingFocus.current = null;
    return want.block;
  }, []);
  /** Swaps the whole content for nextviewAI's version (the chat, and the suggestions in Særpræg). */
  const replaceContent = useCallback(
    (next: SiteContent) =>
      edit((d) => {
        for (const k of Object.keys(d)) delete (d as Record<string, unknown>)[k];
        Object.assign(d, next);
      }),
    [edit]
  );
  const replaceRef = useRef(replaceContent);
  useEffect(() => {
    replaceRef.current = replaceContent;
  }, [replaceContent]);
  const editStrategy = useCallback(
    (fn: (s: Strategy) => void) => {
      setStrategy((s) => {
        const next = structuredClone(s);
        fn(next);
        return next;
      });
      schedule("strategy");
    },
    [schedule]
  );

  // Retry a failed save, and save what's left when the tab is hidden; warn before leaving with something unsaved.
  useEffect(() => {
    const retry = setInterval(() => {
      if (dirty.current.content || dirty.current.strategy) void flush();
    }, 15_000);
    const hide = () => document.visibilityState === "hidden" && void flush();
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current.content || dirty.current.strategy) e.preventDefault();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => {
      clearInterval(retry);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", leave);
    };
  }, [flush]);

  // Work from this computer that never reached Arpo (closed too soon, no connection) is offered back.
  const [offer, setOffer] = useState<{ at: string; content: SiteContent } | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(localKey);
      if (!raw) return;
      const local = JSON.parse(raw) as { at: string; content: SiteContent };
      const serverAt = draft?.at ?? latest.at;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser's storage after loading
      if (local.at > serverAt && JSON.stringify(local.content) !== JSON.stringify(initial)) setOffer(local);
      else localStorage.removeItem(localKey);
    } catch {}
    // Only when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Arpo's own menu folded away for a bigger editor (remembered on this computer) ----
  const wide = useSyncExternalStore(
    (cb) => (window.addEventListener(WIDE, cb), () => window.removeEventListener(WIDE, cb)),
    () => {
      try {
        return localStorage.getItem(WIDE) !== "0";
      } catch {
        return true;
      }
    },
    () => false
  );
  const setWide = (on: boolean) => {
    try {
      localStorage.setItem(WIDE, on ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event(WIDE));
  };

  const approved = designApproved(design.rounds);
  /** The customer's review feedback nobody has answered yet (the menu's badge). */
  const newFeedback = review.feedback.filter((f) => f.status === "ny").length;
  /** The customer's corrections from /kunde nobody has answered yet. */
  const newEdits = edits.filter((e) => e.status === "ny").length;
  const liveInfo = useMemo(() => ({ liveVersion: site.liveVersion, latest: latest.number, hasDraft, own: site.own, designApproved: approved, siteApproved: Boolean(review.approvedAny) }), [site.liveVersion, latest.number, hasDraft, site.own, approved, review.approvedAny]);
  const flow = useMemo(() => flowOf(content, strategy, liveInfo), [content, strategy, liveInfo]);
  const [allSteps, setAllSteps] = useState(false);

  /** Per block on a page: how many of its visitors saw it (%), from the live site - only while the page's blocks are as they are live. */
  const seenOf = useCallback(
    (slug: string): number[] | null => {
      const live = results?.pages.find((p) => p.slug === slug);
      const now = content.pages.find((p) => p.slug === slug);
      if (!live || !now || live.views < 20 || live.blocks.join() !== now.blocks.map((b) => b.type).join()) return null;
      return live.seen.map((n) => Math.round((n / live.views) * 100));
    },
    [results, content.pages]
  );

  const go: Go = (stage, at) => {
    setTab(stage as Tab);
    if (at?.page !== undefined) setPage(at.page);
    if (at?.block !== undefined) setOpenBlock(at.block);
    // Show the block in the preview too (on its page, once loaded), so it's clear what is meant.
    if (at?.page !== undefined && at.block !== undefined) focus(at.page, at.block);
    setAsk(at?.ask ?? "");
    setPane("stage");
  };

  async function saveVersion(): Promise<number | null> {
    await flush();
    const res = await saveSiteVersion(site.id, JSON.stringify(latestRef.current.content), note.trim() || "Gemt fra Website-builder");
    if (!res.ok) {
      setMsg({ ok: false, text: res.issues?.length ? `${res.error} ${res.issues.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join("; ")}` : res.error });
      return null;
    }
    try {
      localStorage.removeItem(localKey);
    } catch {}
    setNote("");
    return res.number;
  }

  async function publish(n: number | "draft") {
    setPublishing(true);
    setMsg(null);
    try {
      const number = n === "draft" ? (hasDraft ? await saveVersion() : latest.number) : n;
      if (!number) return;
      const send = (anyway: boolean) => fetch(`/api/sites/${site.id}/udgiv`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: number, anyway }) });
      let res = await send(false);
      let body = (await res.json().catch(() => null)) as { url?: string; error?: string; mobileCheck?: boolean } | null;
      // The mobile check found red: shown under Udgiv - publishing anyway is a choice, with the admin's name kept.
      if (!res.ok && body?.mobileCheck) {
        router.refresh();
        if (!confirm(`${body.error}\n\nRet det helst først. Udgiv alligevel?`)) throw new Error(body.error ?? "Mobiltjekket fandt fejl.");
        res = await send(true);
        body = (await res.json().catch(() => null)) as typeof body;
      }
      if (!res.ok) throw new Error(body?.error ?? "Udgivelsen fejlede.");
      setMsg({ ok: true, text: `Version ${number} er udgivet.` });
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Udgivelsen fejlede." });
    } finally {
      setPublishing(false);
    }
  }

  const src = `/api/sites/${site.id}/${shown ? `v/${shown}` : "kladde"}${page ? `/${page}` : ""}`;
  const status =
    saved.state === "saving" ? "Gemmer…" : saved.state === "waiting" ? "Ændringer gemmes om lidt" : saved.state === "failed" ? "Kunne ikke gemme - prøver igen" : hasDraft && saved.at
            ? `Kladde gemt ${clock(saved.at)}${draft?.by && saved.at === draft.at ? ` af ${draft.by}` : ""}`
            : saved.at && saved.at !== draft?.at
              ? `Gemt ${clock(saved.at)}, version ${latest.number} er den nyeste`
              : `Version ${latest.number} ${when(latest.at)}`;
  const open = (t: Tab) => (setTab(t), setPane("stage"));
  // From Annoncer: a campaign's landing page opened in Indhold, to edit it there.
  const openPage = (slug: string) => {
    setAdsFull(false);
    setPage(slug);
    setOpenBlock(null);
    setTab("indhold");
    setPane("stage");
  };
  const stageName = tab === "ai" ? "nextviewAI" : tab === "sprog" ? "Sprog" : tab === "resultater" ? "Resultater" : tab === "henvendelser" ? "Henvendelser" : tab === "tilvalg" ? "Tilvalg" : tab === "overvaagning" ? "SEO-overvågning" : tab === "rapport" ? "Månedsrapport" : tab === "annoncer" ? "Annoncer" : STAGE_LABEL[tab];

  return (
    <MediaContext.Provider value={media}>
      {wide && <style>{`.arpo-sidebar,.arpo-topbar{display:none!important}.arpo-main{padding-top:12px!important}`}</style>}
      <div
        className={`-mx-4 -mb-4 flex ${wide ? "h-[calc(100vh-1.5rem)]" : "h-[calc(100vh-6rem)]"} max-md:h-[calc(100dvh-97px)] flex-col overflow-hidden rounded-t-2xl bg-[#f5f5f7] text-[#1d1d1f] sm:-mx-6 sm:-mb-6 lg:-mx-8 lg:-mb-8`}
        style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif' }}
      >
        {/* Top bar */}
        <div className="flex items-center gap-2 border-b border-black/[.06] bg-white/80 px-3 py-2 backdrop-blur-xl md:gap-3 md:px-5 md:py-3">
          <button type="button" onClick={() => setWide(!wide)} title={wide ? "Vis Arpo-menuen" : "Skjul Arpo-menuen"} aria-label={wide ? "Vis Arpo-menuen" : "Skjul Arpo-menuen"} className="hidden rounded-lg p-1.5 text-[#6e6e73] hover:bg-black/[.05] hover:text-[#1d1d1f] md:block">
            <Icon d={ICONS.sidebar} />
          </button>
          <Link href="/arpo/hjemmesider" className="flex items-center gap-1 text-[15px] text-[#0071e3] hover:opacity-80">
            <Icon d={ICONS.back} className="h-4 w-4" />
            <span className="hidden sm:inline">Hjemmesider</span>
          </Link>
          <div className="mx-auto min-w-0 text-center">
            <h1 className="truncate text-[15px] font-semibold tracking-tight">{content.business?.name || site.name}</h1>
            <p className={`truncate text-[12px] ${saved.state === "failed" ? "text-[#ff3b30]" : "text-[#8e8e93]"}`}>{status}</p>
          </div>
          <div className="flex items-center gap-2">
            {msg && <span className={`hidden max-w-[320px] truncate text-[13px] lg:inline ${msg.ok ? "text-[#248a3d]" : "text-[#ff3b30]"}`} title={msg.text}>{msg.ok ? "✓ " : ""}{msg.text}</span>}
            {hasDraft && (
              <button type="button" disabled={pending} onClick={() => start(async () => {
                const n = await saveVersion();
                if (n) { setMsg({ ok: true, text: `Gemt som version ${n}.` }); router.refresh(); }
              })} className="hidden whitespace-nowrap rounded-full bg-[#f2f2f7] px-3.5 py-1.5 text-[13px] font-medium hover:bg-[#e9e9eb] disabled:opacity-50 sm:block">
                {pending ? "Gemmer…" : "Gem version"}
              </button>
            )}
            <button
              type="button"
              disabled={!canPublish || publishing || flow.red > 0 || flow.seoRed > 0 || (!hasDraft && site.liveVersion === latest.number)}
              onClick={() => publish("draft")}
              title={!canPublish ? "Cloudflare er ikke sat op" : flow.red > 0 ? "Særpræg-tjekket har røde punkter" : flow.seoRed > 0 ? "SEO-tjekket har røde punkter" : undefined}
              className="whitespace-nowrap rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-[13px] font-semibold text-white hover:bg-black disabled:opacity-40"
            >
              {publishing ? "Udgiver…" : hasDraft ? "Gem og udgiv" : "Udgiv"}
            </button>
          </div>
        </div>

        {offer && (
          <div className="flex flex-wrap items-center justify-center gap-3 border-b border-[#ff9500]/30 bg-[#fff6e5] px-4 py-2 text-[13px] text-[#8a5300]">
            <span>Der er ændringer på denne computer, som ikke nåede at blive gemt (fra {when(offer.at)}).</span>
            <button type="button" className="rounded-full bg-[#ff9500] px-3 py-1 font-semibold text-white" onClick={() => {
              const back = offer.content;
              edit((d) => {
                for (const k of Object.keys(d)) delete d[k];
                Object.assign(d, back);
              });
              setOffer(null);
            }}>
              Fortsæt med dem
            </button>
            <button type="button" className="rounded-full px-3 py-1 font-medium hover:bg-black/5" onClick={() => { try { localStorage.removeItem(localKey); } catch {} setOffer(null); }}>
              Kassér
            </button>
          </div>
        )}

        {/* Phones: one pane at a time */}
        <div className="flex gap-1 border-b border-black/[.06] bg-white/70 p-1.5 md:hidden">
          {([["nav", "Trin"], ["stage", stageName ?? ""], ["preview", "Se siden"]] as const).map(([p, t]) => (
            <button key={p} type="button" onClick={() => setPane(p)} className={`flex-1 rounded-lg px-2 py-1 text-[13px] font-medium ${pane === p ? "bg-[#0071e3] text-white" : "text-[#1d1d1f]/70"}`}>
              {t}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1">
          {/* The flow */}
          <nav className={`${pane === "nav" ? "flex" : "hidden md:flex"} min-h-0 w-full flex-none flex-col gap-0.5 overflow-y-auto p-3 md:w-[236px]`}>
            <StudioSearch
              c={content}
              own={site.own}
              onPick={(h) => {
                if (h.page !== undefined) setPage(h.page);
                if (h.tab === "indhold") setOpenBlock(h.block ?? null);
                setTab(h.tab);
                setPane("stage");
              }}
            />
            <button type="button" onClick={() => (setTab("ai"), setPane("stage"))} className={`mb-2 flex items-center gap-2.5 rounded-[9px] px-2 py-[6px] text-left text-[14px] ${tab === "ai" ? "bg-white font-medium shadow-[0_1px_3px_rgba(0,0,0,.08)]" : "text-[#1d1d1f]/80 hover:bg-black/[.04]"}`}>
              <span className="flex h-[24px] w-[24px] flex-none items-center justify-center rounded-[7px] bg-gradient-to-br from-[#d97757] to-[#b4532f] text-white">
                <svg viewBox="0 0 24 24" className="h-[14px] w-[14px]" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.1 6.4 6.4 2.1-6.4 2.1L12 19.5l-2.1-6.4L3.5 11l6.4-2.1z" /></svg>
              </span>
              <span className="flex-1">nextviewAI</span>
            </button>
            <Progress flow={flow} live={site.liveVersion !== null} open={allSteps} setOpen={setAllSteps} tab={tab} go={(s) => (setTab(s), setPane("stage"))} />
            {/* The seven steps in the order a site is made; once it is live, Forbedr (the work now) comes first. */}
            {(site.liveVersion !== null ? (["forbedr", "ide", "udkast", "indhold", "tjek", "kunden", "udgiv"] as const) : (["ide", "udkast", "indhold", "tjek", "kunden", "udgiv", "forbedr"] as const)).map((g) => (
              <div key={g} className="contents">
                <div className="mt-3 flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8e8e93]">
                  <span>{STEPS.findIndex((x) => x.key === g) + 1}.</span>
                  <span>{STEPS.find((x) => x.key === g)!.name}</span>
                  {g === "forbedr" && site.liveVersion !== null && <span className="font-medium normal-case tracking-normal text-[#34c759]">siden er live</span>}
                </div>
                {g === "ide" && (
                  <>
                    {!site.own && <NavItem icon="opstart" name={STAGE_LABEL.opstart} on={tab === "opstart"} done={flow.done.opstart} onClick={() => open("opstart")} />}
                    <NavItem icon="strategi" name={STAGE_LABEL.strategi} on={tab === "strategi"} done={flow.done.strategi} onClick={() => open("strategi")} />
                    {!site.own && <NavItem icon="tilvalg" name="Tilvalg" on={tab === "tilvalg"} aside={site.features.length > 0 ? String(site.features.length) : undefined} onClick={() => open("tilvalg")} />}
                  </>
                )}
                {g === "udkast" && (
                  <>
                    <NavItem icon="design" name={STAGE_LABEL.design} on={tab === "design"} done={flow.done.design} onClick={() => open("design")} />
                    <NavItem icon="struktur" name={STAGE_LABEL.struktur} on={tab === "struktur"} done={flow.done.struktur} onClick={() => open("struktur")} />
                  </>
                )}
                {g === "indhold" && (
                  <>
                    <NavItem icon="indhold" name={STAGE_LABEL.indhold} on={tab === "indhold"} done={flow.done.indhold} badge={newEdits ? { n: newEdits, c: "#0071e3" } : null} onClick={() => open("indhold")} />
                    <NavItem icon="sprog" name="Sprog" on={tab === "sprog"} aside={(content.languages?.length ?? 0) > 0 ? content.languages!.join(" ").toUpperCase() : undefined} onClick={() => open("sprog")} />
                  </>
                )}
                {g === "tjek" && (
                  <NavItem
                    icon="saerpraeg"
                    name={STAGE_LABEL.saerpraeg}
                    on={tab === "saerpraeg"}
                    done={flow.done.saerpraeg}
                    badge={flow.red + flow.seoRed ? { n: flow.red + flow.seoRed, c: "#ff3b30" } : flow.yellow ? { n: flow.yellow, c: "#ff9500" } : null}
                    onClick={() => open("saerpraeg")}
                  />
                )}
                {g === "kunden" && <NavItem icon="gennemsyn" name={site.own ? "Midlertidigt link" : STAGE_LABEL.gennemsyn} on={tab === "gennemsyn"} done={!site.own && flow.done.gennemsyn} badge={newFeedback ? { n: newFeedback, c: "#0071e3" } : null} onClick={() => open("gennemsyn")} />}
                {g === "udgiv" && (
                  <>
                    <NavItem icon="seo" name={STAGE_LABEL.seo} on={tab === "seo"} done={flow.done.seo} onClick={() => open("seo")} />
                    <NavItem icon="udgiv" name={STAGE_LABEL.udgiv} on={tab === "udgiv"} done={flow.done.udgiv} onClick={() => open("udgiv")} />
                    <NavItem icon="lancering" name={STAGE_LABEL.lancering} on={tab === "lancering"} done={flow.done.lancering} onClick={() => open("lancering")} />
                  </>
                )}
                {g === "forbedr" && (
                  <>
                    <NavItem icon="overvaagning" name="SEO-overvågning" on={tab === "overvaagning"} badge={newCards > 0 ? { n: newCards, c: "#0071e3" } : null} onClick={() => open("overvaagning")} />
                    <NavItem icon="resultater" name="Resultater" on={tab === "resultater"} badge={results && results.insights.some((x) => x.level === "warn") ? { n: results.insights.filter((x) => x.level === "warn").length, c: "#ff9500" } : null} onClick={() => open("resultater")} />
                    <NavItem icon="henvendelser" name="Henvendelser" on={tab === "henvendelser"} badge={leads.some((l) => l.status === "NEW") ? { n: leads.filter((l) => l.status === "NEW").length, c: "#0071e3" } : null} onClick={() => open("henvendelser")} />
                    <NavItem icon="rapport" name="Månedsrapport" on={tab === "rapport"} badge={reports.some((r) => r.status === "kladde") ? { n: reports.filter((r) => r.status === "kladde").length, c: "#ff9500" } : null} onClick={() => open("rapport")} />
                    <NavItem icon="annoncer" name="Annoncer" on={tab === "annoncer"} aside={strategy.campaigns.length > 0 ? String(strategy.campaigns.length) : undefined} onClick={() => open("annoncer")} />
                  </>
                )}
              </div>
            ))}
            <div className="mt-3 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8e8e93]">Hjælp</div>
            <Link href="/arpo/hjemmesider/drejebog" target="_blank" className="flex items-center gap-2.5 rounded-[9px] px-2 py-[6px] text-[14px] text-[#1d1d1f]/80 hover:bg-black/[.04]">
              <span className="flex h-[24px] w-[24px] flex-none items-center justify-center rounded-[7px] bg-white text-[#6e6e73] ring-1 ring-black/[.06]">
                <Icon d={ICONS.drejebog} className="h-[14px] w-[14px]" />
              </span>
              Drejebog mod AI-look
            </Link>
          </nav>

          {/* The stage */}
          <div className={`${pane === "stage" ? "flex" : "hidden md:flex"} min-h-0 w-full flex-none flex-col md:w-[420px]`}>
            <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-24 pt-3">
              <h2 className="px-1 text-[22px] font-semibold tracking-tight">{stageName}</h2>
              {isStage(tab) && flow.current !== "live" && <NextStep stage={tab} todo={stageTodo(tab, content, strategy, liveInfo, flow)} flow={flow} go={(s) => (setTab(s), setPane("stage"))} />}
              {ownPatch && !strategy.skippedPatches.includes(ownPatch.tag) && (
                <div className="mb-4 rounded-2xl bg-[#0071e3]/10 p-4 text-[14px] text-[#1d1d1f]">
                  <div className="font-semibold">{ownPatch.title} er klar fra udviklingen</div>
                  <p className="mt-0.5 text-[13px] text-[#3a3a3c]">Rettelserne lægges oven på siden, som den er nu, så alt det, I har skrevet her, bliver. Det gemmes som en ny version, og den nuværende kan altid hentes frem igen under Udgivelse.</p>
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[13px] text-[#3a3a3c]">
                    {ownPatch.changes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  <button type="button" disabled={pending} className="mt-2.5 rounded-full bg-[#0071e3] px-3.5 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50" onClick={() => start(async () => {
                    await flush();
                    const res = await applyOwnPatch(site.id, ownPatch.tag);
                    if (!res.ok) return setMsg({ ok: false, text: res.issues?.length ? `${res.error} ${res.issues[0].path}: ${res.issues[0].message}` : res.error });
                    if (timer.current) clearTimeout(timer.current);
                    dirty.current.content = false;
                    try { localStorage.removeItem(localKey); } catch {}
                    window.location.reload();
                  })}>
                    {pending ? "Lægger på…" : "Læg rettelserne på"}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    className="ml-2 mt-2.5 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#0071e3] ring-1 ring-black/[.06] disabled:opacity-50"
                    onClick={() => {
                      if (!confirm(`Spring "${ownPatch.title}" over? Siden bliver, som den er, og rettelsen tilbydes ikke igen.`)) return;
                      editStrategy((d) => void (d.skippedPatches = [...new Set([...(d.skippedPatches ?? []), ownPatch.tag])]));
                    }}
                  >
                    Spring over
                  </button>
                  <p className="mt-2 text-[12px] text-[#6e6e73]">Billeder og film, I selv har lagt op, bliver altid, hvor I har sat dem.</p>
                </div>
              )}
              {newFile && (
                <div className="mb-4 rounded-2xl bg-[#0071e3]/10 p-4 text-[14px] text-[#1d1d1f]">
                  <div className="font-semibold">Der er en ny udgave af siden fra udviklingen ({newFile.pages} sider)</div>
                  <p className="mt-0.5 text-[13px] text-[#3a3a3c]">Den bliver gemt som en ny version, så I kan rette i den herfra. {hasDraft ? "Kladden med jeres seneste ændringer bliver erstattet." : "Den nuværende version kan altid hentes frem igen under Udgivelse."}</p>
                  <button type="button" disabled={pending} className="mt-2.5 rounded-full bg-[#0071e3] px-3.5 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50" onClick={() => start(async () => {
                    if (hasDraft && !confirm("Kladden bliver erstattet af den nye udgave. Fortsæt?")) return;
                    const res = await importOwnSiteFile(site.id);
                    if (!res.ok) return setMsg({ ok: false, text: res.error });
                    if (timer.current) clearTimeout(timer.current);
                    dirty.current.content = false;
                    try { localStorage.removeItem(localKey); } catch {}
                    window.location.reload();
                  })}>
                    {pending ? "Henter…" : "Hent den ind"}
                  </button>
                </div>
              )}
              {tab === "opstart" && <OnboardingStage s={strategy} set={editStrategy} c={content} edit={edit} profiles={profiles} done={flow.done} liveAt={site.liveAt} designApprovedBy={design.rounds.find((r) => r.kind === "udkast" && r.answer === "godkendt")?.answeredByName ?? (approved ? "kunden" : null)} />}
              {tab === "strategi" && <StrategyStage s={strategy} set={editStrategy} domain={content.domain} />}
              {tab === "struktur" && <StructureStage c={content} edit={edit} onPage={(slug) => (setPage(slug), setOpenBlock(null), setTab("indhold"))} />}
              {tab === "design" && (
                <Choice
                  value={site.own && designPart === "kunden" ? "stil" : designPart}
                  options={[...(site.own ? [] : [["kunden", `Med kunden${design.notes.some((n) => n.status === "ny") ? ` (${design.notes.filter((n) => n.status === "ny").length})` : ""}`] as const]), ["inspiration", "Inspiration"] as const, ["stil", "Retninger og stil"] as const]}
                  onChange={setDesignPart}
                />
              )}
              {tab === "design" && !site.own && designPart === "kunden" && <DesignRounds siteId={site.id} c={content} edit={edit} s={strategy} set={editStrategy} data={design} flush={flush} />}
              {tab === "design" && designPart === "inspiration" && <InspirationStage siteId={site.id} c={content} edit={edit} s={strategy} set={editStrategy} initial={inspirations} />}
              {tab === "design" && (designPart === "stil" || (site.own && designPart === "kunden")) && <DesignStage siteId={site.id} c={content} edit={edit} brand={strategy.brandColors} flush={flush} />}
              {tab === "indhold" && <CustomerEdits siteId={site.id} c={content} edit={edit} initial={edits} />}
              {tab === "indhold" && <ContentStage c={content} edit={edit} page={page} setPage={setPage} openBlock={openBlock} setOpenBlock={setOpenBlock} seenOf={seenOf} ask={ask} ai={ai} focus={focus} findings={flow.findings} />}
              {tab === "seo" && <SeoStage siteId={site.id} c={content} edit={edit} s={strategy} findings={flow.seo} liveUrl={site.liveUrl} toCheck={() => open("saerpraeg")} />}
              {tab === "saerpraeg" && <PrelaunchPanel siteId={site.id} c={content} s={strategy} edit={edit} go={go} flush={flush} ai={ai} />}
              {tab === "saerpraeg" && <SeoCheck findings={flow.seo} c={content} s={strategy} edit={edit} go={go} ai={ai} />}
              {tab === "saerpraeg" && <SpeedCheck siteId={site.id} published={Boolean(site.liveUrl)} hasDraft={liveInfo.hasDraft || liveInfo.latest !== site.liveVersion} />}
              {tab === "saerpraeg" && <h3 className="px-1 pt-4 text-[13px] font-semibold uppercase tracking-wide text-[#6e6e73]">Særpræg og regler</h3>}
              {tab === "saerpraeg" && (
                <QualityStage
                  findings={flow.findings}
                  show={(pg, bl) => {
                    focus(pg, bl);
                    // On a phone the preview is its own view.
                    if (typeof window !== "undefined" && window.innerWidth < 768) setPane("preview");
                  }}
                  s={strategy}
                  set={editStrategy}
                  go={go}
                  edit={edit}
                  contract={contract}
                  checking={checking}
                  ai={ai}
                  onContract={async () => {
                    setChecking(true);
                    const res = await checkSiteContent(JSON.stringify(content)).catch(() => null);
                    setChecking(false);
                    setContract(res?.ok ? res.issues : [{ path: "", message: res && !res.ok ? res.error : "Kunne ikke tjekke." }]);
                  }}
                />
              )}
              {tab === "gennemsyn" && (site.own ? <OwnSharePanel /> : <ReviewStage siteId={site.id} c={content} edit={edit} go={go} data={review} latest={latest.number} hasDraft={hasDraft} />)}
              {tab === "udgiv" && (
                <PublishStage
                  site={site}
                  mobileCheck={mobileCheck}
                  uptime={uptime}
                  launched={Boolean(strategy.onboarding.launch.dns)}
                  domain={content.domain}
                  versions={versions}
                  hasDraft={hasDraft}
                  red={flow.red + flow.seoRed}
                  canPublish={canPublish}
                  publishing={publishing}
                  pending={pending}
                  note={note}
                  setNote={setNote}
                  shown={shown}
                  onShow={(n) => (setShown(n), setPane("preview"))}
                  onSave={() => start(async () => {
                    const n = await saveVersion();
                    if (n) { setMsg({ ok: true, text: `Gemt som version ${n}.` }); router.refresh(); }
                  })}
                  onPublish={publish}
                  onRestore={(n) => start(async () => {
                    const res = await restoreSiteVersion(site.id, n);
                    if (!res.ok) return setMsg({ ok: false, text: res.error });
                    try { localStorage.removeItem(localKey); } catch {}
                    setMsg({ ok: true, text: `Version ${n} er hentet frem som version ${res.number}.` });
                    router.refresh();
                  })}
                  onDiscard={() => start(async () => {
                    if (!confirm("Kassér kladden? Ændringerne siden sidste version forsvinder.")) return;
                    if (timer.current) clearTimeout(timer.current);
                    dirty.current.content = false;
                    await discardSiteDraft(site.id);
                    try { localStorage.removeItem(localKey); } catch {}
                    router.refresh();
                  })}
                />
              )}
              {tab === "lancering" && <LaunchStage siteId={site.id} c={content} edit={edit} s={strategy} set={editStrategy} missing={missing} liveAt={site.liveAt} watch={launchWatch} report={launchReport} rankReady={rankReady} approval={review.approvedAny} own={site.own} />}
              {tab === "overvaagning" && <SeoWatch siteId={site.id} live={Boolean(site.liveVersion)} c={content} edit={edit} s={strategy} set={editStrategy} initial={watch} go={go} onNew={setNewCards} />}
              {tab === "annoncer" && (
                <>
                  <div className="mb-3">
                    <Choice value={adsView} options={[["overblik", "Overblik"], ["kampagner", "Kampagner"]] as const} onChange={setAdsView} />
                  </div>
                  {adsView === "overblik" ? (
                    <AdOverview siteId={site.id} onPlan={() => setAdsView("kampagner")} />
                  ) : (
                    <>
                      <button type="button" className="mb-3 w-full rounded-xl bg-[#0071e3] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#0077ed]" onClick={() => setAdsFull(true)}>
                        Åbn annoncerne i fuld skærm
                      </button>
                      <AdsPanel siteId={site.id} helperOn={site.features.includes("hjaelper")} c={content} edit={edit} s={strategy} set={editStrategy} leads={leads} reload={reload} openPage={openPage} />
                    </>
                  )}
                  {adsFull && <AdsStudio siteId={site.id} helperOn={site.features.includes("hjaelper")} c={content} edit={edit} s={strategy} set={editStrategy} leads={leads} onClose={() => setAdsFull(false)} reload={reload} openPage={openPage} />}
                </>
              )}
              {tab === "ai" && (
                <SiteChat siteId={site.id} c={content} replace={replaceContent} />
              )}
              {tab === "sprog" && <LanguagesPanel siteId={site.id} c={content} edit={edit} />}
              {tab === "rapport" && <MonthlyReports siteId={site.id} live={Boolean(site.liveVersion)} reports={reports} reportMails={!site.own && site.hasDeal ? { on: site.reportMails } : null} domain={content.domain || "jeres hjemmeside"} />}
              {tab === "resultater" && <ResultsView r={results} leads={leads.length} live={Boolean(site.liveVersion)} goal={strategy.goal} go={go} openLeads={() => setTab("henvendelser")} />}
              {tab === "tilvalg" && (
                <FeaturesView
                  siteId={site.id}
                  features={site.features}
                  hasDeal={site.hasDeal}
                  mails={
                    <FamilyMailsPanel siteId={site.id} on={site.mail.on} mailFrom={site.mail.from} status={site.mail.status}>
                      <FamilyMailEditor siteId={site.id} texts={site.mail.texts} settings={site.mail.settings} as="team" sender={site.mail.sender} policyUrl={site.mail.policyUrl} />
                    </FamilyMailsPanel>
                  }
                />
              )}
              {tab === "henvendelser" && (
                <>
                  <p className="px-1 text-[13px] text-[#6e6e73]">
                    Beskeder fra sidens formularer, med status, noter og hvor de kom fra.{site.own ? " På vores egen side bliver de også til leads i Leadindbakken." : site.features.includes("crm") ? " Kunden ser og retter de samme i /kunde, under Henvendelser." : " Kunden ser kun beskederne under Statistik i /kunde. Status og noter får de med tilvalget Mini-CRM."}
                  </p>
                  {!site.own && site.hasDeal && <LeadMailsToggle siteId={site.id} on={site.leadMails} domain={content.domain || "jeres hjemmeside"} />}
                  <LeadKeepPanel siteId={site.id} initial={site.leadKeep} />
                  <Group>
                    <LeadBoard leads={leads} as="team" flow={site.features.includes("efterskole") ? "efterskole" : "standard"} visits={site.features.includes("besoeg") ? { host: site.mail.settings.host } : undefined} />
                  </Group>
                </>
              )}
            </div>
          </div>

          {/* The site */}
          <div className={`${pane === "preview" ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-1 flex-col border-l border-black/[.06] bg-[#e9e9ee]`}>
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <div className="w-[170px]">
                <Choice value={device} options={[["computer", "Computer"], ["mobil", "Mobil"]] as const} onChange={setDevice} />
              </div>
              <select value={page} onChange={(e) => setPage(e.target.value)} aria-label="Side" className="min-w-0 rounded-[9px] bg-white px-2.5 py-1.5 text-[13px] ring-1 ring-black/[.06]">
                {content.pages.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {pageLabel(p)}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-[13px] text-[#1d1d1f]" title="Peg på en blok for at se den, klik for at rette den, dobbeltklik på en tekst for at skrive i den">
                <input type="checkbox" checked={pick} onChange={(e) => setPick(e.target.checked)} /> Klik og ret
              </label>
              {shown ? (
                <span className="flex items-center gap-1.5 rounded-full bg-[#ff9500]/15 px-2.5 py-1 text-[12px] font-medium text-[#8a5300]">
                  Viser version {shown}
                  <button type="button" className="underline" onClick={() => setShown(null)}>
                    Tilbage til kladden
                  </button>
                </span>
              ) : (
                <span className="text-[12px] text-[#8e8e93]">Sådan bliver den</span>
              )}
              <a href={src} target="_blank" rel="noopener" className="ml-auto flex items-center gap-1 text-[13px] text-[#0071e3] hover:underline">
                Åbn <Icon d={ICONS.external} className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="relative min-h-0 flex-1 px-3 pb-3">
              {suggestion && (
                <div className="absolute inset-x-6 top-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl bg-[#1d1d1f]/90 px-4 py-2.5 text-white shadow-lg backdrop-blur">
                  <span className="text-[13px] font-semibold">Forslag fra nextviewAI</span>
                  <span className="text-[12px] text-white/70">Vist her, ikke gemt. Skriv en kommentar i panelet for at rette det.</span>
                  <span className="ml-auto flex gap-2">
                    <button type="button" className="rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium hover:bg-white/25" onClick={() => setPane("stage")}>
                      Ret forslaget
                    </button>
                    <button type="button" className="rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium hover:bg-white/25" onClick={() => suggestion.reject()}>
                      Afvis
                    </button>
                    <button type="button" className="rounded-full bg-[#0071e3] px-3 py-1 text-[13px] font-semibold hover:bg-[#0077ed]" onClick={() => suggestion.approve()}>
                      Godkend
                    </button>
                  </span>
                </div>
              )}
              <Frame
                key={`${device}`}
                src={src}
                reload={reload}
                device={device}
                siteId={site.id}
                pick={pick && !shown}
                content={content}
                override={suggestion?.content ?? null}
                register={registerFrame}
                takeFocus={takeFocus}
                onPick={(slug, block) => {
                  setPage(slug);
                  go("indhold", { page: slug, block });
                }}
                onText={(slug, block, path, before, text) => edit((d) => {
                  const pg = d.pages.find((x) => x.slug === slug);
                  if (pg?.blocks[block]) setAt(pg.blocks[block], path, text);
                })}
              />
            </div>
          </div>
        </div>
      </div>
    </MediaContext.Provider>
  );
}

/**
 * The site in an iframe: a phone's width, or the desktop layout - at least 1280 px wide and scaled down to fit, and on a
 * wider screen as wide as the space there is (no empty band on the right). Reloads keep the scroll position.
 */
type FrameProps = {
  src: string;
  reload: number;
  device: "mobil" | "computer";
  siteId: string;
  pick: boolean;
  content: SiteContent;
  override: SiteContent | null;
  register: (api: { focus: (slug: string, block: number) => boolean } | null) => void;
  takeFocus: (slug: string) => number | null;
  onPick: (slug: string, block: number) => void;
  onText: (slug: string, block: number, path: (string | number)[], before: string, text: string) => void;
};

function Frame({ src, reload, device, siteId, pick, content, override, register, takeFocus, onPick, onText }: FrameProps) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // "Klik og ret" reads the newest of these when the visitor points, clicks or types - not when it was installed.
  const live = useRef({ pick, content, onPick, onText });
  useEffect(() => {
    live.current = { pick, content, onPick, onText };
  });
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    const f = frame.current;
    if (!f || !pick) return;
    return installPicker(f, {
      on: () => live.current.pick,
      label: (i) => {
        const slug = slugOfFrame(f, siteId);
        const b = live.current.content.pages.find((x) => x.slug === slug)?.blocks[i];
        return b ? `${i + 1}. ${blockLabel(b)}` : `Blok ${i + 1}`;
      },
      pick: (i) => {
        const slug = slugOfFrame(f, siteId);
        if (slug != null) live.current.onPick(slug, i);
      },
      edit: (i, _url, text) => {
        const slug = slugOfFrame(f, siteId);
        const b = live.current.content.pages.find((x) => x.slug === slug)?.blocks[i];
        if (slug == null || !b) return null;
        const leaf = textLeaves(b).find((l) => shownText(l.text) === text);
        if (!leaf) return null;
        return { save: (t: string) => live.current.onText(slug, i, leaf.path, leaf.text, t) };
      },
    });
  }, [pick, loads, siteId]);
  useEffect(() => {
    register({
      focus: (slug, block) => {
        const f = frame.current;
        if (!f || slugOfFrame(f, siteId) !== slug) return false;
        focusBlock(f, block);
        return true;
      },
    });
    return () => register(null);
  }, [register, siteId]);
  // nextviewAI's suggestion in the page, unsaved; the draft again when it is dropped or approved.
  const hadOverride = useRef(false);
  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    if (override) {
      hadOverride.current = true;
      void showInFrame(f, JSON.stringify(override), `/api/sites/${siteId}/forslag`);
    } else if (hadOverride.current) {
      hadOverride.current = false;
      void updateFrame(f);
    }
  }, [override, siteId, loads]);
  const [scale, setScale] = useState(0.5);
  const [width, setWidth] = useState(1280);
  const [height, setHeight] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      if (!el.clientWidth) return;
      const w = Math.max(1280, el.clientWidth);
      setWidth(w);
      setScale(el.clientWidth / w);
      setHeight(el.clientHeight);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A new draft was saved: only the blocks that changed are patched in the page, so it stays where it was scrolled to (live-preview.ts).
  useEffect(() => {
    if (!reload || !frame.current) return;
    void updateFrame(frame.current);
  }, [reload]);
  const loaded = () => {
    const f = frame.current;
    if (!f) return;
    void rememberFrame(f);
    setLoads((n) => n + 1);
    const slug = slugOfFrame(f, siteId);
    const want = slug == null ? null : takeFocus(slug);
    if (want != null) setTimeout(() => focusBlock(f, want), 300);
  };
  // The page may have loaded before this was listening.
  useEffect(() => {
    const f = frame.current;
    if (f?.contentDocument?.readyState === "complete") void rememberFrame(f);
  }, []);
  return (
    <div ref={box} className="relative h-full w-full overflow-hidden rounded-xl bg-white shadow-[0_1px_3px_rgba(0,0,0,.08)]">
      {device === "mobil" ? (
        <div className="flex h-full justify-center bg-[#e9e9ee]">
          <iframe ref={frame} src={src} onLoad={loaded} title="Forhåndsvisning på mobil" className="block h-full w-[390px] max-w-full bg-white" />
        </div>
      ) : (
        <iframe ref={frame} src={src} onLoad={loaded} title="Forhåndsvisning på computer" className="absolute left-0 top-0 block origin-top-left" style={{ width, height: height / scale, transform: `scale(${scale})` }} />
      )}
    </div>
  );
}

function PublishStage(props: {
  site: Props["site"];
  mobileCheck: MobileCheckView | null;
  uptime: UptimeView | null;
  launched: boolean;
  domain: string;
  versions: Version[];
  hasDraft: boolean;
  red: number;
  canPublish: boolean;
  publishing: boolean;
  pending: boolean;
  note: string;
  setNote: (s: string) => void;
  shown: number | null;
  onShow: (n: number) => void;
  onSave: () => void;
  onPublish: (n: number | "draft") => void;
  onRestore: (n: number) => void;
  onDiscard: () => void;
}) {
  const { site, versions, hasDraft, red, canPublish, publishing, pending, note, setNote, shown } = props;
  return (
    <>
      <Group title="Status">
        <p className="text-[15px]">
          {site.liveVersion ? (
            <>
              Version {site.liveVersion} er udgivet{site.liveAt ? ` ${when(site.liveAt)}` : ""}.{" "}
              {site.liveUrl && (
                <a href={site.liveUrl} target="_blank" rel="noopener" className="text-[#0071e3] hover:underline">
                  Se den udgivne
                </a>
              )}
            </>
          ) : (
            "Ikke udgivet endnu."
          )}
        </p>
        {!canPublish && <p className="text-[12px] text-[#8e8e93]">Udgivelse kræver Cloudflare-nøglen i Vercel (CLOUDFLARE_API_TOKEN og CLOUDFLARE_ACCOUNT_ID).</p>}
        {red > 0 && <p className="text-[13px] text-[#b3261e]">Særpræg- og SEO-tjekket har {red} røde punkter. De skal rettes, før siden kan udgives.</p>}
        {site.liveIndexable ? (
          <p className="text-[12px] text-[#8e8e93]">Åben for Google på {props.domain}. Cloudflare-adressen er lukket for Google, og ændrede sider meldes til IndexNow ved hver udgivelse.</p>
        ) : props.launched && site.liveVersion ? (
          <p className="text-[13px] text-[#b25000]">Domænet peger på den nye side, men den udgivne version er stadig lukket for Google. Udgiv igen for at åbne den.</p>
        ) : (
          <p className="text-[12px] text-[#8e8e93]">Udgives på Cloudflare med noindex, indtil kundens eget domæne peger på siden (flueben under Flytning og lancering). Udgiv derefter igen, så åbnes den for Google.</p>
        )}
      </Group>
      {props.uptime && <UptimePanel uptime={props.uptime} />}
      {props.uptime && <ConsentPanel siteId={site.id} />}
      <MobileCheckPanel siteId={site.id} check={props.mobileCheck} publishing={publishing} />
      {hasDraft && (
        <Group title="Kladden" hint="Kladden gemmes af sig selv. En version er et fast punkt, du kan udgive og vende tilbage til.">
          <input className={input} value={note} maxLength={300} placeholder="Hvad er ændret, og hvorfor?" onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={blueBtn} disabled={pending} onClick={props.onSave}>
              {pending ? "Gemmer…" : "Gem som version"}
            </button>
            <button type="button" className={smallBtn} disabled={!canPublish || publishing || red > 0} onClick={() => props.onPublish("draft")}>
              Gem og udgiv
            </button>
            <button type="button" className={`${smallBtn} ml-auto`} disabled={pending} onClick={props.onDiscard}>
              Kassér kladden
            </button>
          </div>
        </Group>
      )}
      <Group title="Versioner">
        <ul className="-my-1 divide-y divide-black/[.06]">
          {versions.map((v, i) => (
            <li key={v.number} className={`py-2.5 ${shown === v.number ? "bg-[#ff9500]/5" : ""}`}>
              <div className="flex items-center gap-2 text-[14px] font-medium">
                Version {v.number}
                {site.liveVersion === v.number && <span className="rounded-full bg-[#34c759]/15 px-2 py-0.5 text-[11px] font-semibold text-[#1e7a36]">Udgivet</span>}
                {i === 0 && !hasDraft && <span className="rounded-full bg-[#0071e3]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0071e3]">Arbejdes på</span>}
              </div>
              <div className="truncate text-[12px] text-[#8e8e93]">{[v.note, v.by, when(v.at)].filter(Boolean).join(", ")}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button type="button" className={smallBtn} onClick={() => props.onShow(v.number)}>
                  Vis
                </button>
                {site.liveVersion !== v.number && (
                  <button type="button" className={smallBtn} disabled={!canPublish || publishing} onClick={() => props.onPublish(v.number)}>
                    Udgiv
                  </button>
                )}
                {i > 0 && (
                  <button type="button" className={smallBtn} disabled={pending} onClick={() => props.onRestore(v.number)}>
                    Hent frem
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Group>
      {versions.length > 0 && (
        <Group title="Hent siden" hint="Den udgivne version (eller den nyeste) som ZIP: den færdige side, præcis som den er udgivet, og alt indhold i én fil. Med Astro-projekt følger motoren med, så siden kan bygges igen andre steder. Til kunden, der vil have sin side, eller til en kopi hos os.">
          <div className="flex flex-wrap gap-2">
            <a className={smallBtn} href={`/api/sites/${site.id}/udtraek`} download>
              Hent som ZIP
            </a>
            <a className={smallBtn} href={`/api/sites/${site.id}/udtraek?astro=1`} download>
              Med Astro-projekt
            </a>
          </div>
        </Group>
      )}
    </>
  );
}

const isStage = (t: string): t is FlowStage => STAGES.some(([s]) => s === t);

/** One line in the menu: an icon, the name, and a badge (something to look at), a quiet count or a check. */
function NavItem({ icon, name, on, done, badge, aside, onClick }: { icon: keyof typeof ICONS; name: string; on: boolean; done?: boolean; badge?: { n: number; c: string } | null; aside?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`flex items-center gap-2.5 rounded-[9px] px-2 py-[6px] text-left text-[14px] ${on ? "bg-white font-medium shadow-[0_1px_3px_rgba(0,0,0,.08)]" : "text-[#1d1d1f]/80 hover:bg-black/[.04]"}`}>
      <span className="flex h-[24px] w-[24px] flex-none items-center justify-center rounded-[7px] bg-white text-[#6e6e73] ring-1 ring-black/[.06]">
        <Icon d={ICONS[icon]} className="h-[14px] w-[14px]" />
      </span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {badge ? (
        <span className="rounded-full px-1.5 text-[11px] font-semibold text-white" style={{ background: badge.c }}>{badge.n}</span>
      ) : aside ? (
        <span className="text-[12px] tabular-nums text-[#8e8e93]">{aside}</span>
      ) : done ? (
        <span className="text-[#34c759]" title="Færdigt"><Icon d={ICONS.check} className="h-3.5 w-3.5" /></span>
      ) : null}
    </button>
  );
}

/** Where the site is in the ten steps, with the way on - and all the steps with their checks when opened. */
function Progress({ flow, live, open, setOpen, tab, go }: { flow: ReturnType<typeof flowOf>; live: boolean; open: boolean; setOpen: (v: boolean) => void; tab: Tab; go: (s: FlowStage) => void }) {
  const done = STAGES.filter(([s]) => flow.done[s]).length;
  const at = STAGES.findIndex(([s]) => s === flow.current);
  return (
    <div className="mb-1 rounded-xl bg-white p-2.5 shadow-[0_1px_3px_rgba(0,0,0,.06)]">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left text-[11px] font-semibold uppercase tracking-wider text-[#8e8e93]">
        Fremdrift
        <Icon d={open ? ICONS.up : ICONS.down} className="h-3.5 w-3.5" />
      </button>
      {flow.current === "live" ? (
        <div className="mt-1 text-[14px] font-medium text-[#1d1d1f]">Siden er live, og alle trin er klaret</div>
      ) : (
        <>
          <div className="mt-1 text-[14px] text-[#1d1d1f]">
            {live ? <>Siden er live. {done} af {STAGES.length} trin er klaret, næste: </> : <>Trin {at + 1} af {STAGES.length}: </>}
            <span className="font-medium">{STAGE_LABEL[flow.current]}</span>
          </div>
          {tab !== flow.current && (
            <button type="button" onClick={() => go(flow.current as FlowStage)} className="mt-1.5 rounded-full bg-[#0071e3] px-3 py-1 text-[12px] font-semibold text-white">
              Fortsæt
            </button>
          )}
        </>
      )}
      <div className="mt-2 flex gap-[3px]" aria-label={`${done} af ${STAGES.length} trin er klaret`}>
        {STAGES.map(([s]) => (
          <span key={s} className={`h-1 flex-1 rounded-full ${flow.done[s] ? "bg-[#34c759]" : s === flow.current ? "bg-[#0071e3]" : "bg-black/[.08]"}`} />
        ))}
      </div>
      {open && (
        <div className="mt-2 space-y-0.5">
          {STAGES.map(([s], i) => (
            <button key={s} type="button" onClick={() => go(s)} className={`flex w-full items-center gap-2 rounded-lg px-1 py-[3px] text-left text-[13px] ${tab === s ? "bg-black/[.05] font-medium" : "hover:bg-black/[.04]"}`}>
              <span className={`flex h-[20px] w-[20px] flex-none items-center justify-center rounded-full text-[11px] font-semibold ${flow.done[s] ? "bg-[#34c759] text-white" : flow.current === s ? "bg-[#0071e3] text-white" : "bg-white text-[#8e8e93] ring-1 ring-black/[.08]"}`}>
                {flow.done[s] ? <Icon d={ICONS.check} className="h-3 w-3" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate">{STAGE_LABEL[s]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** On top of a step: what is left before it is done, or the way to the next step when it is. */
function NextStep({ stage, todo, flow, go }: { stage: FlowStage; todo: string[]; flow: ReturnType<typeof flowOf>; go: (s: FlowStage) => void }) {
  const i = STAGES.findIndex(([s]) => s === stage);
  if (todo.length === 0)
    return flow.current === "live" || flow.current === stage ? null : (
      <div className="flex items-center gap-3 rounded-2xl bg-[#34c759]/10 px-4 py-3 text-[14px]">
        <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-[#34c759] text-white"><Icon d={ICONS.check} className="h-3.5 w-3.5" /></span>
        <span className="flex-1">Trinnet er klaret.</span>
        <button type="button" onClick={() => go(flow.current as FlowStage)} className="rounded-full bg-[#0071e3] px-3 py-1 text-[12px] font-semibold text-white">
          Videre til {STAGE_LABEL[flow.current as FlowStage]}
        </button>
      </div>
    );
  return (
    <div className="rounded-2xl bg-[#0071e3]/[.07] px-4 py-3 text-[14px]">
      <div className="text-[12px] font-semibold uppercase tracking-wider text-[#0071e3]">Trin {i + 1} af {STAGES.length}{flow.current === stage ? ", her er I nu" : ""}</div>
      <div className="mt-1 font-medium">Det mangler, før trinnet er klaret:</div>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-[#3a3a3c]">
        {todo.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}
