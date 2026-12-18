"use client";

/*
 * "Søg" at the top of the website builder's menu: finds a step or a
 * setting by what it's called inside the steps ("pixel", "cookie",
 * "domæne"), and the site's own pages and blocks by their text - picking a
 * page or a block opens it under Indhold.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { blockLabel } from "@/lib/sites/distinct";

export type SearchTab =
  | "opstart" | "strategi" | "struktur" | "design" | "indhold" | "seo" | "saerpraeg" | "gennemsyn" | "udgiv" | "lancering"
  | "sprog" | "resultater" | "henvendelser" | "overvaagning" | "rapport" | "annoncer" | "tilvalg" | "ai";

/** What each step holds, in the words used inside it - so a search finds the setting, not only the step's name. */
const SETTINGS: { tab: SearchTab; name: string; words: string[] }[] = [
  { tab: "ai", name: "nextviewAI", words: ["ai", "chat", "claude", "skriv", "ændr", "lav design", "assistent"] },
  { tab: "opstart", name: "Opstart", words: ["opstartsmøde", "brancheprofil", "forløbet", "kundens godkendelser", "tjekliste", "sidestruktur godkendt", "design godkendt"] },
  { tab: "strategi", name: "Strategi", words: ["formål", "mål", "hovedhandling", "det særlige", "målgruppe", "hvem er den til", "stemme", "tone", "hvordan taler de", "konkurrenter", "omverden", "søgeord", "søgeordsplan", "beskyt løft nyt", "nextviewAI husker", "hukommelse", "noter", "billeder", "egne billeder", "hvad siden skal kunne"] },
  { tab: "struktur", name: "Menu og sider", words: ["struktur", "sider", "ny side", "menu", "navn i menuen", "toppen og bunden", "hovedknap", "linje i bunden", "sidestruktur"] },
  { tab: "design", name: "Design", words: ["retninger", "ny retning", "farver", "kundens egne farver", "skrift", "font", "form og luft", "luft mellem sektioner", "logo", "designudkast", "briefen", "kundens link", "inspiration", "import fra claude", "kode", "kundens egen kode", "komponent"] },
  { tab: "indhold", name: "Sider og tekster", words: ["indhold", "virksomheden", "adresse", "cvr", "e-mail", "telefon", "blokke", "tekster", "kundens rettelser", "billeder"] },
  { tab: "seo", name: "Google og måling", words: ["seo og måling", "titel i google", "beskrivelse i google", "søgeordene", "seo-analysen", "måling og integrationer", "google analytics", "ga4", "google ads", "meta pixel", "pixel", "facebook", "linkedin", "tag manager", "automatiske hændelser", "schema.org", "virksomhedstype", "profiler", "fakta til ai-svar", "om virksomheden", "sådan ser siderne ud i google"] },
  { tab: "saerpraeg", name: "Tjek og ret", words: ["klar til udgivelse", "seo-tjek", "fejl", "tjek før udgivelse", "gennemgå hele siden", "lancering", "to do", "tjekliste", "særpræg", "ai-look", "skal rettes", "advarsler", "menneskelige tjek", "motorens regler", "kvalitet", "kontrakt"] },
  { tab: "gennemsyn", name: "Kundens gennemsyn", words: ["kundens link", "send til kunden", "feedback", "kommentarer", "gennemsyn"] },
  { tab: "udgiv", name: "Udgivelse", words: ["udgiv", "versioner", "gendan", "mobiltjek", "oppetid", "samtykkelog", "samtykke", "cookie", "cookiebanner", "find et samtykke-id"] },
  { tab: "lancering", name: "Flytning og lancering", words: ["domæne", "kundens domæne", "dns", "flytning", "gammel adresse", "omdirigering", "redirect", "404-vagten", "placeringer før og efter", "indexnow", "search console"] },
  { tab: "sprog", name: "Sprog", words: ["engelsk", "tysk", "oversættelse", "oversæt"] },
  { tab: "resultater", name: "Resultater", words: ["besøg", "besøg pr. dag", "handlinger", "forslag ud fra tallene", "statistik", "tal"] },
  { tab: "henvendelser", name: "Henvendelser", words: ["leads", "formular", "crm", "mail ved ny henvendelse", "kontaktformular"] },
  { tab: "overvaagning", name: "SEO-overvågning", words: ["placeringer", "søgeord, der måles", "ai-svar", "google search console", "konkurrenter", "teknik og indhold", "ændringer og effekt", "mål", "det arbejder vi på nu", "seo-agent"] },
  { tab: "rapport", name: "Månedsrapport", words: ["rapport", "mail til kunden", "teksten til kunden", "pdf"] },
  { tab: "annoncer", name: "Annoncer", words: ["kampagner", "budget", "meta", "facebook", "instagram", "google ads", "landingsside", "materialer", "overskrifter", "annoncekonto", "opret i meta", "målgruppe", "aldrig vis for"] },
  { tab: "tilvalg", name: "Tilvalg", words: ["tilvalg", "mini-crm", "hjælper", "mails til familierne", "booking", "jobopslag"] },
];

export type SearchHit = { key: string; tab: SearchTab; title: string; sub: string; page?: string; block?: number };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** Every text in a block (titles, body, list items), for matching - never shown as-is. */
function textOf(v: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 6 || out.length > 200) return out;
  if (typeof v === "string") {
    // Paths and links aren't words anyone searches for.
    if (v.length > 1 && !/^(\/|https?:|#|mailto:|tel:)/.test(v)) out.push(v);
  } else if (Array.isArray(v)) v.forEach((x) => textOf(x, out, depth + 1));
  else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => k !== "type" && k !== "template" && textOf(x, out, depth + 1));
  return out;
}

/** A short piece of the text around the match. */
function snippet(text: string, q: string): string {
  const at = norm(text).indexOf(q);
  const clean = text.replace(/\*/g, "").replace(/\s+/g, " ");
  if (at < 0 || clean.length <= 70) return clean.slice(0, 70);
  const from = Math.max(0, at - 25);
  return `${from > 0 ? "…" : ""}${clean.slice(from, from + 70)}…`;
}

export function searchStudio(query: string, c: SiteContent, own: boolean): SearchHit[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (const s of SETTINGS) {
    if (s.tab === "tilvalg" && own) continue;
    if (norm(s.name).includes(q)) hits.push({ key: `t:${s.tab}`, tab: s.tab, title: s.name, sub: "Trin" });
    else {
      const w = s.words.find((x) => norm(x).includes(q));
      if (w) hits.push({ key: `t:${s.tab}`, tab: s.tab, title: s.name, sub: w.charAt(0).toUpperCase() + w.slice(1) });
    }
  }
  c.pages.forEach((p) => {
    const name = pageLabel(p);
    if (norm(name).includes(q) || norm(p.slug).includes(q)) hits.push({ key: `p:${p.slug}`, tab: "indhold", title: name, sub: `Side ${p.slug ? `/${p.slug}` : "/"}`, page: p.slug });
    p.blocks.forEach((b, i) => {
      const label = blockLabel(b);
      const found = textOf(b).find((t) => norm(t).includes(q));
      if (found || norm(label).includes(q)) {
        hits.push({ key: `b:${p.slug}:${i}`, tab: "indhold", title: found ? snippet(found, q) : label, sub: `${label} på ${name}`, page: p.slug, block: i });
      }
    });
  });
  return hits.slice(0, 30);
}

export function StudioSearch({ c, own, onPick }: { c: SiteContent; own: boolean; onPick: (hit: SearchHit) => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => searchStudio(q, c, own), [q, c, own]);

  // "/" or ⌘K / Ctrl+K jumps to the field (not while typing somewhere else).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        field.current?.focus();
        field.current?.select();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const pick = (h: SearchHit) => {
    onPick(h);
    setQ("");
    field.current?.blur();
  };

  return (
    <div className="mb-2">
      <div className="relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-2.5 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-[#8e8e93]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={field}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, hits.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && hits[active]) {
              e.preventDefault();
              pick(hits[active]);
            } else if (e.key === "Escape") {
              setQ("");
              field.current?.blur();
            }
          }}
          placeholder="Søg"
          aria-label="Søg i trin, indstillinger, sider og blokke"
          className="w-full rounded-[9px] bg-black/[.05] py-[7px] pl-8 pr-2 text-[14px] outline-none placeholder:text-[#8e8e93] focus:bg-white focus:ring-2 focus:ring-[#0071e3]/40"
        />
      </div>
      {q.trim().length >= 2 && (
        <div className="mt-1.5 flex flex-col gap-0.5" role="listbox" aria-label="Resultater">
          {hits.length === 0 && <p className="px-2.5 py-2 text-[13px] text-[#8e8e93]">Intet fundet.</p>}
          {hits.map((h, i) => (
            <button
              key={h.key}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(h)}
              className={`rounded-[9px] px-2.5 py-[6px] text-left ${i === active ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,.08)]" : "hover:bg-black/[.04]"}`}
            >
              <span className="block truncate text-[14px] text-[#1d1d1f]">{h.title}</span>
              <span className="block truncate text-[12px] text-[#8e8e93]">{h.sub}</span>
            </button>
          ))}
          <div className="mx-2.5 my-2 border-t border-black/[.06]" />
        </div>
      )}
    </div>
  );
}
