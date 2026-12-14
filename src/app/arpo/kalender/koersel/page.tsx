import Link from "next/link";
import { redirect } from "next/navigation";
import { getTeamUser } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";
import { prisma } from "@/lib/db";
import { MEETING_DRIVES_NOTE, MeetingDrives } from "./meeting-drives";

export const metadata = { title: "Kørsel til møder" };

/** "Kørsel til møder" (admin): pick a seller and see their estimated driving to meetings booked in Arpo, month by month. */
export default async function MeetingDrivesPage({ searchParams }: { searchParams: Promise<{ saelger?: string }> }) {
  const user = await getTeamUser();
  if (!user) redirect("/api/auth/session-ended?next=/arpo/kalender/koersel");
  if (!teamCan(user, "admin")) redirect("/arpo/kalender");
  const sp = await searchParams;
  const people = await prisma.user.findMany({ where: { disabledAt: null }, select: { id: true, name: true, lastName: true }, orderBy: { name: "asc" } });
  const chosen = people.find((p) => p.id === sp.saelger) ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href="/arpo/kalender" className="text-sm text-slate-500 hover:text-slate-800">
        ‹ Kalender
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Kørsel til møder</h1>
        <p className="mt-1 text-sm text-slate-500">{MEETING_DRIVES_NOTE}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {people.map((p) => (
          <Link
            key={p.id}
            href={`?saelger=${p.id}`}
            className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${chosen?.id === p.id ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"}`}
          >
            {[p.name, p.lastName].filter(Boolean).join(" ")}
          </Link>
        ))}
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {chosen ? <MeetingDrives userId={chosen.id} /> : <p className="text-sm text-slate-500">Vælg en person ovenfor.</p>}
      </section>
    </div>
  );
}
