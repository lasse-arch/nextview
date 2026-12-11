"use client";

import { useRef, useState } from "react";
import type { OwnFont, SiteContent, SiteTheme } from "@/lib/sites/content";
import { premiumFont, PREMIUM_FONTS, sameFamily } from "@/lib/sites/premium-fonts";
import { shownAt, useUpload } from "./media";
import { Fold, input, smallBtn } from "./ui";

/*
 * Fonts the site has bought (schema ownFont): their .woff2 files are uploaded here and kept with the site
 * (/site/u/<id>.woff2), and the font can then be picked for headings or body text like the engine's own.
 * The name and the weights are read from the file names (AtypDisplay-Semibold.woff2 -> "Atyp Display", 600),
 * so adding a bought font is choosing its files.
 */

const WEIGHTS: [RegExp, number][] = [
  [/extra-?light|ultra-?light/i, 200],
  [/semi-?bold|demi-?bold/i, 600],
  [/extra-?bold|ultra-?bold|heavy/i, 800],
  [/black/i, 900],
  [/thin|hairline/i, 100],
  [/light/i, 300],
  [/medium/i, 500],
  [/bold/i, 700],
];
const WEIGHT_NAMES: Record<number, string> = { 100: "Thin", 200: "Extralight", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extrabold", 900: "Black" };

/** A file's weight from its name ("…-Semibold-v2.woff2" -> 600); Regular when it says nothing. */
const weightOf = (name: string) => WEIGHTS.find(([re]) => re.test(name))?.[1] ?? 400;
/** A family name from a file name: "AtypDisplay-Bold-v2.woff2" -> "Atyp Display". */
const familyOf = (name: string) =>
  name
    .replace(/\.woff2$/i, "")
    .split(/[-_]/)[0]
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .trim()
    .slice(0, 40);

/** The bought fonts as @font-face rules for Arpo's own previews ("nv <family>", like the engine's fonts). */
export const ownFontCss = (siteId: string, fonts: OwnFont[] = []) =>
  fonts.flatMap((f) => f.files.map((x) => `@font-face{font-family:"nv ${f.family}";font-weight:${x.weight};font-display:swap;src:url(${shownAt(siteId, x.src)}) format("woff2")}`)).join("");

export function OwnFonts({ c, edit }: { c: SiteContent; edit: (fn: (d: SiteContent) => void) => void }) {
  const { upload, busy, error } = useUpload();
  const pick = useRef<HTMLInputElement>(null);
  const [shop, setShop] = useState("");
  const [note, setNote] = useState("");
  const fonts = c.ownFonts ?? [];
  const used = (family: string) => Object.values(c.themes).some((t) => t.fonts.heading === family || t.fonts.body === family);

  const add = async (list: File[]) => {
    setNote("");
    const files = list.filter((f) => /\.woff2$/i.test(f.name));
    if (!files.length) return setNote("Vælg skriftens .woff2-filer (webudgaven, der følger med en weblicens).");
    const got: { family: string; weight: number; src: string }[] = [];
    for (const f of files) {
      const saved = await upload(f);
      if (saved) got.push({ family: familyOf(f.name) || "Egen skrift", weight: weightOf(f.name), src: saved.url });
    }
    if (!got.length) return;
    edit((d) => {
      const own = (d.ownFonts ??= []);
      for (const g of got) {
        let font = own.find((x) => x.family === g.family);
        if (!font) {
          if (own.length >= 4) continue;
          font = { family: g.family, files: [] };
          if (/^https:\/\//.test(shop.trim())) font.shop = shop.trim();
          own.push(font);
        }
        font.files = [...font.files.filter((x) => x.weight !== g.weight), { weight: g.weight, src: g.src }].sort((a, b) => a.weight - b.weight).slice(0, 8);
      }
      // A direction waiting for this font (nextviewAI's or the team's suggestion to buy it) now gets the real one.
      for (const th of Object.values(d.themes)) {
        const bought = th.fonts.buy && own.find((f) => sameFamily(f.family, th.fonts.buy!));
        if (bought) {
          th.fonts.heading = bought.family;
          delete th.fonts.buy;
        }
      }
    });
    setShop("");
    setNote(`Tilføjet: ${[...new Set(got.map((g) => g.family))].join(", ")}. Vælg den under Overskrifter eller Brødtekst.`);
  };

  return (
    <div className="space-y-2 rounded-xl bg-[#f9f9fb] p-3">
      <div className="text-[13px] font-semibold">Købte skrifter</div>
      {fonts.length === 0 && <p className="text-[12px] leading-snug text-[#6e6e73]">Har kunden eller vi købt en skrift med weblicens, så upload dens .woff2-filer her. Navn og vægt læses fra filnavnene.</p>}
      {fonts.map((f) => (
        <div key={f.family} className="rounded-lg bg-white p-2.5 ring-1 ring-black/[.05]">
          <div className="flex items-center justify-between gap-2">
            <span style={{ fontFamily: `"nv ${f.family}"`, fontWeight: 700, fontSize: 18 }}>{f.family}</span>
            <button
              type="button"
              className="text-[12px] text-[#8e8e93] hover:text-[#ff3b30] disabled:opacity-40"
              disabled={used(f.family)}
              title={used(f.family) ? "Skriften bruges i en retning. Vælg en anden skrift dér først." : undefined}
              onClick={() => edit((d) => void (d.ownFonts = (d.ownFonts ?? []).filter((x) => x.family !== f.family)))}
            >
              Fjern
            </button>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {f.files.map((x) => (
              <span key={x.src} className="rounded-full bg-[#f2f2f7] px-2 py-0.5 text-[12px]" style={{ fontFamily: `"nv ${f.family}"`, fontWeight: x.weight }}>
                {WEIGHT_NAMES[x.weight] ?? x.weight}
              </span>
            ))}
          </div>
          {f.shop && (
            <a href={f.shop} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[12px] text-[#0071e3] hover:underline">
              Hvor den er købt
            </a>
          )}
        </div>
      ))}
      <input className={input} value={shop} onChange={(e) => setShop(e.target.value)} placeholder="Hvor skriften er købt (link, valgfrit)" aria-label="Hvor skriften er købt" />
      <button type="button" className={smallBtn} disabled={busy} onClick={() => pick.current?.click()}>
        {busy ? "Gemmer…" : "Tilføj købt skrift (.woff2)"}
      </button>
      <input
        ref={pick}
        type="file"
        multiple
        accept=".woff2,font/woff2"
        className="hidden"
        onChange={(e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = "";
          void add(list);
        }}
      />
      {(error || note) && <p className={`text-[12px] ${error ? "text-[#ff3b30]" : "text-[#6e6e73]"}`}>{error || note}</p>}
    </div>
  );
}

/** The fonts of a direction as one line: "Fraunces (udkast for Canela) og Inter". */
export const fontLine = (t: SiteTheme) => `${t.fonts.heading}${t.fonts.buy ? ` (udkast for ${t.fonts.buy})` : ""} og ${t.fonts.body}`;

/**
 * Premium fonts for the headings (lib/sites/premium-fonts.ts): what the chosen direction is waiting to buy, and the
 * catalog to try one from. Trying one shows its free look-alike in the draft; nothing is downloaded from the foundry.
 */
export function PremiumFonts({ t, setT }: { t: SiteTheme; setT: (fn: (th: SiteTheme) => void) => void }) {
  const wanted = premiumFont(t.fonts.buy);
  return (
    <div className="space-y-2">
      {wanted && (
        <div className="space-y-1 rounded-xl bg-[#fff8e6] p-3 text-[12px] leading-snug">
          <div className="text-[13px] font-semibold">
            Forslag: køb {wanted.name} fra {wanted.foundry}
          </div>
          <p className="text-[#6e6e73]">
            {wanted.feel} Udkastet viser {wanted.draftAs}, indtil den er købt. Køb en weblicens til {wanted.buy}, og upload .woff2-filerne under Købte skrifter. Så skifter retningen selv.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href={wanted.shop} target="_blank" rel="noopener noreferrer" className="font-medium text-[#0071e3] hover:underline">
              Se og køb skriften
            </a>
            <button type="button" className="text-[#8e8e93] hover:text-[#1d1d1f]" onClick={() => setT((th) => void delete th.fonts.buy)}>
              Fjern forslaget
            </button>
          </div>
        </div>
      )}
      <Fold title="Premium-skrifter at købe">
        <div className="space-y-1.5">
          <p className="text-[12px] leading-snug text-[#6e6e73]">Til sider, der skal skille sig ud. Prøv en: udkastet viser en gratis skrift i samme ånd, så kunden kan se retningen, før der købes.</p>
          {PREMIUM_FONTS.map((f) => (
            <div key={f.name} className="flex items-start justify-between gap-2 rounded-lg bg-white p-2 ring-1 ring-black/[.05]">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">
                  {f.name} <span className="font-normal text-[#8e8e93]">{f.foundry}</span>
                </div>
                <div className="text-[12px] leading-snug text-[#6e6e73]">{f.feel}</div>
              </div>
              <button
                type="button"
                className={smallBtn}
                disabled={t.fonts.buy === f.name}
                onClick={() =>
                  setT((th) => {
                    th.fonts.heading = f.draftAs;
                    th.fonts.buy = f.name;
                  })
                }
              >
                {t.fonts.buy === f.name ? "Valgt" : "Prøv"}
              </button>
            </div>
          ))}
        </div>
      </Fold>
    </div>
  );
}
