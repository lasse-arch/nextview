import fs from "node:fs";
import path from "node:path";
import type { Scores, Severity } from "@/lib/seo-audit/checks";
import { AREA_NAMES, PRIORITY_NAMES, REC_AREA_NAMES, SEVERITY_NAMES, scoreTone } from "@/lib/seo-audit/labels";
import type { AuditResult } from "@/lib/seo-audit/run";

/*
 * The analysis as an A4 report - the PDF (pdf.ts) that's downloaded and sent
 * to the customer. Everything from the site or from nextviewAI is escaped.
 * It only ever gets `result` - never the team's question or nextviewAI's
 * internal assessment (SeoAudit.question / .internal).
 */

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pathOf = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname === "/" ? "Forsiden" : decodeURIComponent(x.pathname);
  } catch {
    return u;
  }
};
const fmtDate = (d: Date) => d.toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Copenhagen" });

function logo(): string {
  try {
    return `data:image/png;base64,${fs.readFileSync(path.join(process.cwd(), "public", "logo.png")).toString("base64")}`;
  } catch {
    return "";
  }
}

const TONE = { good: "#0f7b55", ok: "#b26b00", bad: "#c0352b" } as const;

function ring(label: string, n: number | null, big = false): string {
  if (n == null) return "";
  const size = big ? 116 : 84;
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  const color = TONE[scoreTone(n)];
  return `<div class="ring${big ? " big" : ""}"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#e8ebf0" stroke-width="${big ? 10 : 8}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${big ? 10 : 8}" stroke-linecap="round" stroke-dasharray="${((n / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="53%" text-anchor="middle" dominant-baseline="middle" font-size="${big ? 34 : 24}" font-weight="700" fill="#0f172a">${n}</text></svg><div class="ring-label">${esc(label)}</div></div>`;
}

export function seoReportHtml(a: { createdAt: Date; scores: Scores; result: AuditResult; summary: string | null }): string {
  const { result: r, scores: s } = a;
  const ai = r.ai;
  const blocked = r.site.aiBots.filter((b) => !b.allowed);
  const found = ai?.searches.filter((x) => x.position != null).length ?? 0;
  const issuesBy = (["high", "medium", "low"] as Severity[]).map((sev) => ({ sev, list: r.issues.filter((i) => i.severity === sev) })).filter((g) => g.list.length);

  return `<!doctype html><html lang="da"><head><meta charset="utf-8"><title>SEO- og AI-analyse ${esc(r.site.host)}</title><style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.5; margin: 0; }
  h1 { font-size: 24pt; line-height: 1.15; margin: 0 0 4px; letter-spacing: -0.01em; }
  h2 { font-size: 14pt; margin: 26px 0 10px; break-after: avoid; }
  h3 { font-size: 11pt; margin: 0 0 2px; }
  p { margin: 0 0 8px; }
  .muted { color: #64748b; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px; }
  .top img { height: 30px; }
  .eyebrow { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 600; }
  .scores { display: flex; align-items: center; gap: 18px; margin: 8px 0 6px; }
  .ring { text-align: center; }
  .ring-label { font-size: 9pt; color: #475569; margin-top: 2px; font-weight: 600; }
  .summary { background: #f6f8fb; border-radius: 10px; padding: 14px 16px; margin-top: 14px; }
  .rec { display: flex; gap: 12px; padding: 10px 0; border-bottom: 1px solid #eef1f5; break-inside: avoid; }
  .badge { display: inline-block; font-size: 8pt; font-weight: 700; padding: 2px 8px; border-radius: 99px; white-space: nowrap; }
  .p1, .high { background: #fde8e6; color: #a1281f; }
  .p2, .medium { background: #fff3db; color: #8a5300; }
  .p3, .low { background: #eef2f7; color: #475569; }
  .ok-b { background: #e3f5ec; color: #0b6446; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: left; font-size: 8.5pt; color: #64748b; font-weight: 600; border-bottom: 1px solid #e2e8f0; padding: 6px 6px 6px 0; }
  td { border-bottom: 1px solid #eef1f5; padding: 6px 6px 6px 0; vertical-align: top; }
  tr { break-inside: avoid; }
  .issue { padding: 8px 0; border-bottom: 1px solid #eef1f5; break-inside: avoid; }
  .pages { font-size: 8.5pt; color: #64748b; margin-top: 2px; }
  .foot { margin-top: 28px; font-size: 8.5pt; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 8px; }
  .kpi { font-size: 22pt; font-weight: 700; }
  </style></head><body>
  <div class="top"><div><div class="eyebrow">SEO- og AI-analyse</div><h1>${esc(r.name)}</h1><div class="muted">${esc(r.site.host)}, ${esc(fmtDate(a.createdAt))}</div></div>${logo() ? `<img src="${logo()}" alt="Nextview360">` : ""}</div>

  <div class="scores">${ring("Samlet", s.total, true)}${ring("SEO", s.seo)}${ring("AI-synlighed", s.geo)}${ring("Teknik", s.tech)}${ring("Indhold", s.content)}${s.shop != null ? ring("Webshop", s.shop) : ""}</div>
  <p class="muted" style="font-size:9pt">0-100. Over 80 er godt, under 55 koster synlighed.</p>

  ${a.summary ? `<div class="summary"><h3>Kort fortalt</h3><p>${esc(a.summary)}</p></div>` : ""}

  ${ai?.recommendations.length ? `<h2>Det vigtigste at gøre</h2>${ai.recommendations.map((x) => `<div class="rec"><div><span class="badge p${x.priority}">${esc(PRIORITY_NAMES[x.priority])}</span></div><div><h3>${esc(x.title)} <span class="muted" style="font-weight:400;font-size:8.5pt">${esc(REC_AREA_NAMES[x.area] ?? "")}</span></h3>${x.why ? `<p class="muted">${esc(x.why)}</p>` : ""}${x.how ? `<p>${esc(x.how)}</p>` : ""}</div></div>`).join("")}` : ""}

  ${ai?.ux?.length ? `<h2>Sådan er siden at bruge</h2><p class="muted">Set på skærmbilleder af siden på mobil og computer.</p>${ai.ux.map((x) => `<div class="issue"><h3>${esc(x.title)}</h3>${x.detail ? `<p>${esc(x.detail)}</p>` : ""}<div class="pages">${esc([x.where, x.device === "begge" ? "mobil og computer" : x.device].filter(Boolean).join(", "))}</div></div>`).join("")}` : ""}

  ${r.shop?.isShop ? `<h2>Webshop</h2><p>${esc(r.shop.platform ?? "Ukendt system")}.</p><table><tbody>${(
    [
      ["Søgefelt på forsiden", r.pages[0]?.signals?.search],
      ["Produkterne beskrevet som data med pris", r.pages.some((p) => p.kind === "product" && p.products?.price)],
      ["Lagerstatus i produktdata", r.pages.some((p) => p.kind === "product" && p.products?.availability)],
      ["Brødkrummer", r.pages.some((p) => (p.kind === "product" || p.kind === "category") && p.signals?.breadcrumbs)],
      ["Anmeldelser", r.pages.some((p) => p.signals?.reviews)],
      ["Fragt og retur nævnt", r.pages.some((p) => p.signals?.shipping && p.signals?.returns)],
      ["Betalingsmåder vist", r.pages.some((p) => p.signals?.payment)],
    ] as const
  )
    .map(([label, ok]) => `<tr><td>${esc(label)}</td><td>${ok ? `<span class="badge ok-b">Ja</span>` : `<span class="badge high">Nej</span>`}</td></tr>`)
    .join("")}</tbody></table>` : ""}

  ${ai?.searches.length ? `<h2>Bliver I fundet, når kunder spørger?</h2>
  <p>Vi søgte på ${ai.searches.length} spørgsmål, som jeres kunder kunne stille Google eller en AI-assistent. Jeres side var blandt resultaterne i <b>${found} af ${ai.searches.length}</b>.</p>
  <table><thead><tr><th style="width:42%">Søgning</th><th style="width:16%">Jeres side</th><th>Hvem bliver vist i stedet</th></tr></thead><tbody>
  ${ai.searches.map((x) => `<tr><td>${esc(x.query)}</td><td>${x.position != null ? `<span class="badge ok-b">Nr. ${x.position}</span>` : `<span class="badge high">Ikke fundet</span>`}</td><td class="muted">${esc(x.top.filter((t) => t.host !== r.site.host).slice(0, 3).map((t) => t.host).join(", "))}</td></tr>`).join("")}
  </tbody></table>
  ${ai.competitors.length ? `<p class="muted" style="margin-top:8px">Går igen i resultaterne: ${esc(ai.competitors.slice(0, 6).map((c) => `${c.host} (${c.count})`).join(", "))}</p>` : ""}` : ""}

  <h2>AI-tjenesternes adgang</h2>
  <p>${blocked.length ? `robots.txt lukker <b>${blocked.length}</b> AI-tjeneste${blocked.length === 1 ? "" : "r"} ude. De kan ikke læse siden og nævner den derfor ikke i deres svar.` : "Alle de store AI-tjenester må læse siden."} ${r.site.llms.found ? "Siden har en llms.txt." : "Siden har ingen llms.txt."}</p>
  <table><thead><tr><th>Tjeneste</th><th>Bruges af</th><th>Adgang</th></tr></thead><tbody>
  ${r.site.aiBots.map((b) => `<tr><td>${esc(b.bot)}</td><td class="muted">${esc(b.who)}</td><td>${b.allowed ? `<span class="badge ok-b">Må læse</span>` : `<span class="badge high">Lukket ude</span>`}</td></tr>`).join("")}
  </tbody></table>

  ${r.pagespeed ? `<h2>Hastighed på mobil</h2><table><tbody><tr><td>Googles hastighedsscore</td><td><b>${r.pagespeed.score}/100</b></td></tr>${r.pagespeed.lcpMs != null ? `<tr><td>Største element vist (LCP)</td><td>${(r.pagespeed.lcpMs / 1000).toFixed(1)} sek. ${r.pagespeed.lcpMs <= 2500 ? `<span class="badge ok-b">Godt</span>` : `<span class="badge medium">Over 2,5 sek.</span>`}</td></tr>` : ""}${r.pagespeed.cls != null ? `<tr><td>Siden hopper (CLS)</td><td>${r.pagespeed.cls.toFixed(2)}</td></tr>` : ""}</tbody></table><p class="muted" style="font-size:9pt;margin-top:6px">${r.pagespeed.field ? "Målt hos rigtige besøgende (Chrome)." : "Målt i en test af forsiden."}</p>` : ""}

  <h2>Alle fund</h2>
  ${issuesBy.length ? issuesBy.map((g) => g.list.map((i) => `<div class="issue"><span class="badge ${g.sev}">${esc(SEVERITY_NAMES[g.sev])}</span> <span class="muted" style="font-size:8.5pt">${esc(AREA_NAMES[i.area])}</span><h3 style="margin-top:4px">${esc(i.title)}</h3><p>${esc(i.detail)}</p>${i.pages.length ? `<div class="pages">${esc(i.pages.slice(0, 8).map(pathOf).join(", "))}${i.pages.length > 8 ? ` og ${i.pages.length - 8} flere` : ""}</div>` : ""}</div>`).join("")).join("") : "<p>Ingen fund. Flot.</p>"}

  <h2>Siderne vi læste</h2>
  <table><thead><tr><th>Side</th><th>Titel</th><th style="text-align:right">Ord</th><th style="text-align:right">Svar</th></tr></thead><tbody>
  ${r.pages.map((p) => `<tr><td>${esc(pathOf(p.url))}</td><td class="muted">${esc(p.title || "(ingen titel)")}</td><td style="text-align:right">${p.words}</td><td style="text-align:right">${p.status === 0 ? "-" : p.status}</td></tr>`).join("")}
  </tbody></table>
  <p class="muted" style="font-size:9pt;margin-top:6px">Sitemap: ${r.site.sitemap.found ? `${r.site.sitemap.urls} adresser` : "ikke fundet"}. https: ${r.site.https ? "ja" : "nej"}.</p>

  <div class="foot">Lavet af Nextview360 ApS, ${esc(fmtDate(a.createdAt))}. Søgeresultater skifter fra dag til dag og fra person til person, så placeringerne er et øjebliksbillede.</div>
  </body></html>`;
}
