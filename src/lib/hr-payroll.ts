import "server-only";
import { prisma } from "@/lib/db";
import { ABSENCE_NAMES, KIND_NAMES, PAY_NAMES, absenceDays, addDays, deviationOnly, guaranteeForMonth, normMinutes, prefillMinutes, registersTime, todayDk, type Ymd } from "@/lib/hr";
import { spansOf, termsOf, tripsOfYear } from "@/lib/hr-data";

/*
 * Lønsedler-grundlag: for a month, what the payroll system needs per person - the pay terms that apply, the
 * registered hours, the absence by kind, and the month's commission (A-income for employees; freelancers invoice
 * theirs). Arpo computes no tax: the payroll system does. Only for an admin - or one employee's own row for "Mig"
 * (`only`, the caller checks it is them).
 */

export type PayrollRow = {
  name: string;
  payrollNumber: string;
  kind: string;
  model: string;
  monthlyKr: number | null;
  hourlyKr: number | null;
  commissionPct: number | null;
  pension: string;
  /** Part of the month employed (1 = all of it) - a monthly salary is paid for that part. */
  employedShare: number;
  normHours: number;
  workedHours: number | null;
  /** Working days in the month (up to today) with no registered time. */
  missingDays: number;
  absence: Record<string, number>;
  commissionKr: number;
  /** Fixed provision per held meeting / signed contract (PayTerms.perMeetingOre/perSaleOre) for the provision period. */
  bonusPeriod: string;
  meetingsHeld: number;
  meetingsKr: number;
  contractsSigned: number;
  contractsKr: number;
  /** Approved trips in the month: km and tax-free kørepenge (Skattestyrelsen's rates). */
  tripKm: number;
  tripKr: number;
  commissionHow: "løn" | "faktura" | "";
  /** A guaranteed minimum pay this month (Særlige vilkår, pro rata) and the top-up when pay + commission are less. */
  guaranteeKr: number;
  guaranteeTopUpKr: number;
  note: string;
};

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function monthBounds(ym: string): { from: Ymd; to: Ymd } {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

/**
 * The provision period paid with a month's salary: the 26th of the month before to the 25th of the month - so
 * the payroll can be run right after the 25th and paid on the last bank day.
 */
export function bonusBounds(ym: string): { from: Ymd; to: Ymd } {
  const [y, m] = ym.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 26)).toISOString().slice(0, 10);
  return { from: prev, to: `${ym}-25` };
}

const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/** Now as Danish wall-clock digits stored as UTC - how meeting times are kept. */
function danishNow(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")));
}
const dkDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(d);

/**
 * Per user in the period: held meetings they booked, and signed contracts on deals they own or whose first meeting
 * they booked (counted once per person - the seller and the booker can both get it).
 * A held meeting is a deal's first meeting (a follow-up isn't a new meeting) whose time is over and that wasn't
 * cancelled - the one who booked it is whoever logged "bookede møde" last before it (else who sent the invitation,
 * else the deal's owner). A signed contract is a main deal (not a branch) whose contract was signed in the period.
 */
export async function meetingsAndContracts(userIds: string[], period: { from: Ymd; to: Ymd }): Promise<Map<string, { meetings: number; contracts: number }>> {
  const out = new Map<string, { meetings: number; contracts: number }>();
  if (!userIds.length) return out;
  const start = new Date(`${period.from}T00:00:00Z`);
  const end = new Date(`${addDays(period.to, 1)}T00:00:00Z`);
  const now = danishNow();
  const [first, kept, signed] = await Promise.all([
    prisma.deal.findMany({ where: { meetingDate: { gte: start, lt: end } }, select: { id: true, meetingDate: true, meetingDurationMinutes: true, meetingInviterId: true, ownerId: true } }),
    // A held first meeting moved here when the customer later got a new first meeting.
    prisma.followUpMeeting.findMany({ where: { wasFirst: true, cancelledAt: null, at: { gte: start, lt: end } }, select: { dealId: true, at: true, durationMinutes: true, organizerId: true, deal: { select: { ownerId: true } } } }),
    // Signed times are real instants: a day's margin each side, then the Danish day decides.
    prisma.deal.findMany({ where: { parentDealId: null, contractSignedAt: { gte: new Date(start.getTime() - 864e5), lt: new Date(end.getTime() + 864e5) } }, select: { id: true, ownerId: true, meetingInviterId: true, contractSignedAt: true } }),
  ]);
  const held = [
    ...first.map((d) => ({ dealId: d.id, at: d.meetingDate!, minutes: d.meetingDurationMinutes, fallback: d.meetingInviterId ?? d.ownerId })),
    ...kept.map((f) => ({ dealId: f.dealId, at: f.at, minutes: f.durationMinutes, fallback: f.organizerId ?? f.deal.ownerId })),
  ].filter((m) => m.at.getTime() + m.minutes * 60_000 <= now.getTime());
  const signedIn = signed.filter((d) => {
    const day = dkDay(d.contractSignedAt!);
    return day >= period.from && day <= period.to;
  });
  const dealIds = [...new Set([...held.map((m) => m.dealId), ...signedIn.map((d) => d.id)])];
  const booked = dealIds.length
    ? await prisma.activityEvent.findMany({ where: { type: "DEAL_STAGE_MEETING_BOOKED", dealId: { in: dealIds } }, select: { dealId: true, actorId: true, createdAt: true }, orderBy: { createdAt: "desc" } })
    : [];
  const bump = (id: string | null, k: "meetings" | "contracts") => {
    if (!id || !userIds.includes(id)) return;
    const r = out.get(id) ?? { meetings: 0, contracts: 0 };
    r[k]++;
    out.set(id, r);
  };
  for (const m of held) {
    // Meeting times are Danish wall-clock as UTC (up to 2 hours ahead of the instant): booked before it started.
    const ev = booked.find((e) => e.dealId === m.dealId && e.actorId && e.createdAt.getTime() <= m.at.getTime());
    bump(ev?.actorId ?? m.fallback, "meetings");
  }
  for (const d of signedIn) {
    // Who booked the meeting that led to it: the last "bookede møde" before the signing, else who sent the invitation.
    const booker = booked.find((e) => e.dealId === d.id && e.actorId && e.createdAt.getTime() <= d.contractSignedAt!.getTime())?.actorId ?? d.meetingInviterId;
    bump(d.ownerId, "contracts");
    if (booker && booker !== d.ownerId) bump(booker, "contracts");
  }
  return out;
}

export async function payrollMonth(ym: string, only?: { employeeId: string }): Promise<PayrollRow[]> {
  const { from, to } = monthBounds(ym);
  const today = todayDk();
  const employees = await prisma.employee.findMany({
    where: {
      ...(only ? { id: only.employeeId } : {}),
      startDate: { lte: new Date(`${to}T00:00:00Z`) },
      OR: [
        { endDate: null },
        { endDate: { gte: new Date(`${from}T00:00:00Z`) } },
        // Meetings and contracts after leaving are paid the same way: someone with that provision who left within the year.
        { endDate: { gte: new Date(`${addDays(from, -366)}T00:00:00Z`) }, pay: { some: { OR: [{ perMeetingOre: { not: null } }, { perSaleOre: { not: null } }] } } },
      ],
    },
    include: {
      user: { select: { id: true, name: true, lastName: true } },
      pay: { where: { effectiveFrom: { lte: new Date(`${to}T00:00:00Z`) } }, orderBy: { effectiveFrom: "desc" }, take: 1 },
      days: { where: { date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } } },
      absences: { where: { status: "APPROVED", from: { lte: new Date(`${to}T00:00:00Z`) }, to: { gte: new Date(`${from}T00:00:00Z`) } } },
      terms: { where: { kind: "GUARANTEE", from: { lte: new Date(`${to}T00:00:00Z`) }, OR: [{ to: null }, { to: { gte: new Date(`${from}T00:00:00Z`) } }] } },
    },
    orderBy: { user: { name: "asc" } },
  });
  const commissions = await prisma.commission.groupBy({
    by: ["sellerId"],
    where: { sellerId: { in: employees.map((e) => e.userId) }, dueDate: { gte: new Date(`${from}T00:00:00Z`), lt: new Date(`${addDays(to, 1)}T00:00:00Z`) } },
    _sum: { amount: true },
  });
  const commissionOf = new Map(commissions.map((c) => [c.sellerId, c._sum.amount ?? 0]));
  const bonusPeriod = bonusBounds(ym);
  const rated = employees.filter((e) => e.pay[0]?.perMeetingOre != null || e.pay[0]?.perSaleOre != null);
  const counts = await meetingsAndContracts(rated.map((e) => e.userId), bonusPeriod);
  const bonusKrOf = (e: (typeof employees)[number], c: { meetings: number; contracts: number } | undefined) =>
    ((e.pay[0]?.perMeetingOre ?? 0) * (c?.meetings ?? 0) + (e.pay[0]?.perSaleOre ?? 0) * (c?.contracts ?? 0)) / 100;
  // Sick days: the payroll needs the average of this provision over the 3 periods before (sygeløn).
  const sickIds = rated.filter((e) => e.absences.some((a) => a.kind === "SICK")).map((e) => e.userId);
  const before = sickIds.length ? await Promise.all([1, 2, 3].map((n) => meetingsAndContracts(sickIds, bonusBounds(shiftMonth(ym, -n))))) : [];

  const year = Number(ym.slice(0, 4));
  const tripsOf = new Map(
    await Promise.all(
      employees.map(async (e) => {
        const { trips, pay } = await tripsOfYear(e.id, year);
        const m = trips.filter((t) => t.date.toISOString().slice(0, 7) === ym);
        return [e.id, { km: Math.round(m.reduce((n, t) => n + t.km, 0) * 10) / 10, kr: Math.round(m.reduce((n, t) => n + (pay.get(t.id) ?? 0), 0) * 100) / 100 }] as const;
      })
    )
  );
  return employees.map((e): PayrollRow => {
    const t = termsOf(e);
    const p = e.pay[0];
    const time = registersTime(e.kind);
    // Fixed salary and hours: an unregistered day counts as its agreed time (less approved absence) - not as missing.
    const devOnly = deviationOnly(e);
    const spans = spansOf(e.absences);
    const minutesOn = new Map(e.days.map((d) => [ymd(d.date), d.minutes]));
    let devMinutes = 0;
    let norm = 0;
    let missing = 0;
    const saved = new Set(e.days.map((d) => ymd(d.date)));
    let days = 0;
    let employed = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      days++;
      if (d >= t.startDate && (!t.endDate || d <= t.endDate)) employed++;
      const n = normMinutes(t, d);
      norm += n;
      if (devOnly) {
        if (d <= today) devMinutes += minutesOn.get(d) ?? prefillMinutes(t, d, spans);
      } else if (time && n > 0 && d <= today && !saved.has(d)) missing++;
    }
    const absence: Record<string, number> = {};
    for (const a of spansOf(e.absences)) {
      const n = absenceDays(t, a, { from, to });
      if (n) absence[a.kind] = (absence[a.kind] ?? 0) + n;
    }
    const commission = commissionOf.get(e.userId) ?? 0;
    const c = counts.get(e.userId);
    const meetingsKr = ((p?.perMeetingOre ?? 0) * (c?.meetings ?? 0)) / 100;
    const contractsKr = ((p?.perSaleOre ?? 0) * (c?.contracts ?? 0)) / 100;
    const freelance = e.kind === "FREELANCE";
    const share = Math.round((employed / days) * 1000) / 1000;
    const notes: string[] = [];
    if (share < 1) notes.push(`Ansat ${employed} af ${days} dage i måneden`);
    if (missing) notes.push(`${missing} arbejdsdag${missing > 1 ? "e" : ""} uden registreret tid`);
    if (!p) notes.push("Ingen løn sat i HR");
    if (before.length && sickIds.includes(e.userId)) {
      const avg = Math.round((before.reduce((n, m) => n + bonusKrOf(e, m.get(e.userId)), 0) / 3) * 100) / 100;
      notes.push(`Sygdom: møde- og kontraktprovision i gennemsnit ${String(avg).replace(".", ",")} kr. pr. måned de 3 perioder før (til sygelønnen)`);
    }
    // Garantiløn: what was earned (pay for the part of the month + hours + commission) against the guarantee.
    // Freelancers invoice - a guarantee there is settled on the invoice, not here.
    const workedHours = !time ? null : devOnly ? Math.round((devMinutes / 60) * 100) / 100 : Math.round((e.days.reduce((n, d) => n + d.minutes, 0) / 60) * 100) / 100;
    const earned = ((p?.monthlyOre ?? 0) / 100) * share + ((p?.hourlyOre ?? 0) / 100) * (workedHours ?? 0) + commission + meetingsKr + contractsKr;
    const guarantee = freelance
      ? { guaranteeKr: 0, topUpKr: 0 }
      : guaranteeForMonth(
          e.terms.flatMap((g) => (g.amountOre ? [{ amountKr: g.amountOre / 100, from: ymd(g.from), to: g.to ? ymd(g.to) : null }] : [])),
          { from, to },
          { from: t.startDate, to: t.endDate },
          earned
        );
    if (guarantee.topUpKr > 0) notes.push(`Garantiløn: løn og provision er under ${guarantee.guaranteeKr} kr. - tillæg ${guarantee.topUpKr} kr.`);
    return {
      name: `${e.user.name}${e.user.lastName ? ` ${e.user.lastName}` : ""}`,
      payrollNumber: e.payrollNumber ?? "",
      kind: KIND_NAMES[e.kind],
      model: p ? PAY_NAMES[p.model] : "-",
      monthlyKr: p?.monthlyOre != null ? p.monthlyOre / 100 : null,
      hourlyKr: p?.hourlyOre != null ? p.hourlyOre / 100 : null,
      commissionPct: p?.commissionPct ?? null,
      pension: p && (p.pensionEmployeePct != null || p.pensionEmployerPct != null) ? `${p.pensionEmployeePct ?? 0} % + ${p.pensionEmployerPct ?? 0} %` : "",
      employedShare: share,
      normHours: Math.round((norm / 60) * 100) / 100,
      workedHours,
      missingDays: missing,
      absence,
      commissionKr: commission,
      bonusPeriod: p?.perMeetingOre != null || p?.perSaleOre != null ? `${bonusPeriod.from.slice(8)}.${bonusPeriod.from.slice(5, 7)}.-${bonusPeriod.to.slice(8)}.${bonusPeriod.to.slice(5, 7)}.` : "",
      meetingsHeld: c?.meetings ?? 0,
      meetingsKr,
      contractsSigned: c?.contracts ?? 0,
      contractsKr,
      tripKm: tripsOf.get(e.id)?.km ?? 0,
      tripKr: tripsOf.get(e.id)?.kr ?? 0,
      commissionHow: commission || meetingsKr || contractsKr ? (freelance ? "faktura" : "løn") : "",
      guaranteeKr: guarantee.guaranteeKr,
      guaranteeTopUpKr: guarantee.topUpKr,
      note: notes.join(". "),
    };
  }).filter((r, i) => {
    // Someone who has left shows only when there is something to pay them.
    const e = employees[i];
    return !e.endDate || ymd(e.endDate) >= from || r.commissionKr > 0 || r.meetingsKr > 0 || r.contractsKr > 0;
  });
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // A cell starting with = + - @ would run as a formula in Excel - shown as text instead.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const num = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

/** Semicolon-separated (Danish Excel), with a BOM so æøå are read right. */
export function payrollCsv(rows: PayrollRow[]): string {
  const kinds = Object.keys(ABSENCE_NAMES) as (keyof typeof ABSENCE_NAMES)[];
  const head = ["Navn", "Nr. i lønsystemet", "Ansat som", "Lønmodel", "Månedsløn (kr.)", "Timeløn (kr.)", "Provision %", "Pension (egen + firma)", "Andel af måneden", "Normtimer", "Registrerede timer", "Dage uden registrering", ...kinds.map((k) => `${ABSENCE_NAMES[k]} (dage)`), "Provision (kr.)", "Provisionsperiode, møder og kontrakter", "Afholdte møder", "Mødeprovision (kr.)", "Underskrevne kontrakter", "Kontraktprovision (kr.)", "Provision udbetales via", "Kørsel (km)", "Kørepenge, skattefri (kr.)", "Garantiløn (kr.)", "Garanti-tillæg (kr.)", "Bemærkning"];
  const lines = rows.map((r) =>
    [r.name, r.payrollNumber, r.kind, r.model, num(r.monthlyKr), num(r.hourlyKr), num(r.commissionPct), r.pension, num(r.employedShare), num(r.normHours), num(r.workedHours), r.missingDays, ...kinds.map((k) => num(r.absence[k] ?? 0)), num(r.commissionKr), r.bonusPeriod, r.bonusPeriod ? r.meetingsHeld : "", num(r.bonusPeriod ? r.meetingsKr : null), r.bonusPeriod ? r.contractsSigned : "", num(r.bonusPeriod ? r.contractsKr : null), r.commissionHow, num(r.tripKm), num(r.tripKr), num(r.guaranteeKr || null), num(r.guaranteeTopUpKr || null), r.note].map(csvCell).join(";")
  );
  return `﻿${[head.map(csvCell).join(";"), ...lines].join("\r\n")}\r\n`;
}

/** What a row comes to before tax (pay for the part of the month, hours, commission incl. per meeting/contract, guarantee top-up) - and the tax-free kørepenge. */
export function estimatedPay(r: PayrollRow): { grossKr: number; tripKr: number } {
  const gross = (r.monthlyKr ?? 0) * r.employedShare + (r.hourlyKr ?? 0) * (r.workedHours ?? 0) + (r.commissionHow === "løn" ? r.commissionKr + r.meetingsKr + r.contractsKr : 0) + r.guaranteeTopUpKr;
  return { grossKr: Math.round(gross * 100) / 100, tripKr: r.tripKr };
}
