"use client";

import { createContext, useContext } from "react";
import type { SiteContent } from "@/lib/sites/content";
import { input } from "./ui";

/*
 * Links in the block form made easy: pick one of the site's own pages (or call/mail) instead of typing an address,
 * see at once when a link goes to a page that doesn't exist, and swap a button for one already used elsewhere on
 * the site ("Book et møde" on the front page) with one click.
 */

export type SiteLinks = {
  pages: { href: string; name: string }[];
  /** Buttons used on the site (label + a link that works), for "Brug en anden knap". */
  buttons: { label: string; href: string }[];
  phone?: string;
  email?: string;
  languages: string[];
};

export const SiteLinksContext = createContext<SiteLinks | null>(null);

/** The path an internal link goes to ("/kontakt" from "/kontakt#form"), or null for anything else. */
function pathOf(href: string): string | null {
  const h = href.trim();
  if (!h.startsWith("/") || h.startsWith("//") || h.startsWith("/site/") || h.startsWith("/api/")) return null;
  const p = h.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  // A file (/sitemap.xml, /cv.pdf) is not a page.
  if (/\.[a-z0-9]{2,5}$/i.test(p)) return null;
  return p;
}

/** The internal page a link goes to, when no page on the site has that address. */
export function brokenPath(href: string, links: SiteLinks | null): string | null {
  if (!links) return null;
  const p = pathOf(href);
  if (!p) return null;
  const known = new Set(links.pages.map((x) => x.href));
  if (known.has(p)) return null;
  const parts = p.split("/").filter(Boolean);
  // The same page in another language: /en/kontakt.
  if (parts.length && links.languages.includes(parts[0]) && known.has(`/${parts.slice(1).join("/")}`.replace(/^\/$/, "/"))) return null;
  return p;
}

export function siteLinksOf(c: SiteContent): SiteLinks {
  const pages = c.pages.flatMap((p) => {
    const href = p.slug ? `/${p.slug}` : "/";
    const name = p.slug ? p.nav?.label || p.title || `/${p.slug}` : "Forsiden";
    // Sections with an anchor on the page: straight to them (/#brancher).
    const parts = p.blocks
      .map((b) => (b as { anchor?: unknown }).anchor)
      .filter((a): a is string => typeof a === "string" && /^[a-z0-9-]+$/i.test(a))
      .map((a) => ({ href: `${href}#${a}`, name: `${name}, afsnittet ${a}` }));
    return [{ href, name }, ...parts];
  });
  const base: SiteLinks = { pages, buttons: [], phone: c.business.phone, email: c.business.email, languages: c.languages ?? [] };
  const seen = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (typeof o.label === "string" && typeof o.href === "string" && o.label.trim() && o.href.trim() && !brokenPath(o.href, base)) {
      const key = `${o.label.trim()}|${o.href.trim()}`;
      if (!seen.has(key)) {
        seen.add(key);
        base.buttons.push({ label: o.label.trim(), href: o.href.trim() });
      }
    }
    Object.values(o).forEach(walk);
  };
  c.pages.forEach((p) => walk(p.blocks));
  return base;
}

const telOf = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** A link field: the address, a warning when it goes nowhere, and the site's pages to pick from. */
export function LinkField({ title, value, onChange }: { title: React.ReactNode; value: string; onChange: (v: string) => void }) {
  const links = useContext(SiteLinksContext);
  const broken = brokenPath(value, links);
  return (
    <div className="space-y-1.5">
      {title}
      <input className={`${input} ${broken ? "ring-2 ring-[#ff3b30]/60" : ""}`} value={value} placeholder="/kontakt, https://... eller vælg herunder" onChange={(e) => onChange(e.target.value)} />
      {broken && <p className="text-[12px] leading-snug text-[#b3261e]">Siden {broken} findes ikke på hjemmesiden, så besøgende lander på en fejlside. Vælg en side herunder.</p>}
      {links && (
        <select
          className={`${input} text-[14px]`}
          value=""
          aria-label="Vælg hvor linket går hen"
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
        >
          <option value="">Vælg en side på hjemmesiden ...</option>
          <optgroup label="Sider">
            {links.pages.map((p) => (
              <option key={p.href} value={p.href}>
                {p.name} ({p.href})
              </option>
            ))}
          </optgroup>
          {(links.phone || links.email) && (
            <optgroup label="Kontakt">
              {links.phone && <option value={telOf(links.phone)}>Ring op ({links.phone})</option>}
              {links.email && <option value={`mailto:${links.email}`}>Skriv en mail ({links.email})</option>}
            </optgroup>
          )}
        </select>
      )}
    </div>
  );
}

/** "Brug en anden knap": the buttons used elsewhere on the site, to swap this one for with one click. */
export function ButtonPicker({ label, href, onPick }: { label: string; href: string; onPick: (b: { label: string; href: string }) => void }) {
  const links = useContext(SiteLinksContext);
  const others = (links?.buttons ?? []).filter((b) => !(b.label === label.trim() && b.href === href.trim())).slice(0, 10);
  if (!others.length) return null;
  return (
    <div className="space-y-1.5">
      <span className="block text-[13px] font-medium text-[#6e6e73]">Brug en knap fra resten af siden</span>
      <div className="flex flex-wrap gap-1.5">
        {others.map((b) => (
          <button key={`${b.label}|${b.href}`} type="button" title={b.href} onClick={() => onPick(b)} className="max-w-full rounded-full bg-[#f2f2f7] px-3 py-1.5 text-left text-[13px] text-[#1d1d1f] hover:bg-[#e5e5ea]">
            <span className="font-medium">{b.label}</span> <span className="text-[#8e8e93]">{b.href}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A button-like item: has a label and a link. */
export const isButton = (v: unknown): v is { label: string; href: string } =>
  Boolean(v && typeof v === "object" && !Array.isArray(v) && typeof (v as Record<string, unknown>).label === "string" && typeof (v as Record<string, unknown>).href === "string");

/** Red mark in a folded item's title when its link goes nowhere. */
export function BrokenMark({ item }: { item: unknown }) {
  const links = useContext(SiteLinksContext);
  if (!isButton(item) || !brokenPath(item.href, links)) return null;
  return <span className="ml-2 rounded-full bg-[#ff3b30]/10 px-2 py-0.5 text-[11px] font-medium text-[#b3261e]">Linket virker ikke</span>;
}
