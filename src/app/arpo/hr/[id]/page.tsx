import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getTeamUser } from "@/lib/auth";
import { isHrAdmin, maySeePay, reachOf } from "@/lib/hr-access";
import { addContractTerm, addHrTask, addPayTerms, copyDocumentToDrive, deleteContractTerm, endContractTerm, giveNotice, sendEmploymentContract, uploadSignedContract, reopenWeek, toggleHrTask, updateEmployee, withdrawNotice } from "@/lib/actions/hr";
import { KIND_NAMES, addDays, hoursText, isYmd, mondayOf, noticeEnd, registersTime, sickDays12Months, todayDk } from "@/lib/hr";
import { holidayBalance, loadWeek, spansOf, tripsOfYear, warningsFor } from "@/lib/hr-data";
import { TEAM_ROLE_NAMES, rolesOf } from "@/lib/team-roles";
import { AbsenceForm, AbsenceList, Card, HolidayBox, Saved, TripList, WeekForm, Warnings, btn, btnLight, fmtDate, input, label } from "../hr-ui";
import { EmploymentFields, PayFields } from "../employee-form";
import { PayLine } from "../pay-view";
import { contractProblem } from "@/lib/employment-contract";
import { CONTRACT_SIGNER } from "@/lib/contract-template-data";
import { workspaceReady } from "@/lib/google-workspace";
import { isIntegrationEnabled } from "@/lib/integration-settings";
import { ActivateAccessForm } from "./activate-access-form";
import { EmploymentContractSend } from "./employment-contract-send";
import { PRIVACY_TASK_LABEL } from "@/lib/privacy-notice";
import { meetingDrives } from "@/lib/meeting-drives";

const CATEGORY_NAMES: Record<string, string> = { FILMING: "Filmning", TOUR_EDITING: "Tour-opbygning", REFILMING: "Genoptagelse", CORRECTIONS: "Rettelser", WEBSITE: "Hjemmeside" };

/*
 * One person in HR (admin): the employment, pay and its history (each look logged), the registered weeks,
 * absence and holiday - and what they've worked on in Arpo.
 */
export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ uge?: string; saved?: string }> }) {
  const user = await getTeamUser();
  if (!user) redirect("/api/auth/session-ended?next=/arpo/hr");
  if (!isHrAdmin(user)) redirect("/arpo/mig");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const googleReady = workspaceReady();
  const driveOn = await isIntegrationEnabled("GOOGLE_DRIVE");
  const e = await prisma.employee.findUnique({
    where: { id },
    include: { user: { select: { id: true, name: true, lastName: true, email: true, phone: true, role: true, extraRoles: true, disabledAt: true } }, manager: { select: { name: true } }, pay: { orderBy: { effectiveFrom: "desc" } }, absences: { orderBy: { from: "desc" } }, tasks: { orderBy: [{ sort: "asc" }, { label: "asc" }] }, documents: { select: { id: true, name: true, signedAt: true, driveFileId: true, createdAt: true }, orderBy: { createdAt: "desc" } }, terms: { orderBy: { from: "asc" } } },
  });
  if (!e) notFound();
  const reach = reachOf(user, e)!;
  const today = todayDk();
  const time = registersTime(e.kind);
  const monday = isYmd(sp.uge) ? mondayOf(sp.uge) : mondayOf(today);
  const showPay = await maySeePay(user, e, reach);
  const since = new Date(`${addDays(today, -30)}T00:00:00Z`);
  const [week, warnings, work, leaders, changes] = await Promise.all([
    time ? loadWeek(e, monday) : null,
    time ? warningsFor(e, today) : [],
    prisma.timeEntry.groupBy({ by: ["category"], where: { userId: e.userId, date: { gte: since } }, _sum: { minutes: true } }),
    prisma.user.findMany({ where: { disabledAt: null, id: { not: e.userId } }, select: { id: true, name: true, lastName: true }, orderBy: { name: "asc" } }),
    time ? prisma.workDayChange.findMany({ where: { employeeId: e.id, date: { gte: new Date(`${monday}T00:00:00Z`), lte: new Date(`${addDays(monday, 6)}T00:00:00Z`) } }, orderBy: { at: "desc" }, take: 20 }) : [],
  ]);
  const byIds = [...new Set(changes.map((c) => c.byId))];
  const by = new Map((await prisma.user.findMany({ where: { id: { in: byIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const name = `${e.user.name}${e.user.lastName ? ` ${e.user.lastName}` : ""}`;
  const here = `/arpo/hr/${e.id}`;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href="/arpo/hr" className="text-sm text-slate-500 hover:text-slate-800">
        ‹ HR
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{name}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {e.title}, {KIND_NAMES[e.kind].toLowerCase()}. I Arpo: {rolesOf(e.user).map((r) => TEAM_ROLE_NAMES[r]).join(", ")}. {e.user.email}
          {e.user.disabledAt ? " (deaktiveret)" : ""}
        </p>
      </div>
      <Saved msg={sp.saved} />
      {(e.user.disabledAt || ((e.kind === "SALARIED" || e.kind === "HOURLY") && !e.contractSignedAt)) && !e.endDate && (() => {
        const steps: { label: string; done: boolean; now?: boolean }[] = [
          { label: "Oprettet i HR", done: true },
          ...((e.kind === "SALARIED" || e.kind === "HOURLY")
            ? [
                { label: e.contractSentAt ? `Kontrakt sendt ${fmtDate(e.contractSentAt)}` : "Send kontrakten (nedenfor)", done: Boolean(e.contractSentAt), now: !e.contractSentAt },
                { label: e.contractSignedAt ? `Underskrevet ${fmtDate(e.contractSignedAt)}` : "Underskrives af medarbejderen og Nextview360", done: Boolean(e.contractSignedAt), now: Boolean(e.contractSentAt && !e.contractSignedAt) },
              ]
            : []),
          { label: e.user.disabledAt ? "Adgang til Arpo med deres arbejds-mail" : "Adgang til Arpo", done: !e.user.disabledAt, now: Boolean(e.user.disabledAt && (e.kind !== "SALARIED" || e.contractSignedAt)) },
        ];
        return (
          <Card title="Næste skridt">
            <ol className="space-y-2">
              {steps.map((st, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold ${st.done ? "bg-emerald-600 text-white" : st.now ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{st.done ? "✓" : i + 1}</span>
                  <span className={st.done ? "text-slate-500" : st.now ? "font-semibold text-slate-900" : "text-slate-600"}>{st.label}</span>
                </li>
              ))}
            </ol>
            {e.user.disabledAt && (
              <ActivateAccessForm
                employeeId={e.id}
                googleReady={googleReady && user.role === "ADMIN"}
                hint={`${(e.kind === "SALARIED" || e.kind === "HOURLY") && !e.contractSignedAt ? "Normalt først når kontrakten er underskrevet. " : ""}${googleReady ? "Uden fluebenet skal Google-kontoen findes i forvejen. " : "Opret Google-kontoen først. "}De logger ind med Google på den adresse. Deres egen e-mail (${e.privateEmail ?? e.user.email}) bliver stående på kortet.`}
              />
            )}
          </Card>
        );
      })()}
      <Warnings list={warnings} />

      {week && (
        <>
          <WeekForm employee={e} monday={monday} rows={week.rows} week={week.week} approverName={week.approverName} basePath={here} canEdit canApprove />
          {week.week?.approvedAt && (
            <form action={reopenWeek.bind(null, e.id, monday)}>
              <button className={btnLight}>Åbn ugen igen</button>
            </form>
          )}
          {changes.length > 0 && (
            <Card title="Ændringer i ugen" sub="Alle registreringer og rettelser gemmes og kan ikke slettes.">
              <ul className="space-y-1 text-xs text-slate-600">
                {changes.map((c) => (
                  <li key={c.id}>
                    {fmtDate(c.date)}: {c.oldMinutes == null ? "registreret" : `${hoursText(c.oldMinutes)} →`} {hoursText(c.newMinutes)} af {by.get(c.byId) ?? "ukendt"}, {c.at.toLocaleString("da-DK", { timeZone: "Europe/Copenhagen" })}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {e.rule120 && !e.endDate && (() => {
        const n = sickDays12Months(spansOf(e.absences), today);
        const now = n >= 120;
        const near = n >= 100;
        return (
          <div className={`rounded-xl border p-4 text-sm ${now ? "border-rose-300 bg-rose-50 text-rose-900" : near ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700"}`}>
            <span className="font-semibold">120-dages-reglen: {n} sygedage med løn de seneste 12 måneder.</span>{" "}
            {now
              ? "Grænsen er nået. Skal I bruge reglen, skal opsigelsen gives nu, mens medarbejderen stadig er syg: 1 måneds varsel til udgangen af en måned. Venter I, mister I retten denne gang."
              : near
                ? `${120 - n} dage til grænsen. Overvej i god tid, om I vil bruge reglen.`
                : "Alle kalenderdage i en sygeperiode tæller, også weekender. Gælder ikke graviditet og barsel."}
          </div>
        );
      })()}
      {time && <HolidayBox b={holidayBalance(e, e.absences, today)} />}
      {time && (
        <Card title="Fravær">
          <AbsenceForm employeeId={e.id} backTo={here} forOther />
          <div className="mt-5 border-t border-slate-100 pt-3">
            <AbsenceList list={e.absences} backTo={here} mode="admin" />
          </div>
        </Card>
      )}

      {time && (
        <Card
          title="Kørsel"
          sub={`${e.homeAddress ? `Adresse: ${e.homeAddress}. ` : "Ingen hjemmeadresse endnu. "}${e.carPlates ? `Bil: ${e.carPlates}.` : ""}`}
          right={
            <a href={`/api/hr/koersel?medarbejder=${e.id}&maaned=${today.slice(0, 7)}`} className={btnLight}>
              Kørselsregnskab (PDF)
            </a>
          }
        >
          {await (async () => {
            const y = await tripsOfYear(e.id, Number(today.slice(0, 4)));
            const list = await prisma.trip.findMany({ where: { employeeId: e.id, date: { gte: new Date(`${addDays(today, -62)}T00:00:00Z`) } }, orderBy: { date: "desc" } });
            return <TripList list={list} backTo={here} mode="admin" payOf={y.pay} />;
          })()}
        </Card>
      )}

      {time && (
        <Card
          title="Kørsel til møder"
          sub="Anslået ud fra de fysiske møder booket i Arpo (ikke online, ikke aflyste), hvor personen sendte invitationen. Hvert møde regnes som tur-retur fra kontoret til kundens postnummer: luftlinjen gange 1,3. Kroner til årets høje sats. Det er et overblik - det er de godkendte ture ovenfor, der udbetales."
        >
          {await (async () => {
            const months = await meetingDrives(e.userId, e.id, 6);
            const MONTH = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
            const kr = (n: number) => `${n.toLocaleString("da-DK")} kr.`;
            if (!months.some((m) => m.meetings.length)) return <p className="text-sm text-slate-500">Ingen fysiske møder booket i Arpo de seneste 6 måneder.</p>;
            return (
              <ul className="divide-y divide-slate-100">
                {months.map((m) => (
                  <li key={m.ym} className="py-2">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                        <span className="font-medium text-slate-900 capitalize">
                          {MONTH[Number(m.ym.slice(5)) - 1]} {m.ym.slice(0, 4)}
                        </span>
                        <span className="text-slate-600">
                          {m.meetings.length} {m.meetings.length === 1 ? "møde" : "møder"}, ca. {m.km.toLocaleString("da-DK")} km, ca. {kr(m.kr)}
                          <span className="text-slate-400"> (registreret: {m.registeredKm.toLocaleString("da-DK")} km)</span>
                        </span>
                      </summary>
                      {m.meetings.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs text-slate-600">
                          {m.meetings.map((x, i) => (
                            <li key={i} className="flex justify-between gap-3">
                              <span>
                                {x.date.split("-").reverse().join(".")} {x.company}
                                {x.town ? `, ${x.town}` : ""}
                                {x.followUp ? <span className="text-slate-400"> (opfølgning)</span> : null}
                              </span>
                              <span className="whitespace-nowrap">{x.km == null ? "kan ikke placeres" : `${x.km.toLocaleString("da-DK")} km`}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {m.noPlace > 0 && <p className="mt-1 text-xs text-amber-700">{m.noPlace} møde{m.noPlace === 1 ? "" : "r"} uden postnummer i adressen er ikke regnet med.</p>}
                    </details>
                  </li>
                ))}
              </ul>
            );
          })()}
        </Card>
      )}

      {showPay && (
        <Card title="Løn" sub="Kun admin og personen selv kan se lønnen. Hver gang en admin åbner den, logges det.">
          {e.pay.length ? (
            <ul className="space-y-3">
              {e.pay.map((p, i) => (
                <li key={p.id} className={i ? "opacity-60" : ""}>
                  <PayLine p={p} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Ingen løn sat endnu.</p>
          )}
          <details className="mt-4 border-t border-slate-100 pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">Ny løn fra en dato</summary>
            <form action={addPayTerms.bind(null, e.id)} className="mt-3 space-y-3">
              <PayFields p={e.pay[0]} withDate />
              <button className={btn}>Gem lønnen</button>
            </form>
          </details>
        </Card>
      )}

      {showPay && (
        <Card title="Særlige vilkår" sub="Det, der er aftalt ud over kontraktens faste tekst. Står i kontrakten under Særlige vilkår. En garantiløn regnes med i lønsedler-grundlaget: er løn, timer og provision under garantien, betales forskellen.">
          {e.terms.length > 0 && (
            <ul className="mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {e.terms.map((t) => {
                const over = t.to && t.to < new Date(`${todayDk()}T00:00:00Z`);
                return (
                  <li key={t.id} className={`px-3 py-2.5 text-sm ${over ? "opacity-60" : ""}`}>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-semibold text-slate-900">{t.kind === "GUARANTEE" ? `Garantiløn ${((t.amountOre ?? 0) / 100).toLocaleString("da-DK")} kr. om måneden` : t.title}</span>
                      <span className="text-xs text-slate-500">
                        Fra {fmtDate(t.from)}
                        {t.to ? ` til og med ${fmtDate(t.to)}` : ""}
                        {over ? " (slut)" : ""}
                      </span>
                    </div>
                    {t.kind !== "GUARANTEE" && <p className="mt-1 text-slate-600">{t.text}</p>}
                    {!over && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <form action={endContractTerm.bind(null, t.id)} className="flex items-center gap-2">
                          <input type="date" name="termTo" required min={t.from.toISOString().slice(0, 10)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs" />
                          <button className={btnLight}>Slut den dag</button>
                        </form>
                        <form action={deleteContractTerm.bind(null, t.id)}>
                          <button className="text-xs font-medium text-rose-700 hover:underline">Slet (oprettet ved en fejl)</button>
                        </form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="space-y-2">
            <details className="rounded-lg border border-slate-200 px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">+ Garantiløn</summary>
              <form action={addContractTerm.bind(null, e.id)} className="mt-3 flex flex-wrap items-end gap-3">
                <input type="hidden" name="termKind" value="GUARANTEE" />
                <label>
                  <span className={label}>Mindst (kr. om måneden)</span>
                  <input name="termAmount" inputMode="decimal" required placeholder="5000" className={input} />
                </label>
                <label>
                  <span className={label}>Gælder fra</span>
                  <input type="date" name="termFrom" required className={input} />
                </label>
                <label>
                  <span className={label}>Til og med (valgfri)</span>
                  <input type="date" name="termTo" className={input} />
                </label>
                <button className={btn}>Gem garantilønnen</button>
                <p className="w-full text-xs text-slate-500">Fx timeløn 170 kr. og garantiløn 5.000 kr.: timerne × 170 kr. (og provision) regnes fra de 5.000 kr. Er det mindre, betales forskellen. Er det mere, får de det hele.</p>
              </form>
            </details>
            <details className="rounded-lg border border-slate-200 px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">+ Andet vilkår</summary>
              <form action={addContractTerm.bind(null, e.id)} className="mt-3 grid grid-cols-2 gap-3">
                <input type="hidden" name="termKind" value="OTHER" />
                <label className="col-span-2">
                  <span className={label}>Overskrift</span>
                  <input name="termTitle" required maxLength={80} placeholder="Fx Firmatelefon, Hjemmearbejde, Uddannelse" className={input} />
                </label>
                <label className="col-span-2">
                  <span className={label}>Hvad er aftalt</span>
                  <textarea name="termText" required maxLength={1000} rows={3} className={input} />
                </label>
                <label>
                  <span className={label}>Gælder fra</span>
                  <input type="date" name="termFrom" required className={input} />
                </label>
                <label>
                  <span className={label}>Til og med (valgfri)</span>
                  <input type="date" name="termTo" className={input} />
                </label>
                <div className="col-span-2">
                  <button className={btn}>Gem vilkåret</button>
                </div>
              </form>
            </details>
          </div>
        </Card>
      )}

      <Card title="Hvad de laver" sub="Timer på kunder i Arpo de seneste 30 dage (filmning, tours osv.).">
        {work.length ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {work.map((w) => (
              <li key={w.category ?? "x"} className="rounded-lg bg-slate-50 px-3 py-1.5">
                {CATEGORY_NAMES[w.category ?? ""] ?? "Mails"}: <span className="font-semibold tabular-nums">{hoursText(w._sum.minutes ?? 0)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Ingen timer på kunder de seneste 30 dage.</p>
        )}
      </Card>

      <Card
        title="Ansættelseskontrakt"
        sub={
          e.contractSignedAt
            ? `Underskrevet ${fmtDate(e.contractSignedAt)}.`
            : e.kind !== "SALARIED"
              ? "Har I en underskrevet aftale, så læg den ind her - den gemmes i Arpo og i Drev."
              : e.contractSentAt
                ? `Sendt til underskrift ${fmtDate(e.contractSentAt)}${e.contractViewedAt ? `, åbnet ${fmtDate(e.contractViewedAt)}` : ", ikke åbnet endnu"}.`
                : "Den godkendte kontrakt, udfyldt fra kortet. Ansættelsesbevisloven: senest 7 dage efter første arbejdsdag."
        }
      >
        {(() => {
          // The privacy notice: given with the contract (its appendix), or opened under Mig.
          const task = e.tasks.find((t) => t.label === PRIVACY_TASK_LABEL);
          return (
            <p className="mb-3 text-sm text-slate-600">
              Privatlivsmeddelelse:{" "}
              {task?.doneAt ? <span className="font-medium text-emerald-700">givet {fmtDate(task.doneAt)}</span> : <span className="font-medium text-amber-700">ikke givet endnu - den følger med kontrakten som bilag</span>}
              {" "}
              <a href="/arpo/mig/privatliv" target="_blank" rel="noopener" className="text-[#0071e3] hover:underline">
                Se teksten
              </a>
            </p>
          );
        })()}
        {e.documents.length > 0 && (
          <ul className="mb-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {e.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-900">{d.name}</span>
                {d.signedAt && <span className="text-xs text-slate-500">Underskrevet {fmtDate(d.signedAt)}</span>}
                {d.driveFileId ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">I Drev</span>
                ) : driveOn ? (
                  <form action={copyDocumentToDrive.bind(null, d.id)}>
                    <button className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100">Læg i Drev</button>
                  </form>
                ) : null}
                <a href={`/api/hr/dokument?id=${d.id}`} target="_blank" rel="noopener" className={btnLight}>
                  Åbn
                </a>
              </li>
            ))}
          </ul>
        )}
        {(e.kind === "SALARIED" || e.kind === "HOURLY") && !e.contractSignedAt && (() => {
            const problem = contractProblem(e, e.pay[0]);
            if (problem) return <p className="text-sm text-amber-800">{problem}</p>;
            return (
              <div>
                <EmploymentContractSend employeeId={e.id} defaultSickTo={CONTRACT_SIGNER.name} sent={Boolean(e.contractSentAt)} send={sendEmploymentContract.bind(null, e.id)} />
                {(e.pay[0]?.model === "MONTHLY_COMMISSION" || e.pay[0]?.model === "COMMISSION_ONLY") && <p className="mt-2 w-full text-xs text-amber-800">Kontrakten henviser til en vedlagt provisionsaftale - send den med.</p>}
              </div>
            );
          })()}
        <details className="mt-3 text-sm" open={!e.documents.length && (e.kind !== "SALARIED" || Boolean(e.contractSignedAt))}>
          <summary className="cursor-pointer font-medium text-slate-700">{e.documents.length ? "Læg en ny underskrevet kontrakt ind" : "Har I allerede en underskrevet kontrakt? Læg den ind"}</summary>
          <form action={uploadSignedContract.bind(null, e.id)} className="mt-3 flex flex-wrap items-end gap-3">
            <label className="min-w-[220px] flex-1">
              <span className={label}>Kontrakten (PDF)</span>
              <input type="file" name="contractFile" accept="application/pdf,.pdf" required className={input} />
            </label>
            <label>
              <span className={label}>Underskrevet den</span>
              <input type="date" name="contractSignedOn" required max={todayDk()} className={input} />
            </label>
            <button className={btn}>Gem kontrakten</button>
            <p className="w-full text-xs text-slate-500">Den gemmes i Arpo{driveOn ? " og i Drev (mappen Nextview360 - Ansættelseskontrakter)" : ""}. Kun admin og personen selv kan åbne den, og hver gang logges det.</p>
          </form>
        </details>
      </Card>

      {(["start", "stop"] as const).map((phase) => {
        const list = e.tasks.filter((t) => t.phase === phase);
        if (phase === "stop" && !list.length) return null;
        const done = list.filter((t) => t.doneAt).length;
        return (
          <Card key={phase} title={phase === "start" ? "Når de starter" : "Når de stopper"} sub={`${done} af ${list.length} klaret`}>
            <ul className="space-y-1.5">
              {list.map((t) => (
                <li key={t.id}>
                  <form action={toggleHrTask.bind(null, t.id)}>
                    <button className="flex items-start gap-2.5 text-left text-sm">
                      <span className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded border text-[10px] ${t.doneAt ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white"}`}>{t.doneAt ? "✓" : ""}</span>
                      <span className={t.doneAt ? "text-slate-400 line-through" : "text-slate-800"}>{t.label}</span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={addHrTask.bind(null, e.id, phase)} className="mt-3 flex gap-2">
              <input name="label" maxLength={200} placeholder="Tilføj et punkt" className={input} />
              <button className={btnLight}>Tilføj</button>
            </form>
          </Card>
        );
      })}

      <Card
        title="Fratrædelse"
        sub={
          e.noticeGivenAt
            ? `Opsagt ${fmtDate(e.noticeGivenAt)} af ${e.noticeBy === "employee" ? "medarbejderen" : "Nextview360"}. Sidste arbejdsdag ${fmtDate(e.endDate)}. Adgangen til Arpo lukker dagen efter.`
            : "Når nogen siger op eller bliver opsagt: varslet regnes ud efter funktionærloven, og adgangen lukker af sig selv efter sidste dag."
        }
      >
        {e.noticeGivenAt ? (
          <form action={withdrawNotice.bind(null, e.id)}>
            <button className={btnLight}>Træk opsigelsen tilbage</button>
          </form>
        ) : (
          <form action={giveNotice.bind(null, e.id)} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label>
              <span className={label}>Opsagt af</span>
              <select name="by" className={input}>
                <option value="employer">Nextview360</option>
                <option value="employee">Medarbejderen</option>
              </select>
            </label>
            <label>
              <span className={label}>Opsagt den</span>
              <input type="date" name="noticeDay" required defaultValue={today} className={input} />
            </label>
            <label>
              <span className={label}>Sidste dag (kun ved anden aftale)</span>
              <input type="date" name="lastDay" className={input} />
            </label>
            <div className="flex items-end">
              <button className={btn}>Registrér opsigelsen</button>
            </div>
            <p className="col-span-2 text-xs text-slate-500 sm:col-span-4">
              {(() => {
                const a = noticeEnd(e.kind, e.startDate.toISOString().slice(0, 10), e.probationEnd?.toISOString().slice(0, 10) ?? null, today, "employer");
                const b = noticeEnd(e.kind, e.startDate.toISOString().slice(0, 10), e.probationEnd?.toISOString().slice(0, 10) ?? null, today, "employee");
                return a && b
                  ? `Opsagt i dag: af Nextview360 er sidste dag ${fmtDate(a.lastDay)} (${a.why.charAt(0).toLowerCase()}${a.why.slice(1)}) Af medarbejderen: ${fmtDate(b.lastDay)}. Opsigelsen skal gives skriftligt. 120-dages-reglen gælder kun, hvis den står i kontrakten.`
                  : "Varslet følger kontrakten (ikke funktionærloven) - skriv sidste dag. Er en timelønnet funktionær (over 8 timer om ugen), gælder funktionærlovens varsel også."
              })()}
            </p>
          </form>
        )}
      </Card>

      <Card title="Ansættelse">
        <form action={updateEmployee.bind(null, e.id)} className="space-y-4">
          <EmploymentFields e={e} phone={e.user.phone} leaders={leaders.map((l) => ({ id: l.id, name: `${l.name}${l.lastName ? ` ${l.lastName}` : ""}` }))} />
          {time && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label>
                <span className={label}>Overført ferie (dage)</span>
                <input name="vacationCarryDays" inputMode="decimal" defaultValue={String(e.vacationCarryDays).replace(".", ",")} className={input} />
              </label>
              <label>
                <span className={label}>Til ferieåret, der begyndte</span>
                <input type="date" name="vacationCarryFrom" defaultValue={e.vacationCarryFrom?.toISOString().slice(0, 10) ?? ""} className={input} />
              </label>
            </div>
          )}
          <button className={btn}>Gem</button>
        </form>
      </Card>
    </div>
  );
}
