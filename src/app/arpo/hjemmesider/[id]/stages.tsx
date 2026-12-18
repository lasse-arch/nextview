"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { FONTS, pageLabel, type SiteContent, type SitePage, type SiteTheme } from "@/lib/sites/content";
import { contrast, PRESETS, themeFromBrand } from "@/lib/sites/design-presets";
import { blockLabel, findingKey, fromFindingKey, type Finding } from "@/lib/sites/distinct";
import { MAIN_ACTIONS, MANUAL_CHECKS, MODULES, type Strategy } from "@/lib/sites/strategy";
import { BlockForm, TEMPLATES } from "./block-form";
import { SiteLinksContext, siteLinksOf } from "./link-field";
import { ImageField, MediaContext } from "./media";
import { AiMemory, AskRemember } from "./ai-memory";
import { DesignImport } from "./design-import";
import { KodePanel, type KodeAsk } from "./kode-panel";
import { canSuggest, FixSuggest } from "./fix-suggest";
import { AltFix } from "./alt-fix";
import { keptProposal, ProposalBox, type FixAi } from "./proposal";
import { AllTexts } from "./all-texts";
import { KeywordPlanView } from "./keyword-plan";
import { fontLine, OwnFonts, ownFontCss, PremiumFonts } from "./own-fonts";
import { draftStrategy, suggestStrategy, writeSiteBlock, type StrategyDraft } from "@/lib/actions/site-ai";
import { suggestDirections } from "@/lib/actions/site-directions";
import { Area, blueBtn, Choice, Field, Fold, Group, IconBtn, ICONS, input, Lines, smallBtn, Toggle } from "./ui";

/* The Website-builder's stages, in the flow's order: strategy, structure, design, content, særpræg. */

export type Edit = (fn: (d: SiteContent) => void) => void;
export type EditStrategy = (fn: (s: Strategy) => void) => void;
export type Go = (stage: string, at?: { page?: string; block?: number; ask?: string }) => void;

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** The font files the engine has, for the direction cards (served by /api/sites/filer). */
export const FONT_CSS = FONTS.map((f) => `@font-face{font-family:"nv ${f}";font-weight:100 900;font-display:swap;src:url(/api/sites/filer/fonts/${f.toLowerCase().replace(/\s+/g, "-")}-latin.woff2) format("woff2")}`).join("");

/* ---------- 1. Strategy ---------- */

export function StrategyStage({ s, set, domain = "" }: { s: Strategy; set: EditStrategy; domain?: string }) {
  return (
    <>
      <Intro>Først hvad siden skal kunne - ikke hvordan den ser ud. Det, der står her, holder særpræg-tjekket siden op imod: det, den besøgende skal gøre, skal kunne lade sig gøre, det særlige skal stå på forsiden, og de fravalgte ord må ikke bruges.</Intro>
      <DraftWithAi s={s} set={set} />
      <FromWebsite s={s} set={set} domain={domain} />
      <Group title="Formål">
        <Field title="Hvad skal siden opnå for kunden?" hint="Gerne målbart: &quot;10 fremvisninger om måneden&quot;, &quot;færre opkald om åbningstider&quot;.">
          <Area value={s.goal} onChange={(v) => set((d) => void (d.goal = v))} />
        </Field>
        <Field title="Hvem er den til, og hvad leder de efter?">
          <Area value={s.audience} onChange={(v) => set((d) => void (d.audience = v))} />
        </Field>
      </Group>
      <Group title="Hvad skal den besøgende helst gøre?" hint="Med jeres egne ord - det behøver ikke være en knap. Fx &quot;komme forbi og spise&quot;, &quot;se touren og ringe&quot; eller &quot;få lyst til at søge ind&quot;.">
        <Area value={s.visitorAction} onChange={(v) => set((d) => void (d.visitorAction = v))} rows={2} />
        <Field title="Hurtigvalg (valgfrit)" hint="Vælger I ringe, skrive eller tilmelde sig, ser tjekket efter det på siden. Tryk igen for at fjerne valget.">
          <div className="flex flex-wrap gap-1.5">
            {MAIN_ACTIONS.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={s.mainAction === k} className={`rounded-full px-3 py-1 text-[13px] font-medium ${s.mainAction === k ? "bg-[#0a84ff] text-white" : "bg-[#f2f2f7] text-[#1d1d1f] hover:bg-[#e9e9eb]"}`} onClick={() => set((d) => void (d.mainAction = d.mainAction === k ? "" : k))}>
                {label}
              </button>
            ))}
          </div>
        </Field>
        <Field title="Detaljer" hint="Telefonnummeret, bookingsiden eller hvad knappen skal sige.">
          <input className={input} value={s.mainActionNote} onChange={(e) => set((d) => void (d.mainActionNote = e.target.value))} />
        </Field>
      </Group>
      <Group title="Det særlige">
        <Field title="Hvad gør dem anderledes? (én pr. linje)" hint="Sande, konkrete ting: &quot;Eget værksted i Hobro siden 1987&quot; - ikke &quot;kvalitet og service&quot;.">
          <Lines value={s.special} onChange={(v) => set((d) => void (d.special = v))} />
        </Field>
        <Field title="Beviser" hint="Kunder, tal, priser, anmeldelser, certificeringer.">
          <Area value={s.proof} onChange={(v) => set((d) => void (d.proof = v))} />
        </Field>
      </Group>
      <Group title="Stemme og grænser">
        <Field title="Hvordan taler de?" hint="Ord og vendinger, de selv bruger. Du eller De? Lidt humor eller helt nøgternt?">
          <Area value={s.voice} onChange={(v) => set((d) => void (d.voice = v))} />
        </Field>
        <Field title="Ord og ting, de ikke vil have (én pr. linje)" hint="Står et af ordene på siden, kan den ikke udgives.">
          <Lines value={s.avoid} onChange={(v) => set((d) => void (d.avoid = v))} rows={2} />
        </Field>
        <Field title="Kundens egne farver" hint="Fra logo eller skilte. Designet bruger dem som accent.">
          <div className="flex flex-wrap items-center gap-2">
            {s.brandColors.map((c, i) => (
              <span key={i} className="flex items-center gap-1 rounded-full bg-[#f2f2f7] py-1 pl-1 pr-2">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(c) ? c : "#000000"} onChange={(e) => set((d) => void (d.brandColors[i] = e.target.value))} className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Farve" />
                <span className="font-mono text-[12px]">{c}</span>
                <button type="button" className="text-[#8e8e93] hover:text-[#ff3b30]" aria-label="Fjern farve" onClick={() => set((d) => void d.brandColors.splice(i, 1))}>
                  ×
                </button>
              </span>
            ))}
            {s.brandColors.length < 4 && (
              <button type="button" className={smallBtn} onClick={() => set((d) => void d.brandColors.push("#000000"))}>
                + Farve
              </button>
            )}
          </div>
        </Field>
      </Group>
      <Group title="Omverden">
        <Field title="Sider, de kan lide - og hvorfor">
          <Area value={s.references} onChange={(v) => set((d) => void (d.references = v))} rows={2} />
        </Field>
        <Field title="Konkurrenter, vi skal skille os ud fra">
          <Area value={s.competitors} onChange={(v) => set((d) => void (d.competitors = v))} rows={2} />
        </Field>
        <Field title="Hvad søger deres kunder på? (én pr. linje)" hint="Skal stå i sidetitler og overskrifter.">
          <Lines value={s.keywords} onChange={(v) => set((d) => void (d.keywords = v))} rows={2} />
        </Field>
      </Group>
      <KeywordPlanView s={s} set={set} domain={domain} />
      <Group title="Billeder">
        <Field title="Har vi egne billeder?" hint="Egne billeder er det stærkeste værn mod en side, der ligner alle andre. Nextview kan filme og fotografere.">
          <Choice value={s.ownImages || ("" as never)} options={[["ja", "Ja"], ["delvis", "Delvis"], ["nej", "Nej, skal laves"]] as const} onChange={(v) => set((d) => void (d.ownImages = v))} />
        </Field>
      </Group>
      <Group title="Hvad siden skal kunne" hint="Alt på listen kan motoren i dag.">
        {MODULES.map(([key, name, about]) => (
          <label key={key} className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-1" checked={s.modules.includes(key)} onChange={(e) => set((d) => void (d.modules = e.target.checked ? [...d.modules, key] : d.modules.filter((m) => m !== key)))} />
            <span>
              <span className="block text-[15px]">{name}</span>
              <span className="block text-[12px] text-[#8e8e93]">{about}</span>
            </span>
          </label>
        ))}
        <Field title="Det, siden skal kunne, som motoren ikke kan endnu" hint="Kommer på listen over det, motoren skal lære.">
          <Area value={s.wishes} onChange={(v) => set((d) => void (d.wishes = v))} rows={2} />
        </Field>
      </Group>
      <AiMemory />
    </>
  );
}

/* ---------- 2. Structure ---------- */

export function StructureStage({ c, edit, onPage }: { c: SiteContent; edit: Edit; onPage: (slug: string) => void }) {
  const [adding, setAdding] = useState("");
  const renumber = (d: SiteContent) => d.pages.forEach((p, i) => p.nav && (p.nav.order = i));
  const move = (i: number, dir: number) =>
    edit((d) => {
      [d.pages[i], d.pages[i + dir]] = [d.pages[i + dir], d.pages[i]];
      renumber(d);
    });
  const add = () => {
    const name = adding.trim();
    let slug = slugify(name);
    if (!name || !slug) return;
    while (c.pages.some((p) => p.slug === slug)) slug = `${slug}-2`;
    edit((d) => {
      d.pages.push({ slug, title: name, description: "", nav: { label: name, order: d.pages.length }, blocks: [TEMPLATES.hero.make()] });
    });
    setAdding("");
  };
  return (
    <>
      <Intro>Siderne og menuen. Hver side har én opgave, en titel og en beskrivelse til Google. Indholdet bygges på trin 4.</Intro>
      <Group title="Sider">
        {c.pages.map((p, i) => (
          <PageRow key={i} p={p} i={i} n={c.pages.length} edit={edit} move={move} onPage={onPage} />
        ))}
        <div className="flex gap-2">
          <input className={input} value={adding} placeholder="Ny side, fx Priser" onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <button type="button" className={blueBtn} disabled={!adding.trim()} onClick={add}>
            Tilføj
          </button>
        </div>
      </Group>
      <Group title="Toppen og bunden">
        <Field title="Hovedknap i toppen" hint="Sidens vigtigste handling (fra strategien). Sig, hvad der sker.">
          <div className="grid grid-cols-2 gap-2">
            <input className={input} placeholder="Tekst" value={c.header?.cta?.label ?? ""} onChange={(e) => edit((d) => void (d.header = { ...d.header, cta: { label: e.target.value, href: d.header?.cta?.href ?? "" } }))} />
            <input className={input} placeholder="/kontakt eller https://" value={c.header?.cta?.href ?? ""} onChange={(e) => edit((d) => void (d.header = { ...d.header, cta: { label: d.header?.cta?.label ?? "", href: e.target.value } }))} />
          </div>
        </Field>
        <Toggle on={c.callButton !== false} onChange={(on) => edit((d) => void (d.callButton = on))} title="Ring-knap på mobil" hint="Fast i bunden af skærmen, når der er et telefonnummer." />
        <Toggle on={c.readAloud === true} onChange={(on) => edit((d) => void (d.readAloud = on))} title="Læs op" hint="En knap nederst til venstre, der læser siden højt med den besøgendes egen browser-stemme. Intet sendes nogen steder hen, og der bruges ingen cookies. God for de, der har svært ved lange tekster." />
        <Field title="Linje i bunden">
          <input className={input} value={c.footer?.tagline ?? ""} onChange={(e) => edit((d) => void (d.footer = { ...d.footer, tagline: e.target.value }))} />
        </Field>
      </Group>
    </>
  );
}

function PageRow({ p, i, n, edit, move, onPage }: { p: SitePage; i: number; n: number; edit: Edit; move: (i: number, d: number) => void; onPage: (slug: string) => void }) {
  const set = (fn: (pg: SitePage) => void) => edit((d) => fn(d.pages[i]));
  return (
    <Fold
      title={
        <span>
          <span className="text-[#1d1d1f]">{pageLabel(p)}</span> <span className="text-[12px] text-[#8e8e93]">{p.slug ? `/${p.slug}` : "forsiden"}</span>
        </span>
      }
      aside={
        <span className="flex flex-none">
          <IconBtn d={ICONS.up} title="Flyt op" disabled={i === 0} onClick={() => move(i, -1)} />
          <IconBtn d={ICONS.down} title="Flyt ned" disabled={i === n - 1} onClick={() => move(i, 1)} />
          <IconBtn
            d={ICONS.trash}
            title="Slet siden"
            danger
            disabled={!p.slug}
            onClick={() => {
              // Old links (ads, Google, bookmarks) go to the front page instead of a missing page.
              if (confirm(`Slet siden "${pageLabel(p)}"? Links til /${p.slug} sendes videre til forsiden.`))
                edit((d) => {
                  d.pages.splice(i, 1);
                  const list = (Array.isArray(d.redirects) ? d.redirects : []) as { from: string; to: string }[];
                  if (!list.some((r) => (r.from.replace(/\/+$/, "") || "/") === `/${p.slug}`)) d.redirects = [...list, { from: `/${p.slug}`, to: "/" }];
                });
            }}
          />
        </span>
      }
    >
      <Toggle on={Boolean(p.nav)} onChange={(on) => set((pg) => void (pg.nav = on ? { label: pg.title, order: i } : undefined))} title="I menuen" />
      {p.nav && (
        <Field title="Navn i menuen">
          <input className={input} value={p.nav.label} maxLength={30} onChange={(e) => set((pg) => void (pg.nav!.label = e.target.value))} />
        </Field>
      )}
      {p.slug !== "" && (
        <Field title="Adresse" hint="Små bogstaver og bindestreger. Skift den ikke, når siden er live.">
          <input className={input} value={p.slug} onChange={(e) => set((pg) => void (pg.slug = e.target.value.toLowerCase().replace(/[^a-z0-9/-]/g, "")))} />
        </Field>
      )}
      <Field title="Titel i Google" count={{ n: p.title.length, good: [20, 60] }}>
        <input className={input} value={p.title} maxLength={70} onChange={(e) => set((pg) => void (pg.title = e.target.value))} />
      </Field>
      <Field title="Beskrivelse i Google" count={{ n: p.description.length, good: [110, 160] }} hint="Det, der står under titlen i Google. Sig, hvad siden giver, og hvem den er til.">
        <Area value={p.description} onChange={(v) => set((pg) => void (pg.description = v.slice(0, 170)))} rows={2} />
      </Field>
      <Toggle on={Boolean(p.noindex)} onChange={(on) => set((pg) => void (pg.noindex = on))} title="Skjul for Google" />
      <Toggle on={Boolean(p.bare)} onChange={(on) => set((pg) => void (pg.bare = on))} title="Landingsside uden menu (kun logo og telefon)" />
      <button type="button" className={smallBtn} onClick={() => onPage(p.slug)}>
        Byg indholdet ({p.blocks.length} {p.blocks.length === 1 ? "blok" : "blokke"})
      </button>
    </Fold>
  );
}

/* ---------- 3. Design ---------- */

const COLOR_NAMES: [keyof SiteTheme["colors"], string][] = [
  ["background", "Baggrund"],
  ["surface", "Flader (kort)"],
  ["ink", "Tekst"],
  ["muted", "Dæmpet tekst"],
  ["accent", "Accent (knapper)"],
  ["accentInk", "Tekst på accent"],
  ["accent2", "Accent 2"],
  ["soft", "Blød baggrund"],
  ["dark", "Mørk baggrund"],
];

export function DesignStage({ siteId, c, edit, brand, flush }: { siteId: string; c: SiteContent; edit: Edit; brand: string[]; flush: () => Promise<void> }) {
  const [kodeAsk, setKodeAsk] = useState<KodeAsk | null>(null);
  const keys = Object.keys(c.themes);
  const t = c.themes[c.theme];
  const newKey = (base: string) => {
    let k = base.slice(0, 24) || "retning";
    let n = 2;
    while (c.themes[k]) k = `${base.slice(0, 24)}-${n++}`;
    return k;
  };
  const addTheme = (base: string, theme: SiteTheme) => edit((d) => {
    const k = newKey(base);
    d.themes[k] = structuredClone(theme);
    d.theme = k;
  });
  const setT = (fn: (th: SiteTheme) => void) => edit((d) => fn(d.themes[d.theme]));
  return (
    <>
      <style>{FONT_CSS + ownFontCss(siteId, c.ownFonts)}</style>
      <Intro>Lav to eller tre retninger, der er tydeligt forskellige, og vælg bevidst. Den valgte vises i forhåndsvisningen. Tag udgangspunkt i kundens egen farve - aldrig standardfarverne.</Intro>
      <Group title="Retninger">
        <div className="grid grid-cols-1 gap-2">
          {keys.map((k) => (
            <DirectionCard
              key={k}
              t={c.themes[k]}
              active={k === c.theme}
              onPick={() => edit((d) => void (d.theme = k))}
              onCopy={() => addTheme(k, { ...c.themes[k], name: `${c.themes[k].name} (kopi)` })}
              onDelete={keys.length > 1 && k !== c.theme ? () => edit((d) => void delete d.themes[k]) : undefined}
            />
          ))}
        </div>
      </Group>
      {t && <NewBuds siteId={siteId} chosen={t.name} flush={flush} onAdd={(b) => addTheme(`bud-${slugify(b.name) || "nyt"}`, b)} />}
      <DesignImport
        siteId={siteId}
        flush={flush}
        onAgent={(f, design) => {
          setKodeAsk({ name: f.kind === "kode" ? f.uses : f.uses.replace(/[^A-Za-zÆØÅæøå0-9 ]/g, "").replace(/[æÆ]/g, "ae").replace(/[øØ]/g, "oe").replace(/[åÅ]/g, "aa").replace(/(^|\s)(\w)/g, (_, __, c: string) => c.toUpperCase()).replace(/\s/g, "").slice(0, 40), task: `${f.part}. ${f.why}`, kind: f.kind === "motor" ? "motor" : "kode", design });
          setTimeout(() => document.getElementById("kode-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
        }}
        homeBlocks={(c.pages.find((p) => p.slug === "") ?? c.pages[0])?.blocks.length ?? 0}
        onTheme={(th) => addTheme(`claude-${slugify(th.name) || "design"}`, th)}
        onBlocks={(blocks) =>
          edit((d) => {
            const home = d.pages.find((p) => p.slug === "") ?? d.pages[0];
            if (home) home.blocks = structuredClone(blocks);
          })
        }
      />
      <div id="kode-panel" className="scroll-mt-4">
        <KodePanel
          key={kodeAsk ? `${kodeAsk.name}:${kodeAsk.task.length}` : "tom"}
          siteId={siteId}
          ask={kodeAsk}
          onBlock={(b) =>
            edit((d) => {
              const home = d.pages.find((p) => p.slug === "") ?? d.pages[0];
              if (home) home.blocks.push(structuredClone(b));
            })
          }
        />
      </div>
      <Group title="Ny retning" hint="Udgangspunkter, der er langt fra hinanden. Et uændret udgangspunkt markeres i særpræg-tjekket - gør det til kundens.">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <div key={p.key} className="rounded-xl p-2 ring-1 ring-black/[.06]">
              <Swatches t={p.theme} />
              <div className="mt-1.5 text-[14px] font-medium" style={{ fontFamily: `"nv ${p.theme.fonts.heading}"` }}>
                {p.theme.name}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                <button type="button" className={smallBtn} onClick={() => addTheme(p.key, p.theme)}>
                  Tilføj
                </button>
                {brand[0] && (
                  <button type="button" className={smallBtn} onClick={() => addTheme(`${p.key}-kunde`, themeFromBrand(p.theme, brand[0]))} title={`Med kundens farve ${brand[0]}`}>
                    I kundens farve
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Group>
      {t && (
        <>
          <Group title={`Den valgte: ${t.name}`}>
            <Field title="Navn">
              <input className={input} value={t.name} maxLength={60} onChange={(e) => setT((th) => void (th.name = e.target.value))} />
            </Field>
            <Field title="Hvorfor denne retning?" hint="Vises for kunden ved siden af retningen.">
              <Area value={t.note ?? ""} onChange={(v) => setT((th) => void (th.note = v))} rows={2} />
            </Field>
          </Group>
          <Group title="Farver">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {COLOR_NAMES.map(([k, name]) => {
                const v = t.colors[k] ?? "";
                return (
                  <label key={k} className="flex items-center gap-2">
                    <input type="color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : "#ffffff"} onChange={(e) => setT((th) => void (th.colors[k] = e.target.value))} className="h-8 w-8 flex-none cursor-pointer rounded-lg border-0 bg-transparent p-0" aria-label={name} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px]">{name}</span>
                      <input value={v} placeholder={k === "accent2" ? "valgfri" : ""} onChange={(e) => setT((th) => void (e.target.value || k !== "accent2" ? (th.colors[k] = e.target.value) : delete th.colors.accent2))} className="w-full bg-transparent font-mono text-[12px] text-[#6e6e73] focus:outline-none" />
                    </span>
                  </label>
                );
              })}
            </div>
            <Contrast t={t} />
          </Group>
          <Group title="Skrift">
            <div className="grid grid-cols-2 gap-2">
              {(["heading", "body"] as const).map((k) => (
                <Field key={k} title={k === "heading" ? "Overskrifter" : "Brødtekst"}>
                  <select className={input} value={t.fonts[k]} style={{ fontFamily: `"nv ${t.fonts[k]}"` }} onChange={(e) => setT((th) => { th.fonts[k] = e.target.value; if (k === "heading") delete th.fonts.buy; })}>
                    {(c.ownFonts ?? []).length > 0 && (
                      <optgroup label="Købte skrifter">
                        {(c.ownFonts ?? []).map((f) => (
                          <option key={f.family} value={f.family}>
                            {f.family}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Gratis skrifter">
                      {FONTS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </Field>
              ))}
            </div>
            <div className="rounded-xl bg-[#f9f9fb] p-3" style={{ background: t.colors.background, color: t.colors.ink }}>
              <div style={{ fontFamily: `"nv ${t.fonts.heading}"`, fontWeight: t.fonts.headingWeight ?? 600, fontSize: 24, lineHeight: 1.15, letterSpacing: t.headingCase === "tight" ? "-0.02em" : undefined }}>Æbler fra Østerå, plukket i går</div>
              <p className="mt-1" style={{ fontFamily: `"nv ${t.fonts.body}"`, fontSize: 15, color: t.colors.muted }}>
                Sådan ser brødteksten ud: rolig, læsbar og med plads til æ, ø og å.
              </p>
            </div>
            <Field title={`Tykkelse på overskrifter: ${t.fonts.headingWeight ?? 600}`}>
              <input type="range" min={300} max={900} step={100} value={t.fonts.headingWeight ?? 600} onChange={(e) => setT((th) => void (th.fonts.headingWeight = Number(e.target.value)))} className="w-full" />
            </Field>
            <Field title="Overskrifternes afstand">
              <Choice value={(t.headingCase ?? "normal") as "normal" | "tight"} options={[["normal", "Normal"], ["tight", "Tæt"]] as const} onChange={(v) => setT((th) => void (th.headingCase = v))} />
            </Field>
            <Field title={`Brødtekst: ${t.scale?.body ?? 17} px, overskrifter ${t.scale?.heading ?? 1.3}x`}>
              <input type="range" min={15} max={20} step={1} value={t.scale?.body ?? 17} onChange={(e) => setT((th) => void (th.scale = { ...th.scale, body: Number(e.target.value) }))} className="w-full" />
              <input type="range" min={1.1} max={1.6} step={0.05} value={t.scale?.heading ?? 1.3} onChange={(e) => setT((th) => void (th.scale = { ...th.scale, heading: Number(e.target.value) }))} className="w-full" />
            </Field>
            <PremiumFonts t={t} setT={setT} />
            <OwnFonts c={c} edit={edit} />
          </Group>
          <Group title="Form og luft">
            <Field title={`Knapper: ${(t.radius.button ?? 6) >= 999 ? "piller" : `${t.radius.button ?? 6} px hjørner`}`}>
              <input type="range" min={0} max={30} value={Math.min(30, t.radius.button ?? 6)} onChange={(e) => setT((th) => void (th.radius.button = Number(e.target.value)))} className="w-full" />
              <Toggle on={(t.radius.button ?? 6) >= 999} onChange={(on) => setT((th) => void (th.radius.button = on ? 999 : 8))} title="Pilleformede knapper" />
            </Field>
            <Field title={`Kort: ${t.radius.card ?? 12} px hjørner`}>
              <input type="range" min={0} max={40} value={t.radius.card ?? 12} onChange={(e) => setT((th) => void (th.radius.card = Number(e.target.value)))} className="w-full" />
            </Field>
            <Field title="Luft mellem sektioner">
              <Choice value={(t.density ?? "normal") as "airy" | "normal" | "compact"} options={[["airy", "Luftig"], ["normal", "Normal"], ["compact", "Tæt"]] as const} onChange={(v) => setT((th) => void (th.density = v))} />
            </Field>
          </Group>
        </>
      )}
    </>
  );
}

/**
 * "Nye bud fra nextviewAI": the team writes what should be different from the
 * chosen direction and gets three new directions to add (lib/actions/site-directions.ts).
 */
function NewBuds({ siteId, chosen, flush, onAdd }: { siteId: string; chosen: string; flush: () => Promise<void>; onAdd: (t: SiteTheme) => void }) {
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [buds, setBuds] = useState<(SiteTheme & { changed: string; added?: boolean })[]>([]);
  const ask = async () => {
    setBusy(true);
    setError("");
    try {
      await flush();
      const r = await suggestDirections(siteId, wish);
      if (r.ok) setBuds(r.directions);
      else setError(r.error);
    } catch {
      setError("Kunne ikke få fat i nextviewAI. Prøv igen.");
    }
    setBusy(false);
  };
  return (
    <Group title="Nye bud fra nextviewAI" hint={`Ikke tilfreds? Skriv, hvad der skal være anderledes end "${chosen}", så laver nextviewAI tre nye bud ud fra strategien, kundens farver og inspirationen. Kundens farve bliver ved med at være accenten, og teksten kan altid læses.`}>
      <Area value={wish} onChange={setWish} rows={2} placeholder="Fx for koldt og stramt. Mere varme og luft, og overskrifter med mere karakter." />
      <div className="flex items-center gap-2">
        <button type="button" className={smallBtn} disabled={busy || !wish.trim()} onClick={ask}>
          {busy ? "nextviewAI tænker …" : buds.length ? "Giv tre andre bud" : "Giv tre nye bud"}
        </button>
        {busy && <span className="text-[12px] text-[#8e8e93]">Det tager op til et minut.</span>}
      </div>
      {error && <p className="text-[13px] text-[#ff3b30]">{error}</p>}
      {buds.length > 0 && (
        <div className="grid grid-cols-1 gap-2">
          {buds.map((b, i) => (
            <div key={i} className="rounded-xl p-3 ring-1 ring-black/[.06]" style={{ background: b.colors.background, color: b.colors.ink }}>
              <div style={{ fontFamily: `"nv ${b.fonts.heading}"`, fontWeight: b.fonts.headingWeight ?? 600, fontSize: 19 }}>{b.name}</div>
              <div className="mt-0.5 text-[12px]" style={{ fontFamily: `"nv ${b.fonts.body}"`, color: b.colors.muted }}>
                {fontLine(b)}
              </div>
              <div className="mt-2">
                <Swatches t={b} />
              </div>
              <p className="mt-2 text-[13px]" style={{ fontFamily: `"nv ${b.fonts.body}"` }}>
                {b.note}
              </p>
              {b.changed && (
                <p className="mt-1 text-[12px]" style={{ color: b.colors.muted }}>
                  {b.changed}
                </p>
              )}
              <div className="mt-2 flex items-center gap-2">
                <span className="inline-block px-3 py-1.5 text-[13px] font-medium" style={{ background: b.colors.accent, color: b.colors.accentInk, borderRadius: Math.min(b.radius.button ?? 6, 999) }}>
                  Sådan ser en knap ud
                </span>
                <button
                  type="button"
                  className={smallBtn}
                  disabled={b.added}
                  onClick={() => {
                    const theme: SiteTheme = { name: b.name, note: b.note, colors: b.colors, fonts: b.fonts, radius: b.radius, scale: b.scale, density: b.density, headingCase: b.headingCase };
                    onAdd(theme);
                    setBuds((x) => x.map((y, j) => (j === i ? { ...y, added: true } : y)));
                  }}
                >
                  {b.added ? "Tilføjet og valgt" : "Tilføj og vælg"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Group>
  );
}

function Swatches({ t }: { t: SiteTheme }) {
  return (
    <div className="flex h-7 overflow-hidden rounded-lg ring-1 ring-black/[.06]">
      {[t.colors.background, t.colors.soft, t.colors.ink, t.colors.accent, t.colors.dark].map((col, i) => (
        <span key={i} className="flex-1" style={{ background: col }} />
      ))}
    </div>
  );
}

function DirectionCard({ t, active, onPick, onCopy, onDelete }: { t: SiteTheme; active: boolean; onPick: () => void; onCopy: () => void; onDelete?: () => void }) {
  return (
    <div className={`rounded-xl p-3 transition ${active ? "ring-2 ring-[#0071e3]" : "ring-1 ring-black/[.06] hover:ring-black/20"}`} style={{ background: t.colors.background, color: t.colors.ink }}>
      <button type="button" onClick={onPick} className="block w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <span style={{ fontFamily: `"nv ${t.fonts.heading}"`, fontWeight: t.fonts.headingWeight ?? 600, fontSize: 19 }}>{t.name}</span>
          {active && <span className="rounded-full bg-[#0071e3] px-2 py-0.5 text-[11px] font-semibold text-white">I brug</span>}
        </div>
        <div className="mt-0.5 text-[12px]" style={{ fontFamily: `"nv ${t.fonts.body}"`, color: t.colors.muted }}>
          {fontLine(t)}
        </div>
        <div className="mt-2">
          <Swatches t={t} />
        </div>
        <span className="mt-2 inline-block px-3 py-1 text-[12px] font-semibold" style={{ background: t.colors.accent, color: t.colors.accentInk ?? "#fff", borderRadius: Math.min(999, t.radius.button ?? 6) }}>
          Knap
        </span>
        {t.note && <p className="mt-2 text-[12px] leading-snug" style={{ color: t.colors.muted }}>{t.note}</p>}
      </button>
      <div className="mt-2 flex gap-1">
        <button type="button" className={smallBtn} onClick={onCopy}>
          Kopiér
        </button>
        {onDelete && (
          <button type="button" className={smallBtn} onClick={() => confirm(`Slet retningen "${t.name}"?`) && onDelete()}>
            Slet
          </button>
        )}
      </div>
    </div>
  );
}

function Contrast({ t }: { t: SiteTheme }) {
  const pairs: [string, string, string][] = [
    ["Tekst på baggrund", t.colors.ink, t.colors.background],
    ["Dæmpet tekst på baggrund", t.colors.muted, t.colors.background],
    ["Knaptekst på accent", t.colors.accentInk ?? "#ffffff", t.colors.accent],
  ];
  const bad = pairs.filter(([, a, b]) => /^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b) && contrast(a, b) < 4.5);
  if (!bad.length) return <p className="text-[12px] text-[#34c759]">Kontrasten er god nok til at læse.</p>;
  return (
    <p className="text-[12px] text-[#ff9500]">
      For lav kontrast: {bad.map(([n, a, b]) => `${n} (${contrast(a, b).toFixed(1)}:1, skal være 4,5)`).join(", ")}
    </p>
  );
}

/* ---------- 4. Content ---------- */

export function ContentStage({ c, edit, page, setPage, openBlock, setOpenBlock, seenOf, ask = "", ai, focus, findings = [] }: { c: SiteContent; edit: Edit; page: string; setPage: (s: string) => void; openBlock: number | null; setOpenBlock: (n: number | null) => void; seenOf: (slug: string) => number[] | null; ask?: string; ai?: FixAi; /** Brings a block on the page in the preview into view. */ focus?: (slug: string, block: number) => void; findings?: Finding[] }) {
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<"blokke" | "tekster">("blokke");
  const list = useRef<HTMLDivElement>(null);
  /** The site's pages and buttons, for the link fields in the block form. */
  const links = useMemo(() => siteLinksOf(c), [c]);
  // Sent here from a suggestion or a finding ("Gå til"): bring the open block into view.
  useEffect(() => {
    if (openBlock !== null) list.current?.querySelector(`[data-block="${openBlock}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [openBlock, page]);
  const pi = Math.max(0, c.pages.findIndex((p) => p.slug === page));
  const p = c.pages[pi];
  const seen = p ? seenOf(p.slug) : null;
  const b = c.business;
  const setB = (fn: (x: SiteContent["business"]) => void) => edit((d) => fn(d.business));
  const move = (i: number, dir: number) => {
    edit((d) => {
      const bl = d.pages[pi].blocks;
      [bl[i], bl[i + dir]] = [bl[i + dir], bl[i]];
    });
    setOpenBlock(openBlock === i ? i + dir : openBlock);
  };
  return (
    <>
      <Intro>Virksomheden og hver sides blokke. Skriv som kunden taler, og brug deres egne billeder, tal og navne - det er det, der gør siden til deres. Når siden er live, står der på hver blok, hvor mange der når til den.</Intro>
      <Group title="Virksomheden">
        <Fold title={<span className="text-[#1d1d1f]">{b.name || "Navn og kontakt"}</span>}>
          <div className="grid grid-cols-2 gap-2">
            <Field title="Navn">
              <input className={input} value={b.name} onChange={(e) => setB((x) => void (x.name = e.target.value))} />
            </Field>
            <Field title="Kort navn">
              <input className={input} value={b.shortName ?? ""} onChange={(e) => setB((x) => void (x.shortName = e.target.value))} />
            </Field>
            <Field title="Telefon">
              <input className={input} value={b.phone ?? ""} onChange={(e) => setB((x) => void (x.phone = e.target.value))} />
            </Field>
            <Field title="E-mail">
              <input className={input} value={b.email ?? ""} onChange={(e) => setB((x) => void (x.email = e.target.value))} />
            </Field>
            <Field title="CVR">
              <input className={input} value={b.cvr ?? ""} onChange={(e) => setB((x) => void (x.cvr = e.target.value))} />
            </Field>
          </div>
          <Field title="Adresse">
            <div className="grid grid-cols-[1fr_80px_1fr] gap-2">
              {(["street", "zip", "city"] as const).map((k) => (
                <input key={k} className={input} placeholder={k === "street" ? "Gade" : k === "zip" ? "Postnr." : "By"} value={b.address?.[k] ?? ""} onChange={(e) => setB((x) => void (x.address = { street: "", zip: "", city: "", ...x.address, [k]: e.target.value }))} />
              ))}
            </div>
          </Field>
        </Fold>
        <ImageField title="Logo" value={b.logo ?? { src: "", alt: b.name }} onChange={(v) => setB((x) => void (x.logo = v))} />
        <Field title="Om virksomheden" count={{ n: b.about.length, good: [120, 500] }} hint="Hvad de gør, for hvem og hvor - i en eller to sætninger. Bruges af Google, AI-svar og sidefoden.">
          <Area value={b.about} onChange={(v) => setB((x) => void (x.about = v.slice(0, 500)))} />
        </Field>
        <Field title="Fakta, AI-svar kan citere (én pr. linje)" hint="Kun sande ting: antal kunder, priser, årstal, adresse, priser de har vundet.">
          <Lines value={b.facts ?? []} onChange={(v) => setB((x) => void (x.facts = v))} />
        </Field>
      </Group>
      <Choice value={view} options={[["blokke", "Blokke"], ["tekster", "Alle tekster"]] as const} onChange={setView} />
      {view === "tekster" && <AllTexts c={c} edit={edit} page={p?.slug ?? ""} setPage={setPage} findings={findings} focus={focus} />}
      {p && view === "blokke" && (
        <Group title="Blokke" aside={<select className="max-w-[230px] truncate rounded-lg bg-[#e9e9eb] px-2 py-1 text-[13px]" value={p.slug} onChange={(e) => (setPage(e.target.value), setOpenBlock(null))} aria-label="Side">
              {c.pages.map((x) => (
                <option key={x.slug} value={x.slug}>
                  {pageLabel(x)}
                </option>
              ))}
            </select>}>
          <div ref={list} className="space-y-1.5">
            {p.blocks.map((bl, i) => (
              <div key={i} data-block={i} className={`scroll-mt-4 rounded-xl ring-1 ${openBlock === i ? "ring-[#0071e3]" : "ring-black/[.06]"}`}>
                <div className="flex items-center gap-2 px-3 py-2">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpenBlock(openBlock === i ? null : i)}>
                    <span className="flex h-6 w-6 flex-none items-center justify-center rounded-md bg-[#f2f2f7] text-[12px] font-semibold text-[#6e6e73]">{i + 1}</span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-medium">{blockLabel(bl)}</span>
                      <span className="block truncate text-[12px] text-[#8e8e93]">{typeof bl.title === "string" && bl.title ? bl.title.replace(/\*/g, "") : "Uden overskrift"}</span>
                    </span>
                    {seen && (
                      <span title={`${seen[i]}% af besøgene på siden når hertil (de sidste 30 dage)`} className={`ml-auto flex-none rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${seen[i] >= 60 ? "bg-[#34c759]/15 text-[#1e7a36]" : seen[i] >= 30 ? "bg-[#ff9500]/15 text-[#8a5300]" : "bg-[#ff3b30]/10 text-[#b3261e]"}`}>
                        Set {seen[i]}%
                      </span>
                    )}
                  </button>
                  <IconBtn d={ICONS.up} title="Flyt op" disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconBtn d={ICONS.down} title="Flyt ned" disabled={i === p.blocks.length - 1} onClick={() => move(i, 1)} />
                  <IconBtn d={ICONS.copy} title="Kopiér" onClick={() => edit((d) => void d.pages[pi].blocks.splice(i + 1, 0, structuredClone(bl)))} />
                  <IconBtn d={ICONS.trash} title="Slet" danger disabled={p.blocks.length === 1} onClick={() => confirm(`Slet blokken "${blockLabel(bl)}"?`) && (edit((d) => void d.pages[pi].blocks.splice(i, 1)), setOpenBlock(null))} />
                </div>
                {openBlock === i && (
                  <div className="space-y-3 border-t border-black/[.06] p-3">
                    {ai ? (
                      <BlockAi key={`${pi}-${i}-${ask}`} ai={ai} slug={p.slug} block={i} label={blockLabel(bl)} initial={ask} />
                    ) : (
                      <WriteWithAi key={`${pi}-${i}-${ask}`} c={c} page={pi} block={i} initialAsk={ask} onWritten={(nb) => edit((d) => void (d.pages[pi].blocks[i] = nb as typeof bl))} />
                    )}
                    <SiteLinksContext.Provider value={links}>
                      <BlockForm block={bl} onChange={(nb) => edit((d) => void (d.pages[pi].blocks[i] = nb))} />
                    </SiteLinksContext.Provider>
                  </div>
                )}
              </div>
            ))}
          </div>
          {adding ? (
            <div className="grid grid-cols-1 gap-1.5">
              {Object.entries(TEMPLATES).map(([type, t]) => (
                <button
                  key={type}
                  type="button"
                  className="rounded-xl px-3 py-2 text-left ring-1 ring-black/[.06] hover:bg-[#f9f9fb]"
                  onClick={() => {
                    const at = openBlock === null ? p.blocks.length : openBlock + 1;
                    edit((d) => void d.pages[pi].blocks.splice(at, 0, t.make()));
                    setOpenBlock(at);
                    setAdding(false);
                  }}
                >
                  <span className="block text-[14px] font-medium">{t.name}</span>
                  <span className="block text-[12px] text-[#8e8e93]">{t.about}</span>
                </button>
              ))}
              <button type="button" className={smallBtn} onClick={() => setAdding(false)}>
                Annullér
              </button>
            </div>
          ) : (
            <button type="button" className={smallBtn} onClick={() => setAdding(true)}>
              + Tilføj blok {openBlock !== null ? `efter nr. ${openBlock + 1}` : "nederst"}
            </button>
          )}
        </Group>
      )}
    </>
  );
}

/* ---------- 5. Særpræg ---------- */

export function QualityStage({ findings, s, set, go, show, contract, onContract, checking, ai, edit }: { findings: Finding[]; s: Strategy; set: EditStrategy; go: Go; /** For fixes made right in a warning (picture descriptions). */ edit?: Edit; /** Shows a block in the preview without leaving this panel. */ show?: (page: string, block: number) => void; contract: { path: string; message: string }[] | null; onContract: () => void; checking: boolean; ai?: FixAi }) {
  const red = findings.filter((f) => f.rule.level === "red");
  const yellow = findings.filter((f) => f.rule.level === "yellow" && f.rule.id !== "manuelt");
  return (
    <>
      <Intro>Tjekket, der holder siden fri af AI-look og skabeloner. Røde punkter stopper udgivelsen, gule er advarsler, I selv tager stilling til. Reglerne og begrundelserne står i Drejebogen.</Intro>
      <div className={`rounded-2xl p-4 ${red.length ? "bg-[#ff3b30]/10 text-[#b3261e]" : "bg-[#34c759]/10 text-[#1e7a36]"}`}>
        <div className="text-[17px] font-semibold">{red.length ? `${red.length} ${red.length === 1 ? "ting stopper" : "ting stopper"} udgivelsen` : "Intet stopper udgivelsen"}</div>
        <div className="text-[13px]">{yellow.length ? `${yellow.length} advarsler at tage stilling til` : "Ingen advarsler"}</div>
      </div>
      {red.length > 0 && (
        <Group title="Skal rettes">
          {red.map((f, i) => (
            <FindingRow key={`${f.rule.id}-${f.page ?? ""}-${f.block ?? ""}-${i}`} f={f} go={go} show={show} ai={ai} edit={edit} />
          ))}
        </Group>
      )}
      {yellow.length > 0 && (
        <Group title="Advarsler">
          {yellow.map((f, i) => (
            <FindingRow
              key={`${f.rule.id}-${f.page ?? ""}-${f.block ?? ""}-${i}`}
              f={f}
              go={go}
              show={show}
              ai={ai}
              edit={edit}
              onFine={() => set((d) => void (d.fine = [...new Set([...(d.fine ?? []), findingKey(f)])]))}
            />
          ))}
        </Group>
      )}
      {(s.fine ?? []).length > 0 && (
        <Group title={`Det er fint (${s.fine.length})`} hint="Advarsler, I har set på og beholder, som de er. De tæller ikke med længere. Fortryd, hvis en skal med igen.">
          {s.fine.map((k) => {
            const x = fromFindingKey(k);
            return (
              <div key={k} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-[#c7c7cc]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-[#6e6e73]">{x.rule?.title ?? "Advarsel"}</div>
                  <div className="text-[13px] text-[#8e8e93]">{x.detail}</div>
                </div>
                <button type="button" className={`${smallBtn} flex-none`} onClick={() => set((d) => void (d.fine = (d.fine ?? []).filter((y) => y !== k)))}>
                  Fortryd
                </button>
              </div>
            );
          })}
        </Group>
      )}
      <Group title="Menneskelige tjek" hint="Det stærkeste værn: maskinen kan finde floskler, men kun et menneske kan se, om siden er kundens.">
        {MANUAL_CHECKS.map(([k, text]) => (
          <label key={k} className="flex items-start gap-2.5 text-[14px] leading-snug">
            <input type="checkbox" className="mt-0.5" checked={Boolean(s.review[k])} onChange={(e) => set((d) => void (d.review = { ...d.review, [k]: e.target.checked || undefined }))} />
            {text}
          </label>
        ))}
      </Group>
      <Group title="Motorens regler" hint="Indholdet tjekkes også mod motorens kontrakt, når det gemmes som en version.">
        <button type="button" className={smallBtn} disabled={checking} onClick={onContract}>
          {checking ? "Tjekker…" : "Tjek mod motorens regler"}
        </button>
        {contract && (contract.length ? (
          <ul className="space-y-1 text-[12px] text-[#b3261e]">
            {contract.map((x, i) => (
              <li key={i}>
                {x.path ? <span className="font-medium">{x.path}: </span> : null}
                {x.message}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-[#1e7a36]">Indholdet passer til motorens regler.</p>
        ))}
      </Group>
    </>
  );
}

function FindingRow({ f, go, show, ai, edit, onFine }: { f: Finding; go: Go; show?: (page: string, block: number) => void; ai?: FixAi; edit?: Edit; /** Yellow only: keep it as it is. */ onFine?: () => void }) {
  const red = f.rule.level === "red";
  const at = show && f.page != null && f.block != null ? { page: f.page, block: f.block } : null;
  return (
    <div className="flex items-start gap-2.5">
      <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${red ? "bg-[#ff3b30]" : "bg-[#ff9500]"}`} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium">{f.rule.title}</div>
        <div className="text-[13px] text-[#3a3a3c]">{f.detail}</div>
        <div className="mt-0.5 text-[12px] leading-snug text-[#8e8e93]">{f.rule.why}</div>
        {/* Picture descriptions are written right here - nextviewAI can't see the pictures. */}
        {f.rule.id === "alt" && ai && edit ? <AltFix c={ai.c} edit={edit} show={show} /> : ai && canSuggest(f) && <FixSuggest f={f} ai={ai} />}
        {onFine && (
          <button type="button" className="mt-1.5 block text-[12px] font-medium text-[#6e6e73] hover:underline" onClick={onFine}>
            Det er fint, som det er
          </button>
        )}
      </div>
      <span className="flex flex-none flex-col items-end gap-1.5">
        {at && (
          <button type="button" className={smallBtn} title="Vis stedet i forhåndsvisningen" onClick={() => show!(at.page, at.block)}>
            Vis
          </button>
        )}
        <button type="button" className={smallBtn} title={at ? "Åbn blokken og ret den" : undefined} onClick={() => go(f.rule.stage, { page: f.page, block: f.block })}>
          {at ? "Ret" : "Gå til"}
        </button>
      </span>
    </div>
  );
}

export function Intro({ children }: { children: React.ReactNode }) {
  return <p className="px-1 text-[13px] leading-snug text-[#6e6e73]">{children}</p>;
}

/**
 * nextviewAI writes the open block's texts from the strategy and the særpræg rules (only text - links,
 * pictures and the kind of block stay). The result goes into the draft at once and can be undone;
 * what it lacked to write well comes back as questions for the customer.
 */
/** "Ret med nextviewAI" on one block: a comment, a suggestion shown in the preview, then Godkend, a new comment or Afvis. */
function BlockAi({ ai, slug, block, label, initial }: { ai: FixAi; slug: string; block: number; label: string; initial: string }) {
  const keep = `blok:${slug}:${block}`;
  const [open, setOpen] = useState(() => Boolean(initial) || (typeof window !== "undefined" && Boolean(keptProposal(ai.siteId, keep))));
  if (!open)
    return (
      <button type="button" className={`${blueBtn} w-full`} onClick={() => setOpen(true)}>
        Ret med nextviewAI
      </button>
    );
  return (
    <ProposalBox
      ai={ai}
      keep={keep}
      initial={initial}
      placeholder={`Hvad skal rettes i "${label}"? Fx "Gør overskriften kortere og mere konkret" eller "Mørk baggrund og knappen først"`}
      wrap={(t) => `Det gælder blok nr. ${block + 1} ("${label}") på siden /${slug}. Ændr kun den blok, medmindre jeg skriver andet. Tekst og design (de felter, blokken har) må gerne ændres.\n\nØnske: ${t}`}
      onDone={(used) => !used && setOpen(false)}
    />
  );
}

function WriteWithAi({ c, page, block, initialAsk = "", onWritten }: { c: SiteContent; page: number; block: number; initialAsk?: string; onWritten: (b: unknown) => void }) {
  const { siteId } = useContext(MediaContext);
  const [ask, setAsk] = useState(initialAsk);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ note: string; missing: string[]; before: unknown; askRemember: { shared: boolean; text: string }[] } | { error: string } | null>(null);
  async function run() {
    setBusy(true);
    setRes(null);
    const before = structuredClone(c.pages[page].blocks[block]);
    const r = await writeSiteBlock(siteId, { content: JSON.stringify(c), page, block, ask }).catch(() => ({ ok: false as const, error: "Kunne ikke få fat i nextviewAI." }));
    setBusy(false);
    if (!r.ok) return setRes({ error: r.error });
    onWritten(r.block);
    setRes({ note: r.note, missing: r.missing, before, askRemember: r.askRemember });
  }
  return (
    <div className="space-y-2 rounded-xl bg-[#f5f8ff] p-2.5 ring-1 ring-[#0071e3]/15">
      <div className="flex gap-1.5">
        <input className={`${input} bg-white py-1.5 text-[13px]`} value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && run()} placeholder="Hvad skal nextviewAI gøre? (valgfrit, fx kortere)" aria-label="Ønske til nextviewAI" />
        <button type="button" className={`${blueBtn} flex-none whitespace-nowrap`} disabled={busy} onClick={run}>
          {busy ? "Skriver…" : "Skriv med AI"}
        </button>
      </div>
      {res && "error" in res && <p className="text-[12px] text-[#b3261e]">{res.error}</p>}
      {res && "note" in res && (
        <div className="space-y-1 text-[12px] leading-snug text-[#3a3a3c]">
          <div className="flex items-start justify-between gap-2">
            <span>{res.note}</span>
            <button type="button" className="flex-none text-[#0071e3] hover:underline" onClick={() => (onWritten(res.before), setRes(null))}>
              Fortryd
            </button>
          </div>
          <AskRemember notes={res.askRemember} />
          {res.missing.length > 0 && (
            <div className="rounded-lg bg-white p-2 ring-1 ring-black/[.05]">
              <span className="font-medium">Spørg kunden:</span>
              <ul className="ml-4 list-disc">
                {res.missing.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type DraftKey = Exclude<keyof StrategyDraft, "questions">;
const DRAFT_FIELDS: [DraftKey, string][] = [
  ["goal", "Formål"],
  ["audience", "Målgruppe"],
  ["visitorAction", "Hvad den besøgende skal gøre"],
  ["mainAction", "Hurtigvalg"],
  ["mainActionNote", "Detaljer"],
  ["special", "Det særlige"],
  ["proof", "Beviser"],
  ["voice", "Stemme"],
  ["avoid", "Undgå"],
  ["competitors", "Konkurrenter"],
  ["keywords", "Søgeord"],
];
const draftShown = (k: DraftKey, v: string | string[]) =>
  Array.isArray(v) ? v.filter((x) => x.trim()).join(k === "keywords" || k === "avoid" ? ", " : "\n") : k === "mainAction" ? MAIN_ACTIONS.find(([id]) => id === v)?.[1] ?? v : v;
const draftEmpty = (v: string | string[]) => (Array.isArray(v) ? !v.some((x) => x.trim()) : !v.trim());

/**
 * "Skriv strategien med nextviewAI": one suggestion for the whole strategy from everything Arpo knows (the deal,
 * the strategy now, the kick-off notes, the memory, the site's content, the customer's current site) plus the
 * team's notes from the meeting. Empty fields are filled; for fields already written the suggestion is shown
 * with "Brug", so nothing written by hand is lost without a click.
 */
function DraftWithAi({ s, set }: { s: Strategy; set: EditStrategy }) {
  const { siteId } = useContext(MediaContext);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ filled: string[]; offers: DraftKey[]; draft: StrategyDraft } | { error: string } | null>(null);
  async function run() {
    setBusy(true);
    setRes(null);
    const r = await draftStrategy(siteId, notes).catch(() => ({ ok: false as const, error: "Kunne ikke få fat i nextviewAI." }));
    setBusy(false);
    if (!r.ok) return setRes({ error: r.error });
    const g = r.strategy;
    const found = DRAFT_FIELDS.filter(([k]) => !draftEmpty(g[k]));
    const fill = found.filter(([k]) => draftEmpty(s[k]));
    const offers = found.filter(([k]) => !draftEmpty(s[k]) && draftShown(k, s[k]).trim() !== draftShown(k, g[k]).trim()).map(([k]) => k);
    set((d) => fill.forEach(([k]) => draftEmpty(d[k]) && put(d, k, g)));
    setRes({ filled: fill.map(([, l]) => l.toLowerCase()), offers, draft: g });
  }
  function put(d: Strategy, k: DraftKey, g: StrategyDraft) {
    if (k === "mainAction") d.mainAction = g.mainAction;
    else if (k === "special" || k === "avoid" || k === "keywords") d[k] = [...g[k]];
    else d[k] = g[k];
  }
  function use(k: DraftKey) {
    if (!res || !("draft" in res)) return;
    const g = res.draft;
    set((d) => put(d, k, g));
    setRes({ ...res, offers: res.offers.filter((x) => x !== k) });
  }
  return (
    <Group title="Skriv strategien med nextviewAI" hint="nextviewAI skriver et forslag til hele strategien ud fra det, Arpo ved: aftalen, opstartens noter, teamets noter, indholdet på siden og kundens nuværende hjemmeside. Tomme felter bliver udfyldt, og til de udfyldte får du et forslag, du selv vælger. Den finder aldrig på tal eller fakta.">
      <Field title="Noter fra mødet med kunden" hint="Valgfrit. Skriv eller sæt ind, hvad kunden sagde. Det bliver ikke gemt.">
        <Area value={notes} onChange={setNotes} />
      </Field>
      <button type="button" className={blueBtn} disabled={busy} onClick={run}>
        {busy ? "Skriver…" : "Skriv forslag"}
      </button>
      {res && "error" in res && <p className="text-[12px] text-[#b3261e]">{res.error}</p>}
      {res && "draft" in res && (
        <div className="space-y-2 text-[13px] leading-snug text-[#3a3a3c]">
          <p>{res.filled.length ? `Udfyldt: ${res.filled.join(", ")}.` : "Ingen tomme felter blev udfyldt."}</p>
          {res.offers.map((k) => (
            <div key={k} className="rounded-lg bg-[#f9f9fb] p-2 ring-1 ring-black/[.05]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{DRAFT_FIELDS.find(([x]) => x === k)?.[1]}</span>
                <button type="button" className={smallBtn} onClick={() => use(k)}>
                  Brug
                </button>
              </div>
              <p className="mt-1 whitespace-pre-line">{draftShown(k, res.draft[k])}</p>
            </div>
          ))}
          {res.draft.questions.length > 0 && (
            <div className="rounded-lg bg-[#f9f9fb] p-2 ring-1 ring-black/[.05]">
              <span className="font-medium">Spørg kunden:</span>
              <ul className="ml-4 list-disc">
                {res.draft.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Group>
  );
}

/**
 * "Hent fra kundens hjemmeside": nextviewAI reads the customer's current site and suggests the strategy -
 * only into fields that are still empty, so nothing written by hand is lost - and what to ask the customer.
 */
function FromWebsite({ s, set, domain }: { s: Strategy; set: EditStrategy; domain: string }) {
  const { siteId } = useContext(MediaContext);
  const [url, setUrl] = useState(domain);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ filled: string[]; questions: string[] } | { error: string } | null>(null);
  async function run() {
    setBusy(true);
    setRes(null);
    const r = await suggestStrategy(siteId, url).catch(() => ({ ok: false as const, error: "Kunne ikke få fat i nextviewAI." }));
    setBusy(false);
    if (!r.ok) return setRes({ error: r.error });
    const g = r.strategy;
    // Only fields still empty, and only what nextviewAI actually found. (Decided from what is shown now: the update itself runs later.)
    const fills: [string, (d: Strategy) => boolean, (d: Strategy) => void, boolean][] = [
      ["målgruppe", (d) => !d.audience.trim(), (d) => (d.audience = g.audience), Boolean(g.audience.trim())],
      ["hvad den besøgende skal gøre", (d) => !d.visitorAction.trim(), (d) => (d.visitorAction = g.visitorAction), Boolean(g.visitorAction.trim())],
      ["hurtigvalg", (d) => !d.mainAction, (d) => (d.mainAction = g.mainAction), Boolean(g.mainAction)],
      ["detaljer", (d) => !d.mainActionNote.trim(), (d) => (d.mainActionNote = g.mainActionNote), Boolean(g.mainActionNote.trim())],
      ["det særlige", (d) => !d.special.some((x) => x.trim()), (d) => (d.special = g.special), g.special.length > 0],
      ["beviser", (d) => !d.proof.trim(), (d) => (d.proof = g.proof), Boolean(g.proof.trim())],
      ["stemme", (d) => !d.voice.trim(), (d) => (d.voice = g.voice), Boolean(g.voice.trim())],
      ["søgeord", (d) => !d.keywords.some((x) => x.trim()), (d) => (d.keywords = g.keywords), g.keywords.length > 0],
    ];
    const filled = fills.filter(([, empty, , found]) => found && empty(s)).map(([name]) => name);
    set((d) => fills.forEach(([, empty, put, found]) => found && empty(d) && put(d)));
    setRes({ filled, questions: g.questions });
  }
  return (
    <Group title="Hent fra kundens hjemmeside" hint="nextviewAI læser kundens nuværende side og udfylder kun de felter, der er tomme - ud fra det, der står der. Tjek det, og spørg kunden om resten.">
      <div className="flex gap-1.5">
        <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="kundens-side.dk" aria-label="Kundens nuværende hjemmeside" />
        <button type="button" className={`${blueBtn} flex-none whitespace-nowrap`} disabled={busy || !url.trim()} onClick={run}>
          {busy ? "Læser…" : "Hent"}
        </button>
      </div>
      {res && "error" in res && <p className="text-[12px] text-[#b3261e]">{res.error}</p>}
      {res && "filled" in res && (
        <div className="space-y-1.5 text-[13px] leading-snug text-[#3a3a3c]">
          <p>{res.filled.length ? `Udfyldt: ${res.filled.join(", ")}.` : "Alle felterne var udfyldt i forvejen - intet er ændret."}</p>
          {res.questions.length > 0 && (
            <div className="rounded-lg bg-[#f9f9fb] p-2 ring-1 ring-black/[.05]">
              <span className="font-medium">Spørg kunden:</span>
              <ul className="ml-4 list-disc">
                {res.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Group>
  );
}
