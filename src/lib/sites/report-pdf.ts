import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { renderSeoPdf } from "@/lib/seo-audit/pdf";
import { TEXT, type Lang } from "@/app/kunde/text";
import { firstFigure, isLaunch, monthName, REPORT_PARTS, textOf, type LaunchNumbers, type ReportNumbers } from "./report-shared";

/*
 * Månedsrapporten (and the before-and-after report) as an A4 PDF: the same figures and four sections the customer
 * reads in /kunde, with our logo. Our own HTML with every text escaped; JavaScript is off when it is printed
 * (renderSeoPdf). The callers check who may have it.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmt = (n: number, lang: Lang) => n.toLocaleString(lang === "en" ? "en-GB" : "da-DK");

type Tile = { label: string; value: number; note: string; change: number | null };

function tiles(n: ReportNumbers | LaunchNumbers, lang: Lang): Tile[] {
  const t = TEXT[lang].report;
  if (isLaunch(n)) {
    const measured = n.ranks.filter((r) => r.before != null);
    const kept = measured.filter((r) => r.after != null && r.after <= r.before! + 2).length;
    return [
      ...(n.google
        ? [
            { label: t.clicks, value: n.google.clicks, note: t.beforeMove(fmt(n.google.prevClicks, lang)), change: n.google.prevClicks > 0 ? Math.round(((n.google.clicks - n.google.prevClicks) / n.google.prevClicks) * 100) : null },
            { label: t.top10, value: n.google.top10, note: t.beforeMove(fmt(n.google.prevTop10, lang)), change: null },
          ]
        : []),
      ...(measured.length ? [{ label: t.kept, value: kept, note: t.keptOf(measured.length), change: null }] : []),
      { label: t.redirects, value: n.redirects, note: t.redirectsNote, change: null },
      { label: t.leads, value: n.site.leads, note: t.afterMove, change: null },
    ];
  }
  const first = firstFigure(n);
  const row = (label: string, v: number, p: number): Tile => ({ label, value: v, note: t.before(fmt(p, lang)), change: p > 0 ? Math.round(((v - p) / p) * 100) : null });
  return [
    row(first.visits ? t.visits : t.views, first.v, first.prev),
    row(t.actions, n.site.actions, n.site.prevActions),
    row(t.leads, n.site.leads, n.site.prevLeads),
    ...(n.google ? [row(t.clicks, n.google.clicks, n.google.prevClicks)] : []),
  ];
}

let logo: Promise<string> | null = null;
const logoData = () => (logo ??= readFile(path.join(process.cwd(), "public", "logo.png")).then((b) => `data:image/png;base64,${b.toString("base64")}`).catch(() => ""));

export async function reportHtml(r: { month: string; text: unknown; numbers: unknown }, site: { name: string; domain: string }, lang: Lang = "da"): Promise<string> {
  const t = TEXT[lang].report;
  const n = r.numbers as ReportNumbers | LaunchNumbers;
  const text = textOf(r.text);
  const launch = isLaunch(n);
  const title = launch ? t.launchTitle : `${t.title}, ${monthName(r.month)}`;
  const src = await logoData();
  const figs = tiles(n, lang)
    .map((x) => {
      const note = x.change === null ? esc(x.note) : `<span class="${x.change >= 0 ? "up" : "down"}">${x.change >= 0 ? "+" : ""}${x.change}%</span>, ${esc(x.note)}`;
      return `<div class="tile"><div class="l">${esc(x.label)}</div><div class="v">${esc(fmt(x.value, lang))}</div><div class="n">${note}</div></div>`;
    })
    .join("");
  const parts = REPORT_PARTS.filter(([k]) => text[k].trim())
    .map(([k]) => `<section><h2>${esc(k === "next" && launch ? t.nowWe : t.parts[k])}</h2><p>${esc(text[k].trim()).replace(/\n/g, "<br>")}</p></section>`)
    .join("");
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: A4; margin: 18mm 16mm 20mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 11pt/1.55 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #1d1d1f; }
header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e5ea; padding-bottom: 10px; margin-bottom: 18px; }
header img { height: 26px; }
header .who { text-align: right; font-size: 9pt; color: #6e6e73; }
h1 { font-size: 22pt; line-height: 1.15; margin: 0 0 4px; letter-spacing: -0.01em; }
.lead { color: #6e6e73; margin: 0 0 16px; }
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 18px; }
.tile { background: #f5f5f7; border-radius: 10px; padding: 10px 12px; break-inside: avoid; }
.tile .l { font-size: 8.5pt; color: #6e6e73; }
.tile .v { font-size: 18pt; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; }
.tile .n { font-size: 8pt; color: #8e8e93; }
.up { color: #248a3d; } .down { color: #d70015; }
section { margin: 0 0 14px; break-inside: avoid; }
h2 { font-size: 12.5pt; margin: 0 0 3px; }
p { margin: 0; }
</style></head><body>
<header>${src ? `<img src="${src}" alt="Nextview360">` : "<b>Nextview360</b>"}<div class="who">${esc(site.name)}${site.domain ? `<br>${esc(site.domain)}` : ""}</div></header>
<h1>${esc(title)}</h1>
<p class="lead">${esc(launch ? t.launchLead : t.lead)}</p>
<div class="tiles">${figs}</div>
${parts}
</body></html>`;
}

/** An approved report as a PDF with its file name, or null. `siteId` = the site it must belong to. */
export async function siteReportPdf(reportId: string, siteId: string, lang: Lang = "da"): Promise<{ pdf: Buffer; filename: string } | null> {
  const r = await prisma.siteReport.findFirst({ where: { id: reportId, siteId }, select: { month: true, text: true, numbers: true, status: true, site: { select: { name: true, slug: true, liveVersion: true, id: true } } } });
  if (!r) return null;
  const live = r.site.liveVersion != null ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: r.site.liveVersion } }, select: { content: true } }) : null;
  const domain = String((live?.content as { domain?: unknown } | null)?.domain ?? "");
  const html = await reportHtml(r, { name: r.site.name, domain }, lang);
  const name = isLaunch(r.numbers) ? "Foer-og-efter" : `Maanedsrapport-${r.month}`;
  return { pdf: await renderSeoPdf(html), filename: `${name}-${r.site.slug}.pdf` };
}
