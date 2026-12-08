import { firstFigure, isLaunch, monthName, REPORT_PARTS, type LaunchNumbers, type ReportNumbers, type ReportText } from "@/lib/sites/report-shared";
import { TEXT, type Lang } from "./text";

/*
 * Månedsrapporten in /kunde: the newest approved report open, the older ones
 * folded. Only reports the team has read and approved reach this page
 * (customerSites in page.tsx), and only on the customer's own deals.
 */

export type CustomerReport = { id: string; month: string; text: ReportText; numbers: ReportNumbers | LaunchNumbers };

const fmt = (n: number, lang: Lang) => n.toLocaleString(lang === "en" ? "en-GB" : "da-DK");

function Figures({ n, lang }: { n: ReportNumbers | LaunchNumbers; lang: Lang }) {
  const t = TEXT[lang].report;
  if (isLaunch(n)) return <LaunchFigures n={n} lang={lang} />;
  const first = firstFigure(n);
  const rows: [string, number, number][] = [
    [first.visits ? t.visits : t.views, first.v, first.prev],
    [t.actions, n.site.actions, n.site.prevActions],
    [t.leads, n.site.leads, n.site.prevLeads],
    ...(n.google ? ([[t.clicks, n.google.clicks, n.google.prevClicks]] as [string, number, number][]) : []),
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rows.map(([label, v, p]) => {
        const c = p > 0 ? Math.round(((v - p) / p) * 100) : null;
        return (
          <div key={label} className="rounded-2xl bg-[#f5f5f7] p-3">
            <div className="text-[12px] text-[#6e6e73]">{label}</div>
            <div className="text-[22px] font-semibold tabular-nums leading-tight">{fmt(v, lang)}</div>
            <div className="text-[11px] text-[#8e8e93]">{c === null ? t.before(fmt(p, lang)) : <span className={c >= 0 ? "text-[#248a3d]" : "text-[#d70015]"}>{t.vs(c)}</span>}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Before and after the move: Google's numbers before against after, and the moving list. */
function LaunchFigures({ n, lang }: { n: LaunchNumbers; lang: Lang }) {
  const t = TEXT[lang].report;
  // Words found before the move that are still as high (within 2 places) or higher.
  const measured = n.ranks.filter((r) => r.before != null);
  const kept = measured.filter((r) => r.after != null && r.after <= r.before! + 2).length;
  const tiles: [string, number, string, number | null][] = [
    ...(n.google
      ? ([
          [t.clicks, n.google.clicks, t.beforeMove(fmt(n.google.prevClicks, lang)), n.google.prevClicks > 0 ? Math.round(((n.google.clicks - n.google.prevClicks) / n.google.prevClicks) * 100) : null],
          [t.top10, n.google.top10, t.beforeMove(fmt(n.google.prevTop10, lang)), null],
        ] as [string, number, string, number | null][])
      : []),
    ...(measured.length ? ([[t.kept, kept, t.keptOf(measured.length), null]] as [string, number, string, number | null][]) : []),
    [t.redirects, n.redirects, t.redirectsNote, null],
    [t.leads, n.site.leads, t.afterMove, null],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map(([label, v, note, c]) => (
        <div key={label} className="rounded-2xl bg-[#f5f5f7] p-3">
          <div className="text-[12px] text-[#6e6e73]">{label}</div>
          <div className="text-[22px] font-semibold tabular-nums leading-tight">{fmt(v, lang)}</div>
          <div className="text-[11px] text-[#8e8e93]">{c === null ? note : <span className={c >= 0 ? "text-[#248a3d]" : "text-[#d70015]"}>{`${c >= 0 ? "+" : ""}${c}%, ${note}`}</span>}</div>
        </div>
      ))}
    </div>
  );
}

const titleOf = (r: CustomerReport, lang: Lang) => (isLaunch(r.numbers) ? TEXT[lang].report.launchTitle : monthName(r.month));

function Body({ r, lang }: { r: CustomerReport; lang: Lang }) {
  const t = TEXT[lang].report;
  return (
    <div className="space-y-4">
      <Figures n={r.numbers} lang={lang} />
      {REPORT_PARTS.map(([k]) =>
        r.text[k].trim() ? (
          <div key={k}>
            <h4 className="text-[15px] font-semibold">{k === "next" && isLaunch(r.numbers) ? t.nowWe : t.parts[k]}</h4>
            <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-[#1d1d1f]">{r.text[k]}</p>
          </div>
        ) : null
      )}
      <a href={`/api/kunde/rapport/${r.id}/pdf?lang=${lang}`} className="inline-flex rounded-full bg-[#f2f2f7] px-3 py-1.5 text-[14px] font-medium text-[#1d1d1f] hover:bg-[#e9e9eb]">
        {TEXT[lang].download}
      </a>
    </div>
  );
}

export function SiteReports({ reports, lang }: { reports: CustomerReport[]; lang: Lang }) {
  if (!reports.length) return null;
  const t = TEXT[lang].report;
  const [newest, ...older] = reports;
  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6">
      <h2 className="text-[18px] font-bold tracking-tight">
        {isLaunch(newest.numbers) ? t.launchTitle : <>{t.title}: <span className="capitalize">{monthName(newest.month)}</span></>}
      </h2>
      <p className="mb-4 mt-0.5 text-[14px] text-[#6e6e73]">{isLaunch(newest.numbers) ? t.launchLead : t.lead}</p>
      <Body r={newest} lang={lang} />
      {older.length > 0 && (
        <div className="mt-5 border-t border-black/[.06] pt-3">
          <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[#8e8e93]">{t.older}</h3>
          {older.map((r) => (
            <details key={r.id} className="group border-b border-black/[.06] py-2 last:border-0">
              <summary className="cursor-pointer list-none text-[15px] font-medium capitalize">
                <span className="mr-2 inline-block text-[10px] text-[#8e8e93] transition group-open:rotate-90">▶</span>
                {titleOf(r, lang)}
              </summary>
              <div className="pt-3">
                <Body r={r} lang={lang} />
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
