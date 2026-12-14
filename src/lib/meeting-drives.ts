import "server-only";
import { prisma } from "@/lib/db";
import { placeAddress } from "@/lib/geocode";
import { OFFICE } from "@/lib/office";
import { mileageRate } from "@/lib/hr";

/*
 * "Kørsel til møder": an estimate of what a seller drives to meetings in their own car, from the meetings booked in
 * Arpo - the deal's first meeting and its follow-ups, held (in the past, not cancelled) and not online, where the
 * seller sent the invitation (else owns the deal). Each counts as a round trip from the office to the customer's
 * town: the straight line between the office and the middle of the customer's postal code (our own table, nothing
 * is sent anywhere) times ROAD_FACTOR. An overview for an admin, not a kørselsregnskab: the approved trips are
 * what is paid. The caller has checked the viewer is an HR admin.
 */

/** Roads are longer than the straight line - about a third in Danish countryside. */
const ROAD_FACTOR = 1.3;

export type MeetingDrive = { date: string; company: string; town: string | null; km: number | null; followUp: boolean };
export type DriveMonth = { ym: string; meetings: MeetingDrive[]; km: number; kr: number; noPlace: number; registeredKm: number };

function crowKm(lat: number, lon: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat - OFFICE.lat) * r) / 2) ** 2 + Math.cos(OFFICE.lat * r) * Math.cos(lat * r) * Math.sin(((lon - OFFICE.lon) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

const townOf = (address: string | null) => address?.match(/\d{4}\s+([^,\n]+)/)?.[1]?.trim() ?? null;
const dkDay = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(d);

export async function meetingDrives(userId: string, employeeId: string, months = 6): Promise<DriveMonth[]> {
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1) - 2 * 3_600_000);
  const dealSelect = { companyName: true, address: true, latitude: true, longitude: true } as const;
  const [firsts, followUps, trips] = await Promise.all([
    prisma.deal.findMany({
      where: { meetingDate: { gte: since, lte: now }, meetingOnline: false, OR: [{ meetingInviterId: userId }, { meetingInviterId: null, ownerId: userId }] },
      select: { meetingDate: true, ...dealSelect },
    }),
    prisma.followUpMeeting.findMany({
      where: { at: { gte: since, lte: now }, online: false, cancelledAt: null, OR: [{ organizerId: userId }, { organizerId: null, createdById: userId }] },
      select: { at: true, deal: { select: dealSelect } },
    }),
    prisma.trip.findMany({ where: { employeeId, status: "APPROVED", date: { gte: since } }, select: { date: true, km: true } }),
  ]);

  const drive = (at: Date, d: { companyName: string; address: string | null; latitude: number | null; longitude: number | null }, followUp: boolean): MeetingDrive => {
    const spot = d.latitude != null && d.longitude != null ? { lat: d.latitude, lon: d.longitude } : d.address ? placeAddress(d.address) : null;
    return { date: dkDay(at), company: d.companyName, town: townOf(d.address), km: spot ? Math.round(crowKm(spot.lat, spot.lon) * ROAD_FACTOR * 2) : null, followUp };
  };
  const all = [...firsts.map((f) => drive(f.meetingDate!, f, false)), ...followUps.map((f) => drive(f.at, f.deal, true))].sort((a, b) => a.date.localeCompare(b.date));

  const out: DriveMonth[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15));
    const ym = m.toISOString().slice(0, 7);
    const meetings = all.filter((x) => x.date.startsWith(ym));
    const km = meetings.reduce((n, x) => n + (x.km ?? 0), 0);
    const rate = mileageRate(Number(ym.slice(0, 4))).upTo20000;
    out.push({
      ym,
      meetings,
      km,
      kr: Math.round(km * rate),
      noPlace: meetings.filter((x) => x.km == null).length,
      registeredKm: Math.round(trips.filter((t) => t.date.toISOString().slice(0, 7) === ym).reduce((n, t) => n + t.km, 0)),
    });
  }
  return out.reverse();
}
