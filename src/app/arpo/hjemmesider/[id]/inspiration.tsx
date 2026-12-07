"use client";

import { useEffect, useState, useTransition } from "react";
import type { SiteBlock, SiteContent } from "@/lib/sites/content";
import { BLOCK_NAMES } from "@/lib/sites/distinct";
import { mixIsCopy, pageSlug, themeFromInspiration, type Inspiration, type InspirationResult, type MixSources } from "@/lib/sites/inspiration";
import type { Strategy } from "@/lib/sites/strategy";
import { TEMPLATES } from "./block-form";
import type { Edit, EditStrategy } from "./stages";
import { Intro } from "./stages";
import { Field, Fold, Group, IconBtn, ICONS, input, smallBtn } from "./ui";

/*
 * Inspiration in the Design stage: the sites the customer likes, read by Arpo
 * (api/sites/[id]/inspiration) and described in four parts - structure,
 * design, functions, tone - and the mix: the structure from one site, the
 * design from another, functions from any of them and the tone from a fourth,
 * put into this site as a new direction, pages, the front page's order and
 * blocks. Principles only: nothing of the other sites' text or pictures comes
 * along, the customer's own colour is the accent, and the særpræg check goes
 * red when the structure and the design are the same site's.
 */

const blockName = (b: string) => BLOCK_NAMES[b] ?? b;
type Done = Inspiration & { result: InspirationResult };

export function InspirationStage({ siteId, c, edit, s, set, initial }: { siteId: string; c: SiteContent; edit: Edit; s: Strategy; set: EditStrategy; initial: Inspiration[] }) {
  const [list, setList] = useState(initial);
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const done = list.filter((x): x is Done => x.status === "DONE" && Boolean(x.result));
  const hosts = done.map((x) => x.host);
  const pick = (h: string) => (hosts.includes(h) ? h : "");
  // What has been picked here ("" = none); until then: what was used last time, else two different sites.
  const [chosen, setChosen] = useState<Partial<MixSources>>({});
  const structure = chosen.structure ?? (pick(s.mix.structure) || hosts[0] || "");
  const mixSel: MixSources = { structure, design: chosen.design ?? (pick(s.mix.design) || hosts.find((h) => h !== structure) || ""), tone: chosen.tone ?? pick(s.mix.tone) };
  const [funcs, setFuncs] = useState<string[]>([]);
  const running = list.some((x) => x.status === "RUNNING");

  const reload = () =>
    fetch(`/api/sites/${siteId}/inspiration`)
      .then((r) => (r.ok ? r.json() : null))
      .then((rows: Inspiration[] | null) => rows && setList(rows))
      .catch(() => {});
  // While a site is being read: ask again every few seconds.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only reads siteId
  }, [running, siteId]);

  const read = () =>
    start(async () => {
      setMsg(null);
      const res = await fetch(`/api/sites/${siteId}/inspiration`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) })
        .then((r) => r.json())
        .catch(() => ({ error: "Det gik ikke. Prøv igen." }));
      if (res.error) return setMsg({ ok: false, text: res.error });
      setUrl("");
      setMsg({ ok: true, text: "Siden læses nu. Det tager to til fire minutter." });
      await reload();
    });
  const remove = (id: string) =>
    start(async () => {
      await fetch(`/api/sites/${siteId}/inspiration?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
      await reload();
    });

  const of = (h: string) => done.find((x) => x.host === h)?.result ?? null;
  const struct = of(mixSel.structure);
  const design = of(mixSel.design);
  const tone = of(mixSel.tone);
  const copy = mixIsCopy(mixSel);
  const remember = (part: keyof MixSources) => set((d) => void (d.mix = { ...d.mix, [part]: mixSel[part] }));
  const allFuncs = done.flatMap((x) => x.result.functions.map((f) => ({ ...f, host: x.host, key: `${x.host}|${f.name}` })));
  const front = c.pages.find((p) => p.slug === "");
  const newPages = struct ? struct.structure.pages.filter((p) => pageSlug(p.name) && !["forside", "hjem", "home"].includes(pageSlug(p.name)) && !c.pages.some((pg) => pg.slug === pageSlug(p.name))) : [];
  const frontOrder = struct ? struct.structure.front.filter((f) => f.block !== "andet" && TEMPLATES[f.block]) : [];

  const makeDirection = () => {
    if (!design) return;
    edit((d) => {
      const base = `mix-${mixSel.design.replace(/[^a-z0-9]+/gi, "-")}`.slice(0, 24).toLowerCase();
      let k = base;
      for (let n = 2; d.themes[k]; n++) k = `${base}-${n}`;
      d.themes[k] = themeFromInspiration(design.design, mixSel.design, s.brandColors[0], mixSel.structure);
      d.theme = k;
    });
    remember("design");
    setMsg({ ok: true, text: "Retningen er lavet og valgt. Finjustér den under Retninger og stil." });
  };
  const addPages = () => {
    edit((d) => {
      let order = Math.max(0, ...d.pages.map((p) => p.nav?.order ?? 0));
      for (const p of newPages) d.pages.push({ slug: pageSlug(p.name), title: p.name, description: "", nav: { label: p.name.slice(0, 30), order: ++order }, blocks: [TEMPLATES.hero.make()] });
    });
    remember("structure");
  };
  const buildFront = () => {
    if ((front?.blocks.length ?? 0) > 2 && !confirm("Forsiden bygges om i den nye rækkefølge. Blokke, der allerede er skrevet, bliver genbrugt, og resten lægges nederst. Fortsæt?")) return;
    const have = [...(front?.blocks ?? [])];
    const fresh = frontOrder.filter((x) => {
      const i = have.findIndex((b) => b.type === x.block);
      if (i < 0) return true;
      have.splice(i, 1);
      return false;
    }).length;
    edit((d) => {
      const f = d.pages.find((p) => p.slug === "");
      if (!f) return;
      const left = [...f.blocks];
      const next: SiteBlock[] = frontOrder.map((x) => {
        const i = left.findIndex((b) => b.type === x.block);
        return i >= 0 ? left.splice(i, 1)[0] : TEMPLATES[x.block].make();
      });
      f.blocks = [...next, ...left];
    });
    remember("structure");
    setMsg({ ok: true, text: `Forsiden følger nu ${mixSel.structure}.${fresh ? ` ${fresh} nye blokke er tomme: udfyld dem under Indhold. Forhåndsvisningen viser, hvad der mangler, indtil de er udfyldt.` : ""}` });
  };
  const addFunctions = () => {
    const chosen = allFuncs.filter((f) => funcs.includes(f.key));
    const blocks = chosen.filter((f) => f.block !== "mangler" && TEMPLATES[f.block]);
    const missing = chosen.filter((f) => f.block === "mangler");
    if (blocks.length)
      edit((d) => {
        const f = d.pages.find((p) => p.slug === "");
        if (!f) return;
        // Before the closing contact or call to action, if the page ends with one.
        const end = f.blocks.length && ["contact", "cta"].includes(f.blocks[f.blocks.length - 1].type) ? f.blocks.length - 1 : f.blocks.length;
        f.blocks.splice(end, 0, ...blocks.filter((x) => !f.blocks.some((b) => b.type === x.block)).map((x) => TEMPLATES[x.block].make()));
      });
    if (missing.length) set((d) => void (d.wishes = [d.wishes.trim(), ...missing.map((m) => `${m.name} (som på ${m.host}): ${m.what}`)].filter(Boolean).join("\n").slice(0, 1000)));
    setFuncs([]);
    setMsg({ ok: true, text: `${blocks.length ? `${blocks.length} blokke er lagt på forsiden: udfyld dem under Indhold. ` : ""}${missing.length ? `${missing.length} er skrevet på ønskelisten under Strategi, da motoren ikke kan dem endnu.` : ""}`.trim() });
  };
  const useTone = () => {
    if (!tone) return;
    const line = `Tonen: ${tone.tone.words.join(", ")}. ${tone.tone.description}`;
    set((d) => void (d.voice = d.voice.trim() ? `${d.voice.trim()}\n${line}`.slice(0, 600) : line.slice(0, 600)));
    remember("tone");
    setMsg({ ok: true, text: "Tonen er skrevet ind under Strategi, Sådan taler de." });
  };

  return (
    <>
      <Intro>Sider, kunden kan lide, læst og beskrevet af nextviewAI: opbygning, design, funktioner og tone. Bland dem, fx opbygningen fra én, designet fra en anden og en funktion fra en tredje. Vi låner principperne, aldrig tekster, billeder eller logoer, og kundens egen farve bliver accenten.</Intro>

      <Group title={`Sider, kunden kan lide (${list.length})`} hint="Konkurrenter eller noget helt andet. Arpo læser op til 20 sider, som Google gør, og tager billeder af forsiden og de 3 vigtigste undersider. Billederne bruges kun til beskrivelsen og gemmes ikke.">
        <div className="flex flex-wrap gap-2">
          <input className={`${input} min-w-[180px] flex-1`} placeholder="firma.dk" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && url.trim() && read()} />
          <button type="button" className={smallBtn} disabled={pending || !url.trim()} onClick={read}>
            Læs siden
          </button>
        </div>
        {msg && <p className={`text-[13px] ${msg.ok ? "text-[#1e7a36]" : "text-[#ff3b30]"}`}>{msg.text}</p>}
        {list.map((x) => (
          <Fold
            key={x.id}
            title={
              <span className="block min-w-0">
                <span className="block text-[14px] font-medium">{x.host}</span>
                <span className={`block text-[12px] font-normal ${x.status === "FAILED" ? "text-[#ff3b30]" : "text-[#6e6e73]"}`}>{x.status === "RUNNING" ? "Læser siden …" : x.status === "FAILED" ? (x.error ?? "Kunne ikke læses") : x.result?.summary}</span>
              </span>
            }
            aside={<IconBtn d={ICONS.trash} title="Fjern" danger onClick={() => remove(x.id)} />}
          >
            {x.result && <Analysis r={x.result} url={x.url} />}
          </Fold>
        ))}
      </Group>

      {done.length > 0 && (
        <Group title="Mixet" hint="Vælg, hvor hver del skal komme fra, og læg den ind. Alt kan rettes bagefter.">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                ["structure", "Opbygning fra"],
                ["design", "Design fra"],
                ["tone", "Tone fra"],
              ] as const
            ).map(([k, t]) => (
              <Field key={k} title={t}>
                <select className={input} value={mixSel[k]} onChange={(e) => setChosen((m) => ({ ...m, [k]: e.target.value }))}>
                  <option value="">Ingen</option>
                  {hosts.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          {copy && <p className="text-[13px] text-[#ff3b30]">Opbygning og design fra den samme side er en kopi. Vælg dem fra hver sin side.</p>}

          <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
            <p className="text-[13px] font-semibold">Design{design ? ` som ${mixSel.design}` : ""}</p>
            {design ? (
              <>
                <Swatches d={design} brand={s.brandColors[0]} />
                <button type="button" className={smallBtn} disabled={copy} onClick={makeDirection}>
                  Lav retningen{s.brandColors[0] ? " i kundens farve" : ""}
                </button>
              </>
            ) : (
              <p className="text-[13px] text-[#8e8e93]">Vælg en side under Design fra.</p>
            )}
          </div>

          <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
            <p className="text-[13px] font-semibold">Opbygning{struct ? ` som ${mixSel.structure}` : ""}</p>
            {struct ? (
              <>
                <p className="text-[13px] text-[#3a3a3c]">Forsiden: {frontOrder.map((f) => blockName(f.block)).join(", ") || "ingen blokke, motoren kender"}</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={smallBtn} disabled={copy || !frontOrder.length} onClick={buildFront}>
                    Byg forsiden i den rækkefølge
                  </button>
                  <button type="button" className={smallBtn} disabled={copy || !newPages.length} onClick={addPages}>
                    {newPages.length ? `Læg ${newPages.length} sider ind (${newPages.map((p) => p.name).join(", ")})` : "Siderne findes allerede"}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[13px] text-[#8e8e93]">Vælg en side under Opbygning fra.</p>
            )}
          </div>

          <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
            <p className="text-[13px] font-semibold">Funktioner fra alle siderne</p>
            {allFuncs.length ? (
              <div className="space-y-1">
                {allFuncs.map((f) => (
                  <label key={f.key} className="flex items-start gap-2 text-[13px]">
                    <input type="checkbox" className="mt-0.5" checked={funcs.includes(f.key)} onChange={(e) => setFuncs((x) => (e.target.checked ? [...x, f.key] : x.filter((y) => y !== f.key)))} />
                    <span>
                      <b className="font-medium">{f.name}</b> <span className="text-[#6e6e73]">({f.host})</span>
                      <span className={`block text-[12px] ${f.block === "mangler" ? "text-[#ff9500]" : "text-[#6e6e73]"}`}>{f.block === "mangler" ? "Motoren kan det ikke endnu: kommer på ønskelisten" : `Bliver til: ${blockName(f.block)}`}</span>
                    </span>
                  </label>
                ))}
                <button type="button" className={smallBtn} disabled={!funcs.length} onClick={addFunctions}>
                  Tilføj {funcs.length || ""} valgte
                </button>
              </div>
            ) : (
              <p className="text-[13px] text-[#8e8e93]">Ingen funktioner fundet ud over tekst.</p>
            )}
          </div>

          <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
            <p className="text-[13px] font-semibold">Tone{tone ? ` som ${mixSel.tone}` : ""}</p>
            {tone ? (
              <>
                <p className="text-[13px] text-[#3a3a3c]">
                  {tone.tone.words.join(", ")}. {tone.tone.description}
                </p>
                <button type="button" className={smallBtn} onClick={useTone}>
                  Skriv tonen ind i strategien
                </button>
              </>
            ) : (
              <p className="text-[13px] text-[#8e8e93]">Valgfri. Kundens egen måde at tale på går altid forud.</p>
            )}
          </div>
        </Group>
      )}
    </>
  );
}

function Swatches({ d, brand }: { d: InspirationResult; brand?: string }) {
  const c = d.design.colors;
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1">
        {[c.background, c.surface, c.soft, c.ink, c.muted, brand ?? c.accent, c.dark].map((x, i) => (
          <span key={i} className="h-6 flex-1 rounded-md ring-1 ring-black/[.08]" style={{ background: x }} title={x} />
        ))}
      </div>
      <p className="text-[12px] text-[#6e6e73]">
        Overskrifter i {d.design.headingFont} ({d.design.headingWeight}), tekst i {d.design.bodyFont}. {d.design.density === "airy" ? "Meget luft" : d.design.density === "compact" ? "Tæt" : "Normal luft"}, {d.design.buttonRadius >= 999 ? "pilleknapper" : d.design.buttonRadius === 0 ? "skarpe hjørner" : `${d.design.buttonRadius} px hjørner`}.{brand ? ` Accenten bliver kundens farve ${brand}.` : ""}
      </p>
    </div>
  );
}

function Analysis({ r, url }: { r: InspirationResult; url: string }) {
  return (
    <div className="space-y-3 text-[13px]">
      {r.strengths.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4">
          {r.strengths.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      <div>
        <p className="font-semibold">Opbygning</p>
        <p className="text-[#3a3a3c]">Sider: {r.structure.pages.map((p) => p.name).join(", ") || "ingen fundet"}</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[#3a3a3c]">
          {r.structure.front.map((f, i) => (
            <li key={i}>
              {f.section} <span className="text-[#8e8e93]">({f.block === "andet" ? "ingen blok" : blockName(f.block)})</span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <p className="font-semibold">Design</p>
        <Swatches d={r} />
        <p className="mt-1 text-[#3a3a3c]">
          {r.design.feel.join(", ")}. {r.design.imagery}
        </p>
        {r.design.fontsSeen && <p className="text-[12px] text-[#8e8e93]">Skrift på siden: {r.design.fontsSeen}</p>}
      </div>
      <div>
        <p className="font-semibold">Funktioner</p>
        {r.functions.length ? (
          <ul className="space-y-0.5 text-[#3a3a3c]">
            {r.functions.map((f) => (
              <li key={f.name}>
                {f.name}: {f.what} <span className={f.block === "mangler" ? "text-[#ff9500]" : "text-[#8e8e93]"}>({f.block === "mangler" ? "mangler i motoren" : blockName(f.block)})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[#8e8e93]">Ingen ud over tekst.</p>
        )}
      </div>
      <div>
        <p className="font-semibold">Tone</p>
        <p className="text-[#3a3a3c]">
          {r.tone.words.join(", ")}. {r.tone.description}
        </p>
      </div>
      <a className="text-[#0071e3] underline" href={url} target="_blank" rel="noreferrer noopener">
        Åbn siden
      </a>
    </div>
  );
}
