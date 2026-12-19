import "server-only";
import { prisma } from "@/lib/db";
import { ensureToursSeeded } from "@/lib/tours";
import { tourUrl } from "@/lib/public-urls";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * The tours in Arpo as nextviewAI in the Website-builder reads them: a short list of every tour (name, customer,
 * address, published or not) and, for the tours the team is talking about, what the tour really shows - menu,
 * places, guided tours, booking and contact buttons, functions, languages, where the place is. So a case page or a
 * "Se touren" link is written from the tour itself, never made up. Only called after guardSiteAdmin (admins only).
 */

const MAX_DETAIL = 3;
const cut = (t: unknown, n: number) => {
  const s = typeof t === "string" ? t.replace(/\s+/g, " ").trim() : "";
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
/** Lower case, no accents, and æ/ø/å spelled the way addresses do (so "Højskolen Mors" finds hojskolen-mors and hoejskolen-mors). */
const norm = (t: string) =>
  t.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a").replace(/oe/g, "o").replace(/aa/g, "a").replace(/[^a-z0-9]+/g, " ").trim();

type Row = Awaited<ReturnType<typeof loadTours>>[number];

function loadTours() {
  return prisma.tour.findMany({
    orderBy: { updatedAt: "desc" },
    take: 400,
    select: { slug: true, name: true, published: true, liveVersion: true, oldSlugs: true, updatedAt: true, config: true, deal: { select: { companyName: true, displayName: true, address: true, websiteUrl: true } } },
  });
}

const customerOf = (t: Row) => t.deal?.displayName || t.deal?.companyName || "";
const urlOf = (t: Row) => (t.published || t.liveVersion != null ? tourUrl(t.slug, "https://arpo.nextview360.dk", t.liveVersion != null) : "");

/** Is this tour talked about in the text: its address, its name, its short name or its customer's name. */
function mentioned(t: Row, text: string): boolean {
  const c = t.config as unknown as Partial<TourConfig>;
  const names = [t.slug.replace(/-/g, " "), ...t.oldSlugs.map((s) => s.replace(/-/g, " ")), t.name, c.brand ?? "", c.title ?? "", customerOf(t)].map(norm).filter((n) => n.length >= 5);
  return names.some((n) => ` ${text} `.includes(` ${n} `)) || text.includes(t.slug);
}

function detail(t: Row): string {
  const c = (t.config ?? {}) as unknown as Partial<TourConfig>;
  const out: string[] = [`## ${t.name} (${t.slug})`];
  const url = urlOf(t);
  out.push(url ? `Adresse: ${url}` : "Ikke udgivet endnu - der er intet offentligt link til touren.");
  if (customerOf(t)) out.push(`Kunde: ${customerOf(t)}`);
  const where = c.contact?.address || t.deal?.address || "";
  out.push(where ? `Hvor stedet ligger: ${cut(where, 160)}` : "Hvor stedet ligger: står ikke i Arpo.");
  if (t.deal?.websiteUrl) out.push(`Kundens hjemmeside: ${t.deal.websiteUrl}`);
  if (c.subtitle) out.push(`Undertitel: ${cut(c.subtitle, 160)}`);
  if (c.welcome) out.push(`Velkomst: ${[c.welcome.kicker, c.welcome.title, c.welcome.lead].map((x) => cut(x, 300)).filter(Boolean).join(" | ")}`);
  const menu = (c.menu ?? []).map((m) => ("items" in m ? `${m.title}: ${m.items.map(([n]) => n).join(", ")}` : m.title)).filter(Boolean);
  if (menu.length) out.push(`Menu: ${cut(menu.join(" / "), 1500)}`);
  const places = (c.places ?? []).map((p) => (p as { name?: string }).name).filter(Boolean);
  if (places.length) out.push(`Steder: ${cut(places.join(", "), 800)}`);
  const guides = [c.guide ? "Vis mig rundt" : "", ...(c.guides ?? []).map((g) => g.title)].filter(Boolean);
  if (guides.length) out.push(`Rundvisninger: ${cut(guides.join(", "), 400)}`);
  const buttons = [...(c.cta ?? []), ...(Array.isArray(c.sideCta) ? c.sideCta : c.sideCta ? [c.sideCta] : [])].map((b) => {
    const x = b as { label?: string; href?: string };
    return x.label ? `${x.label}${x.href ? ` (${cut(x.href, 120)})` : ""}` : "";
  });
  if (buttons.filter(Boolean).length) out.push(`Knapper (fx booking og kontakt): ${buttons.filter(Boolean).join("; ")}`);
  const has: [unknown, string][] = [
    [c.day, "Sådan ser en dag ud"],
    [c.map || c.sitePlan, "interaktivt kort/plan"],
    [c.drone, "droneoptagelse"],
    [c.wayfinding || c.finder, "Find vej"],
    [c.team, "personer/team"],
    [c.faq, "spørgsmål og svar"],
    [c.yearWheel, "årshjul"],
    [c.events, "begivenheder"],
    [c.classes, "hold/klasser"],
    [c.shop, "webshop/booking af ophold"],
    [c.contactForm, "kontaktformular"],
    [c.live || c.availability, "ledighed live"],
    [c.measure, "mål i rummene"],
    [c.placeCards?.length, `${c.placeCards?.length ?? 0} stedkort`],
    [c.boxes?.length, "skilte/film i rummene"],
    [c.stories, "historier"],
    [c.commute, "transport"],
    [c.weather, "vejr"],
  ];
  const functions = has.filter(([v]) => Boolean(v)).map(([, n]) => n);
  if (functions.length) out.push(`Funktioner: ${functions.join(", ")}`);
  if (c.languages?.length) out.push(`Sprog: ${["da", ...c.languages.filter((l) => l !== "da")].join(", ")}`);
  const cards = (c.placeCards ?? []).slice(0, 8).map((p) => {
    const x = p as unknown as { title?: string; name?: string; text?: string };
    return `- ${cut(x.title ?? x.name, 80)}: ${cut(x.text, 220)}`;
  });
  if (cards.length) out.push(`Stedkort (uddrag):\n${cards.join("\n")}`);
  const contact = [c.contact?.phone, c.contact?.email].filter(Boolean);
  if (contact.length) out.push(`Kontakt i touren: ${contact.join(", ")}`);
  out.push(`Sidst ændret i Arpo: ${t.updatedAt.toISOString().slice(0, 10)}`);
  return out.join("\n");
}

/** The <tours> part of nextviewAI's context: every tour in a short list, and the ones `text` talks about in detail. */
export async function toursContext(text: string): Promise<string> {
  await ensureToursSeeded().catch(() => {});
  const rows = await loadTours().catch(() => []);
  if (!rows.length) return "<tours>\nDer er ingen tours i Arpo.\n</tours>";
  const t = norm(text);
  const picked = rows.filter((r) => mentioned(r, t)).slice(0, MAX_DETAIL);
  const list = rows.map((r) => `- ${r.name} (${r.slug})${customerOf(r) ? `, kunde: ${customerOf(r)}` : ""}, ${urlOf(r) || "ikke udgivet"}`).join("\n");
  return [
    "<tours>",
    "Alle tours i Arpo (navn, adresse i Arpo, kunde, link):",
    list,
    ...(picked.length ? ["", "Tours, der tales om her - som de er sat op i Arpo nu:", ...picked.map(detail)] : []),
    "</tours>",
  ].join("\n");
}
