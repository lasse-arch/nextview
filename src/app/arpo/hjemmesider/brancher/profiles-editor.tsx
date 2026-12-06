"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteSiteProfile, saveSiteProfile } from "@/lib/actions/site-profiles";
import { DEFAULT_PROFILES, type ProfileData } from "@/lib/sites/profiles";
import { MAIN_ACTIONS } from "@/lib/sites/strategy";
import { BLOCK_NAMES } from "@/lib/sites/distinct";
import { Area, blueBtn, Field, Group, IconBtn, ICONS, input, Lines, smallBtn } from "../[id]/ui";

type Profile = ProfileData & { key: string };

/** A list of small objects as rows of fields, with add, move and delete. */
function Rows<T extends Record<string, string>>({ value, onChange, fields, blank }: { value: T[]; onChange: (v: T[]) => void; fields: { key: keyof T & string; label: string; width?: string; options?: [string, string][] }[]; blank: T }) {
  const set = (i: number, k: keyof T, v: string) => onChange(value.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i: number, d: number) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-2">
      {value.map((row, i) => (
        <div key={i} className="flex flex-wrap items-start gap-1.5 rounded-xl bg-[#f9f9fb] p-2">
          {fields.map((f) => (
            <div key={f.key} className={f.width ? `w-full sm:w-auto sm:flex-none ${f.width}` : "min-w-[160px] flex-1"}>
              {f.options ? (
                <select className={`${input} py-1.5 text-[13px]`} value={row[f.key]} onChange={(e) => set(i, f.key, e.target.value)} aria-label={f.label}>
                  {f.options.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input className={`${input} py-1.5 text-[13px]`} placeholder={f.label} aria-label={f.label} value={row[f.key]} onChange={(e) => set(i, f.key, e.target.value)} />
              )}
            </div>
          ))}
          <span className="flex flex-none">
            <IconBtn d={ICONS.up} title="Flyt op" disabled={i === 0} onClick={() => move(i, -1)} />
            <IconBtn d={ICONS.down} title="Flyt ned" disabled={i === value.length - 1} onClick={() => move(i, 1)} />
            <IconBtn d={ICONS.trash} title="Slet" danger onClick={() => onChange(value.filter((_, j) => j !== i))} />
          </span>
        </div>
      ))}
      <button type="button" className={smallBtn} onClick={() => onChange([...value, { ...blank }])}>
        + Tilføj
      </button>
    </div>
  );
}

const BLOCKS: [string, string][] = [["", "Ingen blok (fx bunden)"], ...Object.entries(BLOCK_NAMES)];
const AREAS: [string, string][] = ["Praktisk", "Adgange", "Brand", "Indhold", "SEO", "Jura", "Inspiration", "Andet"].map((a) => [a, a]);

export function ProfilesEditor({ profiles }: { profiles: Profile[] }) {
  const router = useRouter();
  const [key, setKey] = useState(profiles[0]?.key ?? "");
  const [draft, setDraft] = useState<Profile | null>(profiles[0] ? structuredClone(profiles[0]) : null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newKey, setNewKey] = useState("");
  const [newName, setNewName] = useState("");
  const [pending, start] = useTransition();
  const saved = profiles.find((p) => p.key === key);
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));

  const open = (k: string) => {
    if (dirty && !confirm("Du har ændringer, der ikke er gemt. Skift alligevel?")) return;
    const p = profiles.find((x) => x.key === k);
    setKey(k);
    setDraft(p ? structuredClone(p) : null);
    setMsg(null);
  };
  const up = (fn: (d: Profile) => void) =>
    setDraft((d) => {
      if (!d) return d;
      const next = structuredClone(d);
      fn(next);
      return next;
    });
  const save = (p: Profile, after?: () => void) =>
    start(async () => {
      const { key: k, ...data } = p;
      const res = await saveSiteProfile(k, data);
      setMsg(res.ok ? { ok: true, text: "Gemt." } : { ok: false, text: res.error });
      if (res.ok) {
        after?.();
        router.refresh();
      }
    });

  return (
    <div className="grid gap-5 md:grid-cols-[220px_1fr]">
      <div className="space-y-3">
        <ul className="space-y-0.5">
          {profiles.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => open(p.key)} className={`w-full rounded-[9px] px-2.5 py-1.5 text-left text-[14px] ${p.key === key ? "bg-white font-medium shadow-[0_1px_3px_rgba(0,0,0,.08)]" : "hover:bg-black/[.04]"}`}>
                {p.name}
                <span className="block text-[12px] font-normal text-[#8e8e93]">{p.schemaKind}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-1.5 rounded-xl bg-white p-3 ring-1 ring-black/[.04]">
          <div className="text-[13px] font-medium">Ny branche</div>
          <p className="text-[12px] text-[#8e8e93]">Starter som en kopi af den profil, der er åben nu.</p>
          <input className={`${input} py-1.5 text-[13px]`} placeholder="Navn, fx Tandlæge" value={newName} onChange={(e) => (setNewName(e.target.value), setNewKey(e.target.value.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)))} />
          <button
            type="button"
            className={smallBtn}
            disabled={pending || !newName.trim() || newKey.length < 2 || profiles.some((p) => p.key === newKey)}
            onClick={() => {
              const base = draft ?? profiles[0];
              const p: Profile = { ...structuredClone(base), key: newKey, name: newName.trim(), checklist: base.checklist.map((c) => ({ ...c, key: c.key.replace(/^[a-z0-9]+-/, `${newKey}-`) })) };
              save(p, () => {
                setKey(newKey);
                setDraft(p);
                setNewName("");
                setNewKey("");
              });
            }}
          >
            Opret
          </button>
        </div>
      </div>

      {draft ? (
        <div className="space-y-5">
          <Group title="Profilen">
            <Field title="Navn">
              <input className={input} value={draft.name} onChange={(e) => up((d) => void (d.name = e.target.value))} />
            </Field>
            <Field title="Hovedhandlinger" hint="Knapperne i mobilens bundbjælke, og det vi måler som mål.">
              <input className={input} value={draft.actions} onChange={(e) => up((d) => void (d.actions = e.target.value))} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Hovedhandling i Strategi">
                <select className={input} value={draft.mainAction} onChange={(e) => up((d) => void (d.mainAction = e.target.value as Profile["mainAction"]))}>
                  <option value="">Ingen</option>
                  {MAIN_ACTIONS.map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              </Field>
              <Field title="Schema-type" hint="schema.org, fx LegalService, School, Restaurant.">
                <input className={input} value={draft.schemaKind} onChange={(e) => up((d) => void (d.schemaKind = e.target.value.replace(/[^A-Za-z]/g, "")))} />
              </Field>
            </div>
          </Group>
          <Group title="Sidekort" hint="De sider, branchen næsten altid har, og de sidetyper der vinder i Google (fx én side pr. speciale).">
            <Rows value={draft.sitemap} onChange={(v) => up((d) => void (d.sitemap = v))} blank={{ slug: "", name: "", note: "" }} fields={[{ key: "slug", label: "adresse", width: "sm:w-[130px]" }, { key: "name", label: "Navn", width: "sm:w-[160px]" }, { key: "note", label: "Hvorfor" }]} />
          </Group>
          <Group title="Forsiden på mobil" hint="Blokkene i den rækkefølge, de står på telefonen. Blokken er den, der lægges ind med &quot;Byg forsiden sådan&quot;.">
            <Rows value={draft.front} onChange={(v) => up((d) => void (d.front = v))} blank={{ label: "", block: "" }} fields={[{ key: "label", label: "Hvad" }, { key: "block", label: "Blok", width: "sm:w-[180px]", options: BLOCKS }]} />
          </Group>
          <Group title="Branchens krav" hint="Oplysninger og hensyn, branchen skal leve op til. Tjekkes altid med kunden.">
            <Lines value={draft.requirements} onChange={(v) => up((d) => void (d.requirements = v))} rows={5} />
          </Group>
          <Group title="Ekstra punkter i kundetjeklisten" hint="Lægges oven i den fælles tjekliste, når profilen vælges.">
            <Rows value={draft.checklist} onChange={(v) => up((d) => void (d.checklist = v.map((c, i) => ({ ...c, key: c.key || `${draft.key}-${Date.now().toString(36)}-${i}` }))))} blank={{ key: "", area: "Indhold", what: "", why: "" }} fields={[{ key: "area", label: "Område", width: "sm:w-[120px]", options: AREAS }, { key: "what", label: "Hvad" }, { key: "why", label: "Hvorfor" }]} />
          </Group>
          <Group title="Design">
            <Field title="To standardretninger">
              <Rows value={draft.directions} onChange={(v) => up((d) => void (d.directions = v))} blank={{ name: "", note: "" }} fields={[{ key: "name", label: "Navn", width: "sm:w-[170px]" }, { key: "note", label: "Kendetegn" }]} />
            </Field>
            <Field title="Det undgår vi">
              <Area value={draft.avoid} onChange={(v) => up((d) => void (d.avoid = v))} rows={2} />
            </Field>
          </Group>
          <Group title="Referencebibliotek" hint="Gode sider i branchen med vores noter om, hvad de gør godt og dårligt (også på mobil).">
            <Rows value={draft.references} onChange={(v) => up((d) => void (d.references = v))} blank={{ name: "", url: "", note: "" }} fields={[{ key: "name", label: "Navn", width: "sm:w-[150px]" }, { key: "url", label: "https://...", width: "sm:w-[180px]" }, { key: "note", label: "Det kan vi lære" }]} />
          </Group>
          <Group title="Integrationer">
            <Area value={draft.integrations} onChange={(v) => up((d) => void (d.integrations = v))} rows={2} />
          </Group>
          <div className="sticky bottom-3 flex flex-wrap items-center gap-2 rounded-2xl bg-white/90 p-3 shadow-[0_4px_20px_rgba(0,0,0,.08)] ring-1 ring-black/[.04] backdrop-blur">
            <button type="button" className={blueBtn} disabled={pending || !dirty} onClick={() => save(draft)}>
              {pending ? "Gemmer…" : "Gem profilen"}
            </button>
            {dirty && (
              <button type="button" className={smallBtn} onClick={() => setDraft(saved ? structuredClone(saved) : null)}>
                Fortryd
              </button>
            )}
            {msg && <span className={`text-[13px] ${msg.ok ? "text-[#1e7a36]" : "text-[#ff3b30]"}`}>{msg.text}</span>}
            {!(draft.key in DEFAULT_PROFILES) && (
              <button
                type="button"
                className="ml-auto text-[13px] text-[#8e8e93] hover:text-[#ff3b30]"
                onClick={() =>
                  confirm(`Slet profilen ${draft.name}? Sider, der startede fra den, beholder deres tjekliste.`) &&
                  start(async () => {
                    const res = await deleteSiteProfile(draft.key);
                    if (!res.ok) return setMsg({ ok: false, text: res.error });
                    const rest = profiles.filter((p) => p.key !== draft.key);
                    setKey(rest[0]?.key ?? "");
                    setDraft(rest[0] ? structuredClone(rest[0]) : null);
                    router.refresh();
                  })
                }
              >
                Slet profilen
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[14px] text-[#8e8e93]">Ingen profiler endnu.</p>
      )}
    </div>
  );
}
