"use client";

import Link from "next/link";
import { useState } from "react";
import type { SiteContent } from "@/lib/sites/content";
import type { FlowStage } from "@/lib/sites/flow";
import { CHECKLIST_STATUS, checklistOf, MEETING_AGENDA, missingOf, ONBOARDING_STEPS, statusOf, type ProfileData } from "@/lib/sites/profiles";
import { MAIN_ACTIONS, type Strategy } from "@/lib/sites/strategy";
import { blockName } from "@/lib/sites/distinct";
import { TEMPLATES } from "./block-form";
import type { Edit, EditStrategy } from "./stages";
import { Intro } from "./stages";
import { Choice, Field, Fold, Group, input, smallBtn } from "./ui";

/*
 * Stage 0, Opstart: the same start for every customer (lib/sites/profiles.ts).
 * The seven steps from day 1 with where the site is, the branch profile as
 * a head start (main action, schema type, sitemap, the front page's order,
 * the branch's requirements, two directions), the kick-off meeting and the
 * checklist of what we need from the customer - each item Mangler, Modtaget
 * or Ikke relevant. Everything is saved with the site's strategy.
 */

export type ProfileOption = ProfileData & { key: string };

const today = () => new Date().toISOString().slice(0, 10);

export function OnboardingStage(props: { s: Strategy; set: EditStrategy; c: SiteContent; edit: Edit; profiles: ProfileOption[]; done: Record<FlowStage, boolean>; liveAt: string | null; designApprovedBy?: string | null }) {
  const { s, set, c, edit, profiles, done, liveAt, designApprovedBy } = props;
  const ob = s.onboarding;
  const list = checklistOf(ob);
  const missing = missingOf(ob);
  const profile = profiles.find((p) => p.key === s.profile) ?? null;
  const [pick, setPick] = useState(s.profile || "");
  const [newItem, setNewItem] = useState("");
  const [now] = useState(() => Date.now());

  const handled = (area: string) => list.filter((i) => i.area === area).every((i) => statusOf(ob, i.key) !== "mangler");
  const liveDays = liveAt ? Math.floor((now - Date.parse(liveAt)) / 86_400_000) : null;
  const stepDone: Record<string, boolean> = {
    moede: Boolean(ob.meeting),
    adgange: handled("Adgange"),
    analyse: s.keywords.length > 0 && Boolean(s.competitors.trim()),
    struktur: Boolean(ob.structureApproved),
    design: done.design && done.indhold,
    feedback: Boolean(ob.designApproved) || Boolean(designApprovedBy),
    lancering: liveDays !== null && liveDays >= 30,
  };
  const current = ONBOARDING_STEPS.find((x) => !stepDone[x.key])?.key;

  const applyProfile = (p: ProfileOption) => {
    set((d) => {
      d.profile = p.key;
      const have = new Set(d.onboarding.extra.map((x) => x.key));
      d.onboarding.extra = [...d.onboarding.extra, ...p.checklist.filter((x) => !have.has(x.key))];
      if (!d.mainAction && p.mainAction) d.mainAction = p.mainAction;
    });
    edit((d) => {
      if (!d.business.kind || d.business.kind === "LocalBusiness") d.business.kind = p.schemaKind;
    });
  };
  const missingPages = profile ? profile.sitemap.filter((x) => !c.pages.some((pg) => pg.slug === x.slug)) : [];
  const addPages = () =>
    edit((d) => {
      let order = Math.max(0, ...d.pages.map((pg) => pg.nav?.order ?? 0));
      for (const x of missingPages) d.pages.push({ slug: x.slug, title: x.name, description: "", nav: { label: x.name.slice(0, 30), order: ++order }, blocks: [TEMPLATES.hero.make()] });
    });
  const front = c.pages.find((pg) => pg.slug === "");
  const frontBlocks = profile ? profile.front.filter((x) => x.block && TEMPLATES[x.block]) : [];
  const buildFront = () =>
    edit((d) => {
      const f = d.pages.find((pg) => pg.slug === "");
      if (!f) return;
      const keepHero = f.blocks[0]?.type === "hero" ? [f.blocks[0]] : [];
      f.blocks = [...keepHero, ...frontBlocks.slice(keepHero.length && frontBlocks[0]?.block === "hero" ? 1 : 0).map((x) => TEMPLATES[x.block].make())];
    });
  const setItem = (key: string, patch: Partial<{ status: (typeof CHECKLIST_STATUS)[number][0]; note: string }>) =>
    set((d) => {
      const was = d.onboarding.items[key] ?? { status: "mangler", note: "" };
      d.onboarding.items[key] = { ...was, ...patch };
    });
  const areas = [...new Set(list.map((i) => i.area))];

  return (
    <>
      <Intro>Hver ny hjemmeside starter på samme måde: et opstartsmøde, en brancheprofil som forspring og en tjekliste over det, vi skal have fra kunden. Opstart er færdig, når mødet er holdt, profilen er valgt, og intet på listen mangler.</Intro>

      <Group title="Forløbet" hint="Første side er live efter cirka 6 uger. Lancering, når kunden har godkendt.">
        <ol className="space-y-2.5">
          {ONBOARDING_STEPS.map((x, i) => (
            <li key={x.key} className="flex gap-3">
              <span className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full text-[12px] font-semibold ${stepDone[x.key] ? "bg-[#34c759] text-white" : x.key === current ? "bg-[#0071e3] text-white" : "bg-[#f2f2f7] text-[#6e6e73]"}`}>{stepDone[x.key] ? "✓" : i + 1}</span>
              <div className="min-w-0">
                <div className="text-[15px] font-medium">
                  {x.name} <span className="font-normal text-[#8e8e93]">({x.when})</span>
                </div>
                <p className="text-[13px] leading-snug text-[#6e6e73]">{x.text}</p>
                {x.key === "lancering" && liveDays !== null && liveDays < 30 && <p className="mt-0.5 text-[13px] font-medium text-[#0071e3]">Vagten: dag {liveDays + 1} af 30</p>}
              </div>
            </li>
          ))}
        </ol>
      </Group>

      <Group title="Brancheprofil" aside={<Link href="/arpo/hjemmesider/brancher" className="text-[13px] text-[#0071e3] hover:underline">Ret profilerne</Link>} hint="Profilen er et forspring, ikke en skabelon. Designet bliver altid skræddersyet til kunden.">
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${input} w-auto min-w-[220px] flex-1`} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Vælg branche</option>
            {profiles.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className={smallBtn} disabled={!pick || pick === s.profile} onClick={() => applyProfile(profiles.find((p) => p.key === pick)!)}>
            {s.profile ? "Skift til denne" : "Brug profilen"}
          </button>
        </div>
        {profile && (
          <div className="space-y-4 text-[14px]">
            <p>
              <b>Hovedhandling:</b> {profile.actions}
              {profile.mainAction && ` (sat som "${MAIN_ACTIONS.find(([k]) => k === profile.mainAction)?.[1]}" i Strategi, hvis den var tom)`}. <b>Schema-type:</b> {profile.schemaKind}
            </p>
            {profile.sitemap.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <b>Sidekort</b>
                  <button type="button" className={smallBtn} disabled={!missingPages.length} onClick={addPages}>
                    {missingPages.length ? `Læg ${missingPages.length} sider ind` : "Siderne er lagt ind"}
                  </button>
                </div>
                <ul className="space-y-0.5 text-[13px]">
                  {profile.sitemap.map((x) => (
                    <li key={x.slug}>
                      /{x.slug} <span className="text-[#1d1d1f]">{x.name}</span>
                      {x.note && <span className="text-[#8e8e93]">: {x.note}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {profile.front.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <b>Forsiden på mobil, i rækkefølge</b>
                  <button type="button" className={smallBtn} disabled={!frontBlocks.length || (front?.blocks.length ?? 0) > 2} onClick={buildFront} title={(front?.blocks.length ?? 0) > 2 ? "Forsiden har allerede blokke" : undefined}>
                    Byg forsiden sådan
                  </button>
                </div>
                <ol className="list-decimal space-y-0.5 pl-5 text-[13px]">
                  {profile.front.map((x, i) => (
                    <li key={i}>
                      {x.label}
                      {x.block && <span className="text-[#8e8e93]"> ({blockName(x.block)})</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {profile.requirements.length > 0 && (
              <Fold title={<b>Branchens krav ({profile.requirements.length})</b>}>
                <p className="text-[12px] text-[#8e8e93]">Tjekkes altid med kunden.</p>
                <ul className="list-disc space-y-1 pl-5 text-[13px]">
                  {profile.requirements.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </Fold>
            )}
            {(profile.directions.length > 0 || profile.avoid) && (
              <Fold title={<b>To retninger vi viser</b>}>
                <ul className="space-y-1 text-[13px]">
                  {profile.directions.map((x) => (
                    <li key={x.name}>
                      <b>{x.name}:</b> {x.note}
                    </li>
                  ))}
                </ul>
                {profile.avoid && (
                  <p className="text-[13px]">
                    <b>Det undgår vi:</b> {profile.avoid}
                  </p>
                )}
              </Fold>
            )}
            {profile.references.length > 0 && (
              <Fold title={<b>Lignende sider til opstartsmødet</b>}>
                <ul className="space-y-1.5 text-[13px]">
                  {profile.references.map((x) => (
                    <li key={x.name}>
                      <b>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer" className="text-[#0071e3] hover:underline">{x.name}</a> : x.name}:</b> {x.note}
                    </li>
                  ))}
                </ul>
                <p className="text-[12px] text-[#8e8e93]">Kunden tager desuden 1-2 sider med, de selv kan lide.</p>
              </Fold>
            )}
            {profile.integrations && (
              <p className="text-[13px]">
                <b>Integrationer:</b> {profile.integrations}
              </p>
            )}
          </div>
        )}
      </Group>

      <Group title="Opstartsmødet">
        <Field title="Holdt den">
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" className={`${input} w-auto`} value={ob.meeting} onChange={(e) => set((d) => void (d.onboarding.meeting = e.target.value))} />
            {!ob.meeting && (
              <button type="button" className={smallBtn} onClick={() => set((d) => void (d.onboarding.meeting = today()))}>
                I dag
              </button>
            )}
          </div>
        </Field>
        <Fold title={<span>Dagsorden (60 min)</span>}>
          <ul className="space-y-1 text-[13px]">
            {MEETING_AGENDA.map(([t, x]) => (
              <li key={x}>
                <b>{t}:</b> {x}
              </li>
            ))}
          </ul>
        </Fold>
      </Group>

      <Group title={`Det skal vi have fra kunden${missing.length ? ` (${missing.length} mangler)` : ""}`} hint="Adgange gives som bruger-adgang i de enkelte systemer, aldrig som adgangskoder i mail eller chat.">
        {areas.map((area) => (
          <div key={area} className="space-y-2">
            <h4 className="text-[13px] font-semibold text-[#6e6e73]">{area}</h4>
            {list
              .filter((i) => i.area === area)
              .map((i) => {
                const st = statusOf(ob, i.key);
                const own = ob.extra.some((x) => x.key === i.key);
                return (
                  <div key={i.key} className={`space-y-1.5 rounded-xl p-2.5 ${st === "mangler" ? "bg-[#ff9500]/[.06]" : "bg-[#f9f9fb]"}`}>
                    <div>
                      <div className="text-[14px] font-medium">{i.what}</div>
                      {i.why && <div className="text-[12px] text-[#8e8e93]">{i.why}</div>}
                    </div>
                    <Choice value={st} options={CHECKLIST_STATUS} onChange={(v) => setItem(i.key, { status: v })} />
                    <div className="flex items-center gap-2">
                      <input className={`${input} py-1.5 text-[13px]`} placeholder="Note (fx hvem der giver adgang, eller hvornår)" value={ob.items[i.key]?.note ?? ""} onChange={(e) => setItem(i.key, { note: e.target.value })} />
                      {own && (
                        <button type="button" className="flex-none text-[12px] text-[#8e8e93] hover:text-[#ff3b30]" onClick={() => set((d) => void ((d.onboarding.extra = d.onboarding.extra.filter((x) => x.key !== i.key)), delete d.onboarding.items[i.key]))}>
                          Fjern
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        ))}
        <div className="flex gap-2">
          <input className={input} placeholder="Eget punkt til denne kunde" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
          <button
            type="button"
            className={smallBtn}
            disabled={!newItem.trim()}
            onClick={() => {
              const what = newItem.trim().slice(0, 200);
              set((d) => void d.onboarding.extra.push({ key: `eget-${Date.now().toString(36)}`, area: "Andet", what, why: "" }));
              setNewItem("");
            }}
          >
            Tilføj
          </button>
        </div>
      </Group>

      <Group title="Kundens godkendelser" hint="Hvem hos kunden der godkendte, og hvornår. Én person godkender, så vi ikke får fem stemmer.">
        <Field title="Sidestruktur og søgeord godkendt">
          <input className={input} placeholder="Navn og dato" value={ob.structureApproved} onChange={(e) => set((d) => void (d.onboarding.structureApproved = e.target.value))} />
        </Field>
        <Field title="Design og sider godkendt">
          {designApprovedBy ? (
            <p className="text-[14px] text-[#1e7a36]">Godkendt af {designApprovedBy} på kundens login (Design, Med kunden).</p>
          ) : (
            <input className={input} placeholder="Navn og dato" value={ob.designApproved} onChange={(e) => set((d) => void (d.onboarding.designApproved = e.target.value))} />
          )}
        </Field>
      </Group>
    </>
  );
}
