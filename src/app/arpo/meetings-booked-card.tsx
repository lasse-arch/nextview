import type { MeetingsBookedDay } from "@/lib/meetings-booked-data";

const BAR_MAX = 72;
const barHeight = (n: number, max: number) => `${n === 0 ? 2 : Math.max(6, (n / max) * BAR_MAX)}px`;
const word = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Salg/møder lavet denne uge", Monday to Sunday: per day a meetings bar (indigo) and a sales bar (green). */
export function MeetingsBookedCard({ days }: { days: MeetingsBookedDay[] }) {
  const meetings = days.reduce((s, d) => s + d.count, 0);
  const sales = days.reduce((s, d) => s + d.sales, 0);
  const max = Math.max(1, ...days.map((d) => Math.max(d.count, d.sales)));

  const sellers = new Map<string, { meetings: number; sales: number }>();
  for (const d of days) {
    for (const s of d.bySeller) {
      const cur = sellers.get(s.name) ?? { meetings: 0, sales: 0 };
      sellers.set(s.name, { ...cur, meetings: cur.meetings + s.count });
    }
    for (const s of d.salesBySeller) {
      const cur = sellers.get(s.name) ?? { meetings: 0, sales: 0 };
      sellers.set(s.name, { ...cur, sales: cur.sales + s.count });
    }
  }
  const bySeller = [...sellers.entries()].sort((a, b) => b[1].sales - a[1].sales || b[1].meetings - a[1].meetings);
  const sellerText = (m: number, s: number) =>
    [m > 0 ? word(m, "møde", "møder") : "", s > 0 ? word(s, "salg", "salg") : ""].filter(Boolean).join(" og ");

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">Salg/møder lavet denne uge</h2>
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-400" />
            Møder
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Salg
          </span>
        </div>
      </div>
      <div className="mt-1 flex items-baseline gap-6">
        <p className="text-3xl font-semibold text-slate-900">
          {meetings}
          <span className="ml-2 text-sm font-normal text-indigo-600">{meetings === 1 ? "møde" : "møder"}</span>
        </p>
        <p className="text-3xl font-semibold text-slate-900">
          {sales}
          <span className="ml-2 text-sm font-normal text-emerald-600">salg</span>
        </p>
      </div>
      {bySeller.length > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          {bySeller.map(([name, n]) => `${name}: ${sellerText(n.meetings, n.sales)}`).join(", ")}
        </p>
      )}
      <div className="mt-4 flex h-28 items-end gap-2">
        {days.map((d) => {
          const who = [
            ...d.bySeller.map((s) => `${s.name} ${word(s.count, "møde", "møder")}`),
            ...d.salesBySeller.map((s) => `${s.name} ${word(s.count, "salg", "salg")}`),
          ];
          return (
            <div
              key={d.dayKey}
              className="flex h-full flex-1 items-end justify-center gap-1"
              title={`${d.label}: ${word(d.count, "møde", "møder")} og ${word(d.sales, "salg", "salg")}${
                who.length > 0 ? ` (${who.join(", ")})` : ""
              }`}
            >
              {[
                { n: d.count, bar: d.isToday ? "bg-indigo-600" : "bg-indigo-300", text: "text-indigo-600" },
                { n: d.sales, bar: d.isToday ? "bg-emerald-600" : "bg-emerald-400", text: "text-emerald-700" },
              ].map((b, i) => (
                <div key={i} className="flex h-full max-w-14 flex-1 flex-col items-center justify-end gap-1">
                  {b.n > 0 && <span className={`text-[10px] font-semibold ${b.text}`}>{b.n}</span>}
                  <div className={`w-full rounded-t ${b.n === 0 ? "bg-slate-200" : b.bar}`} style={{ height: barHeight(b.n, max) }} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-2">
        {days.map((d) => (
          <span
            key={d.dayKey}
            className={`flex-1 truncate text-center text-[10px] ${d.isToday ? "font-semibold text-slate-700" : "text-slate-400"}`}
          >
            {d.label.split(" ")[0].replace(".", "")}
          </span>
        ))}
      </div>
    </div>
  );
}
