import Link from "next/link";
import { redirect } from "next/navigation";
import { getTeamUser, getViewAs } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";
import { prisma } from "@/lib/db";
import { PRIVACY_NOTICE, PRIVACY_NOTICE_TITLE, PRIVACY_TASK_LABEL } from "@/lib/privacy-notice";

export const metadata = { title: "Privatliv" };

/**
 * The privacy notice for employees, for the one logged in. Opening it ticks off the start checklist's
 * "Privatlivsmeddelelse givet til medarbejderen" - only their own (the employee is found from the login).
 */
export default async function PrivacyPage() {
  const user = await getTeamUser();
  if (!user || !teamCan(user, "self")) redirect("/api/auth/session-ended?next=/arpo/mig/privatliv");
  const e = await prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
  // Not while an admin only views Arpo as them ("Se som") - then they haven't read it.
  if (e && !(await getViewAs())) {
    await prisma.hrTask.updateMany({ where: { employeeId: e.id, label: PRIVACY_TASK_LABEL, doneAt: null }, data: { doneAt: new Date(), doneById: user.id } });
    await prisma.employee.update({ where: { id: e.id }, data: { privacyReadAt: new Date() } });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/arpo/mig" className="text-sm text-slate-500 hover:underline">
        ‹ Mig
      </Link>
      <h1 className="text-2xl font-semibold text-slate-900">{PRIVACY_NOTICE_TITLE}</h1>
      <div className="space-y-5 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/[.06]">
        {PRIVACY_NOTICE.map((s) => (
          <section key={s.title}>
            <h2 className="text-base font-semibold text-slate-900">{s.title}</h2>
            {s.paragraphs?.map((p) => (
              <p key={p} className="mt-1.5 text-[15px] leading-relaxed text-slate-700">
                {p}
              </p>
            ))}
            {s.bullets && (
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[15px] leading-relaxed text-slate-700">
                {s.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
