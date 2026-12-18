"use client";

import type { SiteContent } from "@/lib/sites/content";
import { DESC_GOOD, headingOf, keywordCoverage, openLandings, SCHEMA_KINDS, TAGS, TITLE_GOOD, type SeoFinding } from "@/lib/sites/seo";
import type { Strategy } from "@/lib/sites/strategy";
import { searchConsoleStatus } from "@/lib/actions/site-seo-watch";
import { useEffect, useState } from "react";
import { NewAudit } from "../../seo/new-audit";
import { BacklinksView } from "./backlinks";
import type { Edit } from "./stages";
import { Intro } from "./stages";
import { Area, Field, Fold, Group, input, Lines, smallBtn } from "./ui";

/*
 * The "SEO og måling" stage: each page as Google shows it (and editable right
 * there), the strategy's search words against the pages, the business facts
 * the structured data and llms.txt are made from, the measuring tags (loaded
 * only after consent) and Search Console/Bing verification, and - once the
 * site is live - the full SEO analysis Arpo runs on any site.
 */

type Tags = Partial<Record<(typeof TAGS)[number]["key"], string>>;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function SeoStage({ siteId, c, edit, s, findings, liveUrl }: { siteId: string; c: SiteContent; edit: Edit; s: Strategy; findings: SeoFinding[]; liveUrl: string | null }) {
  const tags = (c.tags ?? {}) as Tags;
  const setTag = (k: keyof Tags, v: string) =>
    edit((d) => {
      const t = { ...((d.tags ?? {}) as Tags) };
      if (v.trim()) t[k] = v.trim();
      else delete t[k];
      d.tags = t;
    });
  const cover = keywordCoverage(c, s.keywords);
  const landings = openLandings(c, s);
  const hide = (slugs: string[]) => edit((d) => d.pages.forEach((p) => void (slugs.includes(p.slug) && (p.noindex = true))));
  // Sites about health or well-being (special schools, care homes, clinics) never send Meta its own click events.
  const health = /special|bosted|botilbud|klinik|psyk|behandl|terapi|sundhed/i.test(`${s.profile} ${c.business.kind ?? ""}`);
  const known = SCHEMA_KINDS.some(([k]) => k === (c.business.kind ?? "LocalBusiness"));
  const social = c.business.social ?? [];

  return (
    <>
      <Intro>Det, Google og AI-svar ser. Sitemap, robots.txt, llms.txt, kanoniske adresser og strukturerede data laver motoren selv. Her sørger vi for, at titler, beskrivelser og søgeord passer, og at målingen er sat op. Røde punkter skal rettes, gule er råd.</Intro>

      {landings.length > 0 && (
        <Group title="Kampagnesider, Google kan se" hint="Sider, der er lavet til en annonce (uden menu, brugt af en kampagne eller en kopi af en side), skal skjules for Google. Ellers konkurrerer de med jeres rigtige sider og ligner dobbeltindhold. Annoncerne virker stadig, og siden kan stadig besøges via linket.">
          {landings.map((p) => (
            <div key={p.slug} className="flex items-center justify-between gap-3 text-[14px]">
              <span className="min-w-0 truncate">/{p.slug}</span>
              <button type="button" className={smallBtn} onClick={() => hide([p.slug])}>
                Skjul for Google
              </button>
            </div>
          ))}
          {landings.length > 1 && (
            <button type="button" className={smallBtn} onClick={() => hide(landings.map((p) => p.slug))}>
              Skjul alle {landings.length}
            </button>
          )}
        </Group>
      )}

      {findings.length > 0 && (
        <Group title={`Tjek (${findings.filter((f) => f.level === "red").length} røde, ${findings.filter((f) => f.level === "yellow").length} gule)`}>
          <FindingList items={findings.slice(0, 8)} />
          {findings.length > 8 && (
            <Fold title={<span>Vis {findings.length - 8} flere</span>}>
              <FindingList items={findings.slice(8)} />
            </Fold>
          )}
        </Group>
      )}

      <Group title="Sådan ser siderne ud i Google" hint={`Titel ${TITLE_GOOD[0]}-${TITLE_GOOD[1]} tegn, beskrivelse ${DESC_GOOD[0]}-${DESC_GOOD[1]}. Sig, hvad siden giver, og brug kundens søgeord.`}>
        {c.pages.map((p, i) => (
          <Fold
            key={i}
            title={
              <span className="block min-w-0 font-normal">
                <span className="block truncate text-[12px] text-[#4d5156]">
                  {c.domain}
                  {p.slug ? ` › ${p.slug.split("/").join(" › ")}` : ""}
                </span>
                <span className="block truncate text-[17px] text-[#1a0dab]">{cut(p.title || "Ingen titel", 62)}</span>
                <span className="line-clamp-2 block text-[13px] leading-snug text-[#4d5156]">{cut(p.description || "Ingen beskrivelse", 160)}</span>
                {p.noindex && <span className="mt-0.5 block text-[12px] font-medium text-[#8e8e93]">Skjult for Google</span>}
              </span>
            }
          >
            <Field title="Titel i Google" count={{ n: p.title.length, good: TITLE_GOOD }}>
              <input className={input} value={p.title} maxLength={70} onChange={(e) => edit((d) => void (d.pages[i].title = e.target.value))} />
            </Field>
            <Field title="Beskrivelse i Google" count={{ n: p.description.length, good: DESC_GOOD }}>
              <Area value={p.description} onChange={(v) => edit((d) => void (d.pages[i].description = v.slice(0, 170)))} rows={2} />
            </Field>
            <p className="text-[12px] text-[#8e8e93]">Hovedoverskrift (H1): {headingOf(p) || "ingen, siden starter ikke med en åbning"}</p>
          </Fold>
        ))}
      </Group>

      <Group title="Søgeordene" hint="Fra strategien. Hvert søgeord bør stå i mindst én sidetitel, og helst have sin egen side.">
        {cover.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-[#6e6e73]">
                <tr>
                  <th className="py-1 pr-2 font-medium">Søgeord</th>
                  <th className="py-1 pr-2 font-medium">I titel</th>
                  <th className="py-1 pr-2 font-medium">I overskrift</th>
                  <th className="py-1 font-medium">På siden</th>
                </tr>
              </thead>
              <tbody>
                {cover.map((k) => (
                  <tr key={k.keyword} className="border-t border-black/[.05] align-top">
                    <td className="py-1.5 pr-2 font-medium">{k.keyword}</td>
                    <td className={`py-1.5 pr-2 ${k.inTitle.length ? "" : "text-[#ff9500]"}`}>{k.inTitle.join(", ") || "Ingen"}</td>
                    <td className="py-1.5 pr-2">{k.inHeading.join(", ") || "Ingen"}</td>
                    <td className={`py-1.5 ${k.anywhere.length ? "" : "text-[#ff9500]"}`}>{k.anywhere.length ? `${k.anywhere.length} ${k.anywhere.length === 1 ? "side" : "sider"}` : "Ingen"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[14px] text-[#8e8e93]">Skriv søgeordene under Strategi, så måles siderne op imod dem her.</p>
        )}
      </Group>

      <Group title="Virksomheden for Google og AI" hint="Bruges i de strukturerede data på hver side og i llms.txt.">
        <Field title="Virksomhedstype (schema.org)">
          <select className={input} value={known ? (c.business.kind ?? "LocalBusiness") : "andet"} onChange={(e) => e.target.value !== "andet" && edit((d) => void (d.business.kind = e.target.value))}>
            {SCHEMA_KINDS.map(([k, t]) => (
              <option key={k} value={k}>
                {t} ({k})
              </option>
            ))}
            <option value="andet">Anden type</option>
          </select>
          {!known && <input className={`${input} mt-1.5`} value={c.business.kind ?? ""} onChange={(e) => edit((d) => void (d.business.kind = e.target.value.replace(/[^A-Za-z]/g, "")))} />}
        </Field>
        <Field title="Om virksomheden" hint="En eller to sætninger til Google, AI-svar og bunden af siden.">
          <Area value={c.business.about} onChange={(v) => edit((d) => void (d.business.about = v.slice(0, 500)))} rows={2} />
        </Field>
        <Field title="Fakta, AI-svar kan citere (én pr. linje)" hint="Kun sande ting: priser, år, antal, priser de har vundet.">
          <Lines value={c.business.facts ?? []} onChange={(v) => edit((d) => void (d.business.facts = v.slice(0, 10)))} rows={3} />
        </Field>
        <Field title="Profiler" hint="Facebook, Instagram, LinkedIn, Google-profilen. Kobler siden til virksomheden.">
          <div className="space-y-1.5">
            {social.map((x, i) => (
              <div key={i} className="flex gap-1.5">
                <input className={`${input} w-[140px] flex-none`} placeholder="Navn" value={x.label} onChange={(e) => edit((d) => void (d.business.social![i].label = e.target.value))} />
                <input className={input} placeholder="https://" value={x.href} onChange={(e) => edit((d) => void (d.business.social![i].href = e.target.value))} />
                <button type="button" className="px-1 text-[#8e8e93] hover:text-[#ff3b30]" aria-label="Fjern" onClick={() => edit((d) => void d.business.social!.splice(i, 1))}>
                  ×
                </button>
              </div>
            ))}
            {social.length < 6 && (
              <button type="button" className={smallBtn} onClick={() => edit((d) => void (d.business.social = [...(d.business.social ?? []), { label: "", href: "" }]))}>
                + Profil
              </button>
            )}
          </div>
        </Field>
      </Group>

      <Group title="Måling og integrationer" hint="Siden tæller altid besøg uden cookies. Google, Meta og LinkedIn hentes først, når den besøgende siger ja i cookie-banneret, og formularer tælles som konverteringer.">
        {TAGS.map((t) => {
          const v = tags[t.key] ?? "";
          const bad = Boolean(v) && !t.re.test(v);
          return (
            <Field key={t.key} title={t.name} hint={bad ? `Passer ikke til formatet (${t.example}).` : t.about}>
              <input className={`${input} font-mono text-[14px] ${bad ? "ring-2 ring-[#ff3b30]" : ""}`} placeholder={t.example} value={v} onChange={(e) => setTag(t.key, e.target.value)} />
              {t.key === "googleVerification" && <SearchConsoleLink siteId={siteId} />}
            </Field>
          );
        })}
        {tags.metaPixel && (
          <label className="flex items-start gap-2 text-[13px]">
            <input
              type="checkbox"
              className="mt-0.5"
              disabled={health && !(c.tags as { metaAuto?: boolean } | undefined)?.metaAuto}
              checked={Boolean((c.tags as { metaAuto?: boolean } | undefined)?.metaAuto)}
              onChange={(e) =>
                edit((d) => {
                  const t: Record<string, unknown> = { ...(d.tags ?? {}) };
                  if (e.target.checked) t.metaAuto = true;
                  else delete t.metaAuto;
                  d.tags = t as typeof d.tags;
                })
              }
            />
            <span>
              Metas automatiske hændelser
              <span className="block text-[12px] text-[#6e6e73]">
                {health
                  ? "Ikke på sider om helbred, trivsel eller diagnoser: knapperne kan sige noget om den besøgende."
                  : "Meta måler selv klik på knapper og links (efter ja i banneret), og cookiepolitikken siger det. Slå det samme til under Automatiske hændelser i Metas Hændelsesadministrator, og slå Metas egen Lead fra der, så henvendelser ikke tælles to gange."}
              </span>
            </span>
          </label>
        )}
      </Group>

      <BacklinksView />

      <Group title="Analysen" hint="Den samme analyse, Arpo laver af alle sider: hastighed, mobil, indhold og hvad AI-tjenester ser.">
        {liveUrl ? <NewAudit initialUrl={liveUrl} compact label="Analysér den udgivne side" /> : <p className="text-[14px] text-[#8e8e93]">Kan køres, når siden er udgivet.</p>}
      </Group>
    </>
  );
}

function FindingList({ items }: { items: SeoFinding[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((f, i) => (
        <li key={i} className="flex gap-2 text-[14px]">
          <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${f.level === "red" ? "bg-[#ff3b30]" : "bg-[#ff9500]"}`} />
          {f.text}
        </li>
      ))}
    </ul>
  );
}

/** Whether Arpo already reads the site's Search Console (searchConsoleStatus), under the verification field. */
function SearchConsoleLink({ siteId }: { siteId: string }) {
  type S = Awaited<ReturnType<typeof searchConsoleStatus>>;
  const [st, setSt] = useState<S | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    searchConsoleStatus(siteId).then((r) => on && setSt(r), () => on && setSt({ state: "error" }));
    return () => {
      on = false;
    };
  }, [siteId, n]);
  const again = (
    <button type="button" className="ml-1 text-[#0071e3]" onClick={() => (setSt(null), setN((x) => x + 1))}>
      Tjek igen
    </button>
  );
  if (!st) return <p className="mt-2 text-[13px] text-[#6e6e73]">Tjekker forbindelsen til Arpo …</p>;
  if (st.state === "ok")
    return (
      <p className="mt-2 rounded-[10px] bg-[#e8f8ee] px-3 py-2 text-[13px] text-[#1d6b3a]">
        <b>Allerede forbundet gennem Arpo.</b> Arpo læser Googles tal fra <span className="font-mono">{st.property.replace(/^sc-domain:/, "")}</span> (søgninger, klik og placeringer) til SEO-overvågningen og månedsrapporten.
      </p>
    );
  if (st.state === "no-access")
    return (
      <p className="mt-2 rounded-[10px] bg-[#fff4e5] px-3 py-2 text-[13px] text-[#8a5300]">
        <b>Ikke forbundet gennem Arpo endnu.</b> Arpo leder efter <b className="font-mono">{st.host}</b>. I Search Console: Indstillinger, Brugere og tilladelser, tilføj <b className="select-all font-mono">{st.account}</b> med Begrænset adgang på netop den ejendom.{again}
        <span className="mt-1 block">
          {st.seen.length
            ? `Arpo kan se: ${st.seen.join(", ")}. Står ${st.host} ikke her, er adgangen givet på en anden ejendom, eller domænet under Udgivelse er et andet.`
            : "Arpo kan ikke se nogen ejendomme endnu. Tjek, at det er præcis den adresse, der er tilføjet. Google kan være et par minutter om at give adgangen videre."}
        </span>
      </p>
    );
  if (st.state === "off") return <p className="mt-2 text-[13px] text-[#6e6e73]">Arpos Google-forbindelse er ikke sat op, så Arpo kan ikke læse Search Console.</p>;
  if (st.state === "no-host") return <p className="mt-2 text-[13px] text-[#6e6e73]">Siden har ingen adresse endnu, så forbindelsen kan ikke tjekkes.</p>;
  return (
    <p className="mt-2 text-[13px] text-[#6e6e73]">
      Kunne ikke tjekke forbindelsen til Search Console lige nu.{"why" in st && st.why ? ` (${st.why})` : ""}
      {again}
    </p>
  );
}
