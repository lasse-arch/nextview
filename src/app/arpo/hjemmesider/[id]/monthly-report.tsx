"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { approveSiteReport, saveSiteReport, setReportMails, writeSiteReport } from "@/lib/actions/site-report";
import { reportNoticeText } from "@/lib/sites/report-notice-text";
import { firstFigure, isLaunch, lastWholeMonth, MAX_PART, monthBefore, monthName, REPORT_PARTS, type LaunchNumbers, type ReportNumbers, type ReportText } from "@/lib/sites/report-shared";
import { Area, blueBtn, Group, smallBtn } from "./ui";

/*
 * Månedsrapport: nextviewAI writes the month's report from the numbers (the
 * cron does it on the 4th, or "Skriv rapporten" here); the team reads it,
 * corrects the text and approves it. Only an approved report is shown to the
 * customer in /kunde. No mail goes out from here.
 */

export type SiteReportRow = {
  id: string;
  month: string;
  status: string;
  text: ReportText;
  numbers: ReportNumbers | LaunchNumbers;
  writtenByName: string | null;
  editedByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  updatedAt: string;
};

const day = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });

export function MonthlyReports({ siteId, live, reports, reportMails, domain }: { siteId: string; live: boolean; reports: SiteReportRow[]; reportMails?: { on: boolean } | null; domain: string }) {
  // The last six whole months, and any older month that has a report.
  const months = useMemo(() => {
    const list = [lastWholeMonth()];
    while (list.length < 6) list.push(monthBefore(list[list.length - 1]));
    for (const r of reports) if (!list.includes(r.month)) list.push(r.month);
    return list.sort().reverse();
  }, [reports]);
  const [month, setMonth] = useState(reports[0]?.month ?? months[0]);
  const report = reports.find((r) => r.month === month) ?? null;

  if (!live)
    return (
      <Group title="Månedsrapport">
        <p className="text-[14px] text-[#6e6e73]">Rapporterne kommer, når siden har været udgivet en hel måned.</p>
      </Group>
    );

  return (
    <>
      <Group title="Måned" hint="nextviewAI skriver rapporten ud fra månedens tal d. 4. i hver måned. Læs den, ret teksten og godkend den. Kunden ser den først i /kunde, når den er godkendt.">
        <div className="flex flex-wrap gap-1.5">
          {months.map((m) => {
            const r = reports.find((x) => x.month === m);
            return (
              <button key={m} type="button" onClick={() => setMonth(m)} className={`rounded-full px-3 py-1 text-[13px] font-medium ${m === month ? "bg-[#1d1d1f] text-white" : "bg-[#f2f2f7] text-[#1d1d1f] hover:bg-[#e9e9eb]"}`}>
                <span className="capitalize">{monthName(m)}</span>
                {r && <span className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${r.status === "godkendt" ? "bg-[#34c759]" : "bg-[#ff9500]"}`} />}
              </button>
            );
          })}
        </div>
      </Group>
      {reportMails && <ReportMailsToggle siteId={siteId} on={reportMails.on} domain={domain} />}
      <ReportWork key={month} siteId={siteId} report={report} empty={`Der er ingen rapport for ${monthName(month)} endnu.`} write={() => writeSiteReport(siteId, month)} figures={report && !isLaunch(report.numbers) ? <ReportFigures n={report.numbers} /> : null} />
    </>
  );
}

type WriteResult = { ok: true } | { ok: false; error: string };

/**
 * One report: write it (or write it again), its status, the numbers it was written from, and the four parts to correct
 * and approve. Shared by Månedsrapport and the before-and-after report in Flytning og lancering.
 */
export function ReportWork({ siteId, report, empty, write, figures, canWrite = true }: { siteId: string; report: SiteReportRow | null; empty: string; write: () => Promise<WriteResult>; figures: React.ReactNode; canWrite?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState<ReportText | null>(report?.text ?? null);
  const [busy, setBusy] = useState<"" | "write" | "save" | "approve">("");
  const [error, setError] = useState("");
  // The report written or saved again: start from what is stored.
  const shownKey = `${report?.id}:${report?.updatedAt}`;
  const [seen, setSeen] = useState(shownKey);
  if (seen !== shownKey) {
    setSeen(shownKey);
    setText(report?.text ?? null);
    setError("");
  }
  const dirty = Boolean(report && text && REPORT_PARTS.some(([k]) => text[k] !== report.text[k]));
  const approved = report?.status === "godkendt";
  const failed = { ok: false as const, error: "Det gik ikke. Prøv igen." };

  async function doWrite() {
    if (report && !confirm("Skriv rapporten igen? Rettelserne i teksten forsvinder.")) return;
    setBusy("write");
    setError("");
    const r = await write().catch(() => failed);
    setBusy("");
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  async function act(kind: "save" | "approve", fn: () => Promise<WriteResult>) {
    setBusy(kind);
    setError("");
    const r = await fn().catch(() => failed);
    setBusy("");
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    return true;
  }
  async function approve(on: boolean) {
    if (!report) return;
    if (on && dirty && !(await act("save", () => saveSiteReport(siteId, report.id, text!)))) return;
    if (await act("approve", () => approveSiteReport(siteId, report.id, on))) router.refresh();
  }

  return (
    <>
      <Group>
        {!report ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-[14px] text-[#6e6e73]">{empty}</p>
            {canWrite && (
              <button type="button" className={blueBtn} disabled={Boolean(busy)} onClick={doWrite}>
                {busy === "write" ? "nextviewAI skriver…" : "Skriv rapporten"}
              </button>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-[#6e6e73]">
            {approved ? (
              <>
                <span className="font-medium text-[#248a3d]">Godkendt</span> af {report.approvedByName} {report.approvedAt ? day(report.approvedAt) : ""}. Kunden kan se den i /kunde under Statistik.
              </>
            ) : (
              <>
                <span className="font-medium text-[#c93400]">Kladde</span>, skrevet af {report.writtenByName ?? "nextviewAI"}
                {report.editedByName ? `, rettet af ${report.editedByName}` : ""}. Kunden kan ikke se den endnu.
              </>
            )}
          </p>
        )}
        {busy === "write" && <p className="text-[13px] text-[#6e6e73]">Det tager typisk et minut eller to.</p>}
        {error && <p className="text-[13px] text-[#d70015]">{error}</p>}
      </Group>

      {report && (
        <>
          {figures}
          <Group title="Teksten til kunden">
            {REPORT_PARTS.map(([k, title]) => (
              <div key={k}>
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="text-[13px] font-medium text-[#6e6e73]">{title}</span>
                  <span className={`text-[11px] tabular-nums ${(text?.[k].length ?? 0) > MAX_PART ? "text-[#d70015]" : "text-[#aeaeb2]"}`}>{text?.[k].length ?? 0}</span>
                </div>
                {approved ? <p className="whitespace-pre-line text-[14px] leading-relaxed">{report.text[k]}</p> : <Area value={text?.[k] ?? ""} rows={4} onChange={(v) => setText({ ...(text ?? report.text), [k]: v })} />}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {approved ? (
                <button type="button" className={smallBtn} disabled={Boolean(busy)} onClick={() => approve(false)}>
                  Træk godkendelsen tilbage
                </button>
              ) : (
                <>
                  <button type="button" className={blueBtn} disabled={Boolean(busy)} onClick={() => approve(true)}>
                    {busy === "approve" ? "Godkender…" : "Godkend og vis for kunden"}
                  </button>
                  <button type="button" className={smallBtn} disabled={!dirty || Boolean(busy)} onClick={() => act("save", () => saveSiteReport(siteId, report.id, text!)).then((ok) => ok && router.refresh())}>
                    {busy === "save" ? "Gemmer…" : "Gem rettelser"}
                  </button>
                  {canWrite && (
                    <button type="button" className={`${smallBtn} ml-auto`} disabled={Boolean(busy)} onClick={doWrite}>
                      {busy === "write" ? "nextviewAI skriver…" : "Skriv igen"}
                    </button>
                  )}
                </>
              )}
              <a className={smallBtn} href={`/api/sites/${siteId}/rapport/${report.id}/pdf`} title={dirty ? "PDF'en viser den gemte tekst." : undefined}>
                Hent PDF
              </a>
            </div>
          </Group>
        </>
      )}
    </>
  );
}

/** The month's main numbers against the month before, and the words' places. */
export function ReportFigures({ n }: { n: ReportNumbers }) {
  const first = firstFigure(n);
  const tiles: [string, number, number][] = [
    [first.visits ? "Besøg" : "Sidevisninger", first.v, first.prev],
    ["Handlinger", n.site.actions, n.site.prevActions],
    ["Henvendelser", n.site.leads, n.site.prevLeads],
    ...(n.google ? ([["Klik fra Google", n.google.clicks, n.google.prevClicks]] as [string, number, number][]) : []),
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([t, v, p]) => {
          const change = p ? Math.round(((v - p) / p) * 100) : null;
          return (
            <div key={t} className="rounded-2xl bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-black/[.04]">
              <div className="text-[12px] text-[#6e6e73]">{t}</div>
              <div className="text-[24px] font-semibold tabular-nums leading-tight">{v.toLocaleString("da-DK")}</div>
              <div className="text-[11px] text-[#8e8e93]">{change === null ? `før ${p}` : <span className={change >= 0 ? "text-[#248a3d]" : "text-[#d70015]"}>{change >= 0 ? "+" : ""}{change}% mod måneden før</span>}</div>
            </div>
          );
        })}
      </div>
      {n.ranks.length > 0 && (
        <Group title="Placeringer på Google">
          <ul className="divide-y divide-black/[.05] text-[14px]">
            {n.ranks.map((r) => {
              const up = r.position != null && (r.prev == null || r.position < r.prev);
              const down = r.prev != null && (r.position == null || r.position > r.prev);
              return (
                <li key={r.query} className="flex items-baseline gap-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate">{r.query}</span>
                  {r.volume != null && <span className="text-[12px] text-[#8e8e93]">{r.volume.toLocaleString("da-DK")} søg./md.</span>}
                  <span className="w-16 text-right tabular-nums font-medium">{r.position ?? "over 100"}</span>
                  <span className={`w-14 text-right text-[12px] tabular-nums ${up ? "text-[#248a3d]" : down ? "text-[#d70015]" : "text-[#8e8e93]"}`}>{r.prev == null ? "ny" : r.position == null ? `fra ${r.prev}` : r.prev === r.position ? "=" : `${r.prev > r.position ? "+" : ""}${r.prev - r.position}`}</span>
                </li>
              );
            })}
          </ul>
        </Group>
      )}
    </>
  );
}

/** "Mail når rapporten er klar": a switch for the team, with the mail as the customer gets it (lib/sites/report-notice.ts). */
function ReportMailsToggle({ siteId, on: initialOn, domain }: { siteId: string; on: boolean; domain: string }) {
  const [on, setOn] = useState(initialOn);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const mail = reportNoticeText({ domain, link: "https://nextview360.dk/kunde?side=tal", launch: false, month: lastWholeMonth(), visits: 1240, visitsCounted: true, actions: 86, leads: 9 });
  return (
    <Group title="Mail til kunden">
      <label className="flex cursor-pointer items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium">Mail når rapporten er godkendt</div>
          <div className="text-[13px] leading-snug text-[#6e6e73]">Kundens ejere og medarbejdere får en kort mail med månedens tre tal og et link til Statistik. Én gang pr. rapport.</div>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={on}
          disabled={pending}
          aria-label="Mail når rapporten er godkendt"
          onChange={(e) => {
            const v = e.target.checked;
            start(async () => {
              setError(null);
              const r = await setReportMails(siteId, v);
              if (r.ok) setOn(v);
              else setError(r.error);
            });
          }}
        />
        <span aria-hidden className={`mt-0.5 flex h-[26px] w-[44px] flex-none items-center rounded-full p-[2px] transition ${on ? "bg-[#34c759]" : "bg-[#e9e9eb]"}`}>
          <span className={`h-[22px] w-[22px] rounded-full bg-white shadow transition ${on ? "translate-x-[18px]" : ""}`} />
        </span>
      </label>
      {error && <p className="mt-2 text-[13px] text-[#d70015]">{error}</p>}
      <details className="mt-3 text-[13px]">
        <summary className="cursor-pointer text-[#0071e3]">Se mailen (med eksempeltal)</summary>
        <div className="mt-2 rounded-xl bg-[#f5f5f7] p-3">
          <div className="font-medium">{mail.subject}</div>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-[#1d1d1f]">{mail.body}</p>
        </div>
      </details>
    </Group>
  );
}
