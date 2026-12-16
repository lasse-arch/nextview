import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { resumeStalledReportQueue } from "@/lib/customer-report-service";
import { prisma } from "@/lib/db";
import { getDashboardData } from "@/lib/dashboard-data";
import { stageLabels, invoiceStatusLabels, formatDKK } from "@/lib/labels";
import { getQuoteOfTheDay } from "@/lib/quotes";
import { getGoalsForDashboard } from "@/lib/goals-data";
import { GoalsCard } from "./goals-card";
import { getCustomerMapPoints } from "@/lib/customer-map-data";
import { DenmarkMap } from "./denmark-map";
import { StatTile } from "./stat-tile";
import { SoldTotalReportButton } from "./sold-total-report-button";
import { MonthlySalesChart } from "./monthly-sales-chart";
import { getRecentActivity, getUserLastActive } from "@/lib/activity";
import { ActivityFeed } from "./activity-feed";
import { LastActiveCard } from "./last-active-card";
import { getDashboardGreeting } from "@/lib/greeting";
import { getCommissionPeriodReminder } from "@/lib/commission-period-reminder-data";
import { CommissionPeriodReminderCard } from "./commission-period-reminder-card";
import { getMeetingsBookedThisWeek } from "@/lib/meetings-booked-data";
import { MeetingsBookedCard } from "./meetings-booked-card";
import { overdueTasksFor } from "@/lib/overdue-tasks";
import { OverdueTasksCard } from "./overdue-tasks-card";

const FUNNEL_SHADES = [
  "bg-blue-200",
  "bg-blue-300",
  "bg-blue-400",
  "bg-blue-500",
  "bg-blue-600",
  "bg-blue-700",
  "bg-blue-800",
];

const INVOICE_STATUS_STYLE: Record<string, { dot: string; text: string }> = {
  DRAFT_CREATED: { dot: "bg-emerald-500", text: "text-emerald-700" },
  PENDING: { dot: "bg-amber-500", text: "text-amber-700" },
  FAILED: { dot: "bg-red-500", text: "text-red-700" },
  IMPORTED: { dot: "bg-slate-400", text: "text-slate-600" },
};

export default async function DashboardPage() {
  const user = await getCurrentUser();
  // The dashboard is opened far more often than Stats - also restarts a
  // stalled visitor-report queue (see resumeStalledReportQueue).
  after(() => resumeStalledReportQueue());
  const isAdmin = user?.role === "ADMIN";
  const [data, goals, users, customerMapPoints, activity, lastActive, commissionPeriodReminder, meetingsBooked, overdue] = await Promise.all([
    getDashboardData(isAdmin ? undefined : user?.id),
    user ? getGoalsForDashboard(user) : Promise.resolve([]),
    prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getCustomerMapPoints(),
    getRecentActivity(),
    getUserLastActive(),
    user ? getCommissionPeriodReminder(user) : Promise.resolve(null),
    getMeetingsBookedThisWeek(),
    user ? overdueTasksFor(user.id) : Promise.resolve([]),
  ]);

  const funnelMax = Math.max(1, ...data.funnel.map((f) => f.count));
  const totalInvoices = data.invoiceStatuses.reduce((s, i) => s + i.count, 0);
  const quote = getQuoteOfTheDay();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{getDashboardGreeting(user?.name ?? "")}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isAdmin
            ? "Overblik over pipeline, salg, provision og fakturering"
            : "Overblik over din pipeline, salg og provision"}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-gradient-to-r from-slate-900 to-slate-700 px-5 py-4 text-white shadow-sm">
        <p className="text-sm italic leading-relaxed">&ldquo;{quote.text}&rdquo;</p>
        <p className="mt-1 text-xs text-slate-300">— {quote.author}</p>
      </div>

      {overdue.length > 0 && <OverdueTasksCard tasks={overdue} />}

      {commissionPeriodReminder && user?.commissionReminderHiddenFor !== commissionPeriodReminder.periodStart && <CommissionPeriodReminderCard reminder={commissionPeriodReminder} />}

      <div className="grid grid-flow-row-dense grid-cols-2 gap-3 sm:grid-flow-row sm:grid-cols-3 lg:grid-cols-6">
        <StatTile
          label="Aktiv pipeline"
          value={formatDKK(data.pipelineValue)}
          sub={`${data.pipelineCount} åbne deals`}
          money
        />
        <StatTile
          label="Solgt i alt"
          value={formatDKK(data.soldValue)}
          sub={`MRR + etableringspris · ${data.soldCount} kunder`}
          money
          badge={<SoldTotalReportButton total={data.soldValue} breakdown={data.soldBreakdown} />}
        />
        <StatTile
          label="Solgt denne måned"
          value={formatDKK(data.soldThisMonthValue)}
          sub={`${data.soldThisMonthCount} deals`}
          money
          tooltipRows={data.soldThisMonthDeals.map((d) => ({ label: d.name, value: formatDKK(d.value) }))}
        />
        <StatTile
          label="Etablering solgt denne måned"
          value={formatDKK(data.establishmentFeeTotal)}
          sub={`${data.establishmentFeeCount} deals`}
          money
          tooltipRows={data.establishmentFeeDeals.map((d) => ({ label: d.name, value: formatDKK(d.value) }))}
        />
        <StatTile label="Provision skyldig" value={formatDKK(data.commissionOwed)} sub="Afventer + forfalden" money />
        <StatTile
          label="Kontrakter ude"
          value={formatDKK(data.contractsOutValue)}
          sub={`${data.contractsOutCount} venter på underskrift`}
          money
          tooltipRows={data.contractsOutDeals.map((d) => ({ label: d.name, value: formatDKK(d.value) }))}
        />
      </div>

      <MeetingsBookedCard days={meetingsBooked} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ActivityFeed items={activity} />
        </div>
        <LastActiveCard users={lastActive} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Pipeline pr. stadie</h2>
            {data.lostCount > 0 && (
              <span className="text-xs text-slate-500">
                Tabt: <span className="font-medium text-red-600">{data.lostCount} stk</span> (
                <span className="money">{formatDKK(data.lostValue)}</span>)
              </span>
            )}
          </div>
          <div className="mt-4 space-y-2.5">
            {data.funnel.map((f, i) => (
              <div key={f.stage} className="flex items-center gap-3" title={`${f.count} deals · ${formatDKK(f.value)}`}>
                <div className="w-36 shrink-0 text-xs text-slate-500">{stageLabels[f.stage]}</div>
                <div className="h-4 flex-1 rounded-full bg-slate-100">
                  <div
                    className={`h-4 rounded-full ${FUNNEL_SHADES[i]}`}
                    style={{ width: `${Math.max(3, (f.count / funnelMax) * 100)}%` }}
                  />
                </div>
                <div className="w-14 shrink-0 text-right text-xs font-medium text-slate-700">{f.count}</div>
                <div className="money w-24 shrink-0 text-right text-xs text-slate-400">{formatDKK(f.value)}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Fakturastatus</h2>
          <div className="mt-4 space-y-3">
            {data.invoiceStatuses.map((row) => {
              const style = INVOICE_STATUS_STYLE[row.status];
              const pct = totalInvoices > 0 ? (row.count / totalInvoices) * 100 : 0;
              return (
                <div key={row.status}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      {invoiceStatusLabels[row.status]}
                    </span>
                    <span className={`font-medium ${style.text}`}>{row.count}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                    <div className={`h-1.5 rounded-full ${style.dot}`} style={{ width: `${Math.max(row.count > 0 ? 3 : 0, pct)}%` }} />
                  </div>
                </div>
              );
            })}
            {totalInvoices === 0 && <p className="text-xs text-slate-400">Ingen fakturaer endnu.</p>}
          </div>
        </div>

        <div className="lg:col-span-3">
          <GoalsCard goals={goals} isAdmin={isAdmin} currentUserId={user?.id ?? ""} users={users} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${isAdmin ? "" : "lg:col-span-3"}`}>
          <MonthlySalesChart salesData={data.monthly} establishmentData={data.monthlyEstablishment} />
        </div>

        {isAdmin && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <h2 className="text-sm font-semibold text-slate-900">Sælgere</h2>
            <div className="overflow-x-auto">
            <table className="mt-3 w-full min-w-[640px] text-sm">
              <thead className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Sælger</th>
                  <th className="px-3 py-1.5 text-right font-medium">Live-kunder</th>
                  <th className="px-3 py-1.5 text-right font-medium">Værdi</th>
                  <th className="px-3 py-1.5 text-right font-medium">Provision afventer</th>
                  <th className="py-1.5 pl-3 text-right font-medium">Provision udbetalt</th>
                </tr>
              </thead>
              <tbody>
                {data.sellers.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="whitespace-nowrap py-1.5 pr-3 text-slate-800">
                      {s.name}
                      {!s.isCommissionBased && (
                        <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                          Ikke provision
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right text-slate-600">{s.wonCount}</td>
                    <td className="money px-3 py-1.5 text-right text-slate-600">{formatDKK(s.wonValue)}</td>
                    <td className="money px-3 py-1.5 text-right text-amber-700">{formatDKK(s.commissionPending)}</td>
                    <td className="money py-1.5 pl-3 text-right text-emerald-700">{formatDKK(s.commissionPaid)}</td>
                  </tr>
                ))}
                {data.sellers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-400">
                      Ingen data endnu.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>

      {customerMapPoints.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Vores kunder i Danmark</h2>
          <p className="mt-1 text-xs text-slate-500">Kunder med underskrevet aftale. Hold musen over en prik for at se, hvem det er.</p>
          <div className="mt-4">
            <DenmarkMap points={customerMapPoints} />
          </div>
        </div>
      )}
    </div>
  );
}
