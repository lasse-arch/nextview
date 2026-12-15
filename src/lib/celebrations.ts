import "server-only";
import { prisma } from "@/lib/db";
import { addOnSoldValue } from "@/lib/add-on-revenue";
import { CELEBRATE_DAYS, millions, milestones, season, type SaleEvent } from "@/lib/celebration-rules";

/*
 * What Arpo celebrates right now (celebration-rules.ts says when): a seller's million, the team's millions, Christmas and
 * New Year's Eve. A milestone is celebrated for a week from the first time Arpo saw it (kept as an IntegrationSetting
 * "FEJRING:<who>:<amount>", so a deploy or a restart doesn't start it again) - and one passed more than two weeks
 * before Arpo first looked is only noted, never celebrated late. Counted at most every 10 minutes.
 */

export type Celebration = { key: string; kind: "salg" | "team" | "jul" | "nytaar"; title: string; text: string; /** The seller (kind "salg"). */ who?: string };

const DAY = 86_400_000;
const SOLD = ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"] as const;

/**
 * Sales milestones Arpo first saw before this moment are over, even inside their week - the owner ended Gustav's million
 * and the team's 2 million early (15 December 2026). Later milestones are celebrated as usual.
 */
const ENDED_BEFORE = Date.parse("2026-12-15T12:10:00Z");

let cache: { at: number; list: Celebration[] } | null = null;

async function saleMilestones(now: Date): Promise<Celebration[]> {
  const [deals, addOns] = await Promise.all([
    prisma.deal.findMany({ where: { soldAt: { not: null }, stage: { in: [...SOLD] } }, select: { ownerId: true, soldAt: true, establishmentFee: true, saleAmount: true, bindingMonths: true } }),
    prisma.contractAddOn.findMany({ where: { contractStatus: "SIGNED", signedAt: { not: null } }, select: { sentById: true, signedAt: true, saleAmount: true, bindingMonths: true, establishmentFee: true } }),
  ]);
  const events: SaleEvent[] = [
    ...deals.map((d) => ({ sellerId: d.ownerId, at: d.soldAt!, value: (d.establishmentFee ?? 0) + (d.saleAmount ?? 0) * Math.max(1, d.bindingMonths ?? 1) })),
    ...addOns.map((a) => ({ sellerId: a.sentById, at: a.signedAt!, value: addOnSoldValue(a) })),
  ];
  const all = milestones(events);
  if (!all.length) return [];
  const keys = all.map((m) => `FEJRING:${m.who}:${m.amount}`);
  const seen = new Map((await prisma.integrationSetting.findMany({ where: { key: { in: keys } }, select: { key: true, value: true } })).map((r) => [r.key, r.value]));
  // New ones: from now - or, passed long before Arpo looked, only noted ("gammel").
  for (const [i, m] of all.entries()) {
    if (seen.has(keys[i])) continue;
    const value = now.getTime() - m.at.getTime() > 14 * DAY ? "gammel" : now.toISOString();
    await prisma.integrationSetting.upsert({ where: { key: keys[i] }, create: { key: keys[i], value }, update: {} }).catch(() => {});
    seen.set(keys[i], (await prisma.integrationSetting.findUnique({ where: { key: keys[i] }, select: { value: true } }).catch(() => null))?.value ?? value);
  }
  const live = all.filter((_, i) => {
    const from = Date.parse(seen.get(keys[i]) ?? "");
    return Number.isFinite(from) && from >= ENDED_BEFORE && now.getTime() - from < CELEBRATE_DAYS * DAY;
  });
  if (!live.length) return [];
  // Only each seller's highest (and the team's), if two came close together.
  const top = new Map<string, (typeof live)[number]>();
  for (const m of live) if ((top.get(m.who)?.amount ?? 0) < m.amount) top.set(m.who, m);
  const people = await prisma.user.findMany({ where: { id: { in: [...top.keys()].filter((w) => w !== "team") } }, select: { id: true, name: true } });
  const nameOf = new Map(people.map((p) => [p.id, p.name.trim().split(/\s+/)[0]]));
  return [...top.values()]
    .filter((m) => m.who === "team" || nameOf.has(m.who))
    .sort((a, b) => (a.who === "team" ? -1 : b.who === "team" ? 1 : b.amount - a.amount))
    .map((m) =>
      m.who === "team"
        ? { key: `team-${m.amount}`, kind: "team" as const, title: `Vi har solgt for ${millions(m.amount)}!`, text: "Hele holdet har gjort det. Tak for indsatsen, og tillykke til os alle." }
        : { key: `salg-${m.who}-${m.amount}`, kind: "salg" as const, who: m.who, title: `${nameOf.get(m.who)} har solgt for ${millions(m.amount)}!`, text: `Kæmpe tillykke, ${nameOf.get(m.who)}. Det skal fejres.` },
    );
}

/** What to celebrate now. `withSales`: the sales milestones too (not for people who don't see sales, nor while presenting to a customer). */
export async function celebrations(withSales: boolean, now = new Date()): Promise<Celebration[]> {
  const s = season(now);
  const seasonal: Celebration[] =
    s === "jul"
      ? [{ key: `jul-${now.getFullYear()}`, kind: "jul", title: "God jul", text: "Tak for et godt år. Hav en dejlig jul." }]
      : s === "nytaar"
        ? [{ key: `nytaar-${now.getFullYear()}`, kind: "nytaar", title: "Godt nytår!", text: `Tak for ${now.getFullYear()}. Vi glæder os til ${now.getFullYear() + 1}.` }]
        : [];
  if (!withSales) return seasonal;
  if (!cache || now.getTime() - cache.at > 10 * 60_000) {
    const list = await saleMilestones(now).catch((err) => {
      console.error("Fejring:", err);
      return cache?.list ?? [];
    });
    cache = { at: now.getTime(), list };
  }
  return [...cache.list, ...seasonal];
}
