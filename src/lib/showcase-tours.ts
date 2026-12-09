import "server-only";
import { prisma } from "@/lib/db";
import { CLOUDFLARE_TOUR_ORIGIN, TOUR_ORIGIN } from "@/lib/public-urls";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/*
 * Tours we may show to people who are not the customer: the owner's pick (also on /skaerm) and any tour marked
 * "Kan sendes som eksempel". Only published tours from our own tour engine, and only their address on
 * tour.nextview360.dk - never the old explore links.
 */

/** The owner's pick, in this order (published and online). */
export const FEATURED_TOURS = [
  "jalsa-indisk-aalborg",
  "fitness-united-risskov",
  "vin-vin-aalborg",
  "halvorsminde-efterskole-og-halvor-fri-fagskole",
  "mik-mik-thai-food-aps",
  "frederikshavn-friskole-s-i",
  "skyum-idraetsefterskole",
];

const OWN = "https://tour.nextview360.dk";

export type ShowcaseTour = { slug: string; name: string; url: string; image: string };

/** The model's id, from the setup or a Matterport link in it. */
export const modelIdOf = (c: TourConfig) => {
  if (c.modelId && /^[a-zA-Z0-9]{11}$/.test(c.modelId)) return c.modelId;
  return JSON.stringify(c).match(/[?&]m=([a-zA-Z0-9]{11})\b/)?.[1] ?? null;
};

/**
 * The tours a landing page may show on its laptops, those that suit the campaign first (by the words in `about`:
 * the campaign's name, audience and branch), then the owner's pick. The picture is Matterport's own view of the place
 * (never the setup's other pictures, which can be portraits of staff).
 */
export async function showcaseTours(about: string, max = 8): Promise<ShowcaseTour[]> {
  const rows = await prisma.tour.findMany({
    where: { published: true, OR: [{ showcase: true }, { slug: { in: FEATURED_TOURS } }] },
    select: { slug: true, name: true, config: true, liveVersion: true },
    take: 100,
  });
  const said = about.toLowerCase();
  // A few words per kind of place, so a campaign for schools shows schools first.
  const KINDS: [RegExp, RegExp][] = [
    [/skole|elev|efterskole|friskole|fagskole/, /skole|efterskole|friskole|fagskole/],
    [/restaurant|café|cafe|mad|spise/, /restaurant|café|cafe|food|indisk|thai|sushi|pizza/],
    [/fitness|træning|motion|sport/, /fitness|træning|gym|sport/],
    [/butik|shop|vin|forretning/, /butik|shop|vin/],
    [/camping|hotel|ferie|overnat/, /camping|hotel|feriecenter|kro/],
  ];
  const fits = KINDS.filter(([w]) => w.test(said)).map(([, t]) => t);
  const list: (ShowcaseTour & { rank: number })[] = [];
  for (const t of rows) {
    const c = (t.config ?? {}) as unknown as TourConfig;
    const model = modelIdOf(c);
    // Our own address only: on Cloudflare when it is live there, else where tour.nextview360.dk serves Arpo's tours.
    const base = t.liveVersion != null ? CLOUDFLARE_TOUR_ORIGIN : TOUR_ORIGIN;
    if (!model || base !== OWN || /(^|-)(test|demo|kopi)(-|$)/.test(t.slug)) continue;
    const name = (c.title || t.name).trim().slice(0, 80);
    const pick = FEATURED_TOURS.indexOf(t.slug);
    const match = fits.some((re) => re.test(`${t.slug} ${name}`.toLowerCase()));
    list.push({ slug: t.slug, name, url: `${OWN}/${t.slug}`, image: `https://my.matterport.com/api/v2/player/models/${model}/thumb?width=1200&dpr=1`, rank: (match ? 0 : 100) + (pick < 0 ? 50 : pick) });
  }
  return list
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "da"))
    .slice(0, max)
    .map(({ slug, name, url, image }) => ({ slug, name, url, image }));
}
