import fs from "node:fs";
import path from "node:path";
import type { Scores, Severity } from "@/lib/seo-audit/checks";
import { AREA_NAMES, PRIORITY_NAMES, REC_AREA_NAMES, SEVERITY_NAMES, scoreTone, wordPlace } from "@/lib/seo-audit/labels";
import type { AuditResult } from "@/lib/seo-audit/run";
import type { PageSpeed } from "@/lib/seo-audit/crawl";
import type { DeepResult } from "@/lib/seo-audit/deep";
import { CONVERSION_POINTS } from "@/lib/seo-audit/ai";
import { aiSearchReport } from "@/lib/seo-audit/ai-search";
import { AI_SEARCH_CSS, aiSearchHtml } from "@/lib/seo-audit/ai-search-html";

/*
 * The analysis as an A4 report - the PDF (pdf.ts) that's downloaded and sent
 * to the customer. Everything from the site or from nextviewAI is escaped.
 * It only ever gets `result` and the extended analysis (`deep`, customer-safe
 * as well) - never the team's question or nextviewAI's internal assessment
 * (SeoAudit.question / .internal).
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

/** "Udvidet": every point in depth, after the report on its own pages. */
/** Google Lighthouse for the report: the four scores on mobile and on a computer, the times, and the biggest fixes. */
function lighthouseHtml(p: PageSpeed): string {
  const cell = (n: number | null | undefined) => (n == null ? "-" : `<span class="badge ${n >= 90 ? "ok-b" : n >= 50 ? "medium" : "high"}">${n}</span>`);
  const rows = (
    [
      ["Hastighed", p.score, p.desktop?.performance],
      ["Tilgængelighed", p.mobile?.accessibility, p.desktop?.accessibility],
      ["God praksis", p.mobile?.bestPractices, p.desktop?.bestPractices],
      ["SEO", p.mobile?.seo, p.desktop?.seo],
    ] as const
  )
    .filter(([, m, d]) => m != null || d != null)
    .map(([name, m, d]) => `<tr><td>${name}</td><td>${cell(m)}</td><td>${cell(d)}</td></tr>`)
    .join("");
  const times = [
    p.lcpMs != null ? `<tr><td>Største element vist (LCP)</td><td colspan="2">${(p.lcpMs / 1000).toFixed(1)} sek. ${p.lcpMs <= 2500 ? `<span class="badge ok-b">Godt</span>` : `<span class="badge medium">Over 2,5 sek.</span>`}</td></tr>` : "",
    p.cls != null ? `<tr><td>Siden hopper (CLS)</td><td colspan="2">${p.cls.toFixed(2)}</td></tr>` : "",
  ].join("");
  const fixes = p.fixes?.length ? `<p style="margin-top:8px"><b>Det, der vil gøre den hurtigere på mobil</b></p><ul>${p.fixes.map((f) => `<li>${esc(f.title)} <span class="muted">(ca. ${(f.savingsMs / 1000).toFixed(1)} sek.)</span></li>`).join("")}</ul>` : "";
  return `<h2>Google Lighthouse</h2><table><thead><tr><th></th><th>Mobil</th><th>Computer</th></tr></thead><tbody>${rows}${times}</tbody></table>${fixes}<p class="muted" style="font-size:9pt;margin-top:6px">Googles egen test af forsiden. ${p.field ? "Tiderne er målt hos rigtige besøgende (Chrome)." : "Tiderne er fra testen."}</p>`;
}

function deepHtml(d: DeepResult): string {
  const lvl = (x: string) => (x === "høj" || x === "lille" ? "ok-b" : x === "stor" ? "high" : "p3");
  return `<div class="deep"><div class="eyebrow">Udvidet analyse</div><h1 style="font-size:20pt">Hvert punkt i dybden</h1><p class="muted">${d.pagesRead} sider læst${d.newSearches.length ? `, ${d.newSearches.length} ekstra søgninger` : ""}${d.competitorFacts.length ? `, ${d.competitorFacts.length} konkurrenter sammenlignet` : ""}.</p>
  ${d.overview ? `<div class="summary"><h3>Overblik</h3><p>${esc(d.overview).replace(/\n+/g, "</p><p>")}</p></div>` : ""}
  ${d.plan.length ? `<h2>Plan</h2><table><tbody>${d.plan.map((ph) => `<tr><td style="width:24%"><b>${esc(ph.phase)}</b></td><td><ul class="ul">${ph.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></td></tr>`).join("")}</tbody></table>` : ""}
  ${d.findings.length ? `<h2>Fund i dybden</h2>${d.findings.map((f, i) => `<div class="card"><div><span class="badge p${f.priority}">${esc(PRIORITY_NAMES[f.priority as 1 | 2 | 3])}</span> <span class="muted" style="font-size:8.5pt">${esc(REC_AREA_NAMES[f.area] ?? "")}</span> <span class="badge ${lvl(f.effort)}">Arbejde: ${esc(f.effort)}</span> <span class="badge ${lvl(f.impact)}">Effekt: ${esc(f.impact)}</span></div><h3 style="margin-top:6px">${i + 1}. ${esc(f.title)}</h3>${f.what ? `<p><b>Det har vi fundet:</b> ${esc(f.what)}</p>` : ""}${f.why ? `<p><b>Derfor betyder det noget:</b> ${esc(f.why)}</p>` : ""}${f.steps.length ? `<p style="margin-bottom:2px"><b>Sådan gør I</b></p><ol class="ul">${f.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}${f.example ? `<p style="margin:6px 0 2px"><b>Eksempel</b></p><pre>${esc(f.example)}</pre>` : ""}${f.pages.length ? `<div class="pages">Sider: ${esc(f.pages.join(", "))}</div>` : ""}</div>`).join("")}` : ""}
  ${d.pages.length ? `<h2>Side for side</h2>${d.pages.map((p) => `<div class="card"><h3>${esc(p.path === "/" ? "Forsiden" : p.path)}</h3>${p.verdict ? `<p class="muted">${esc(p.verdict)}</p>` : ""}<table><tbody>${(
    [["Titel", p.title], ["Beskrivelse", p.description], ["H1", p.h1]] as const
  )
    .filter(([, v]) => v.now || v.proposal)
    .map(([label, v]) => `<tr><td style="width:18%" class="muted">${label}</td><td>${esc(v.now || "(mangler)")}${v.proposal && v.proposal !== v.now ? `<div class="new">${esc(v.proposal)}</div>` : ""}</td></tr>`)
    .join("")}</tbody></table>${p.missing.length ? `<p style="margin:6px 0 2px"><b>Mangler</b></p><ul class="ul">${p.missing.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""}${p.notes ? `<p>${esc(p.notes)}</p>` : ""}</div>`).join("")}` : ""}
  ${d.content.length ? `<h2>Indhold at skrive</h2>${d.content.map((c) => `<div class="card"><h3>${esc(c.topic)} ${c.format ? `<span class="muted" style="font-weight:400;font-size:8.5pt">${esc(c.format)}</span>` : ""}</h3>${c.why ? `<p class="muted">${esc(c.why)}</p>` : ""}${c.outline.length ? `<ol class="ul">${c.outline.map((o) => `<li>${esc(o)}</li>`).join("")}</ol>` : ""}</div>`).join("")}` : ""}
  ${d.searches.length ? `<h2>Søgninger: hvem vinder, og hvordan I kommer med</h2>${d.searches.map((q) => `<div class="issue"><h3>${esc(q.query)}</h3>${q.whoWins ? `<p><b>Vinder:</b> ${esc(q.whoWins)}</p>` : ""}${q.why ? `<p class="muted">${esc(q.why)}</p>` : ""}${q.howToWin ? `<p><b>Sådan kommer I med:</b> ${esc(q.howToWin)}</p>` : ""}</div>`).join("")}` : ""}
  ${d.competitors.length ? `<h2>Konkurrenter</h2>${d.competitors.map((c) => { const f = d.competitorFacts.find((x) => x.host === c.host); return `<div class="card"><h3>${esc(c.host)}</h3>${f ? `<div class="pages">${f.words} ord på forsiden, strukturerede data: ${esc(f.schema.join(", ") || "ingen")}</div>` : ""}${c.strengths.length ? `<p style="margin:6px 0 2px"><b>Gør bedre</b></p><ul class="ul">${c.strengths.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${c.weaknesses.length ? `<p style="margin:6px 0 2px"><b>Gør dårligere</b></p><ul class="ul">${c.weaknesses.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${c.takeaway ? `<p><b>Tag med:</b> ${esc(c.takeaway)}</p>` : ""}</div>`; }).join("")}` : ""}
  ${d.ux.length ? `<h2>Brugeroplevelse</h2>${d.ux.map((x) => `<div class="issue"><div class="pages">${esc([x.where, x.device === "begge" ? "mobil og computer" : x.device].filter(Boolean).join(", "))}</div><h3>${esc(x.problem)}</h3>${x.fix ? `<p><b>Ret det:</b> ${esc(x.fix)}</p>` : ""}</div>`).join("")}` : ""}
  </div>`;
}

export function seoReportHtml(a: { createdAt: Date; scores: Scores; result: AuditResult; summary: string | null; deep?: DeepResult | null }): string {
  const { result: r, scores: s } = a;
  const ai = r.ai;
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
  .deep { break-before: page; }
  .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; break-inside: avoid; }
  .ul { margin: 0 0 6px; padding-left: 18px; }
  .ul li { margin-bottom: 2px; }
  pre { white-space: pre-wrap; word-break: break-word; background: #f1f5f9; border-radius: 8px; padding: 8px 10px; font-size: 8.5pt; margin: 0 0 6px; font-family: ui-monospace, Menlo, Consolas, monospace; }
  .new { background: #e3f5ec; color: #0b4d36; border-radius: 6px; padding: 4px 8px; margin-top: 4px; }
  ${AI_SEARCH_CSS}
  </style></head><body>
  <div class="top"><div><div class="eyebrow">SEO- og AI-analyse</div><h1>${esc(r.name)}</h1><div class="muted">${esc(r.site.host)}, ${esc(fmtDate(a.createdAt))}</div></div>${logo() ? `<img src="${logo()}" alt="Nextview360">` : ""}</div>

  <div class="scores">${ring("Samlet", s.total, true)}${ring("SEO", s.seo)}${ring("AI-synlighed", s.geo)}${ring("Teknik", s.tech)}${ring("Indhold", s.content)}${s.shop != null ? ring("Webshop", s.shop) : ""}</div>
  <p class="muted" style="font-size:9pt">0-100. Over 80 er godt, under 55 koster synlighed.</p>

  ${a.summary ? `<div class="summary"><h3>Kort fortalt</h3><p>${esc(a.summary)}</p></div>` : ""}

  ${ai?.recommendations.length ? `<h2>Det vigtigste at gøre</h2>${ai.recommendations.map((x) => `<div class="rec"><div><span class="badge p${x.priority}">${esc(PRIORITY_NAMES[x.priority])}</span></div><div><h3>${esc(x.title)} <span class="muted" style="font-weight:400;font-size:8.5pt">${esc(REC_AREA_NAMES[x.area] ?? "")}</span></h3>${x.why ? `<p class="muted">${esc(x.why)}</p>` : ""}${x.how ? `<p>${esc(x.how)}</p>` : ""}</div></div>`).join("")}` : ""}

  ${ai?.conversion ? `<h2>Er butikken nem at købe i?</h2><p class="muted">Vurderet på skærmbilleder af butikken på mobil og computer${ai.conversion.score != null ? `: ${ai.conversion.score}/100` : ""}.</p>${ai.conversion.points.filter((x) => x.grade != null).map((x) => `<div class="issue"><h3>${esc(CONVERSION_POINTS.find(([k]) => k === x.key)?.[1] ?? x.key)}: ${x.grade === 2 ? "godt" : x.grade === 1 ? "halvt" : "mangler"}</h3>${x.note ? `<p>${esc(x.note)}</p>` : ""}</div>`).join("")}` : ""}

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

  ${r.market && (r.market.words.length || r.market.rivals.length) ? `<h2>Konkurrenterne på Google</h2>
  <p class="muted">Googles egne resultater i Danmark.${r.market.own ? ` Jeres side får anslået ${r.market.own.etv.toLocaleString("da-DK")} besøg om måneden fra Google og er i top 10 på ${r.market.own.top10} søgeord.` : ""}</p>
  ${r.market.words.length ? `<table><thead><tr><th style="width:34%">Søgeord</th><th style="width:16%">Søgninger/md.</th><th style="width:14%">Jeres side</th><th>Ligger over jer</th></tr></thead><tbody>${r.market.words.map((w) => `<tr><td>${esc(w.keyword)}</td><td>${w.volume != null ? w.volume.toLocaleString("da-DK") : "-"}</td><td>${((pl) => `<span class="badge ${pl.tone === "good" ? "ok-b" : pl.tone === "ok" ? "medium" : pl.tone === "none" ? "low" : "high"}">${esc(pl.text)}</span>`)(wordPlace(w))}</td><td class="muted">${esc(w.above.map((x) => x.domain).join(", "))}</td></tr>`).join("")}</tbody></table>` : ""}
  ${r.market.rivals.length ? `<table style="margin-top:10px"><thead><tr><th>Side på de samme søgninger</th><th style="width:22%">${r.market.sharedEtv ? "Besøg fra de samme søgninger/md." : "Besøg fra Google/md."}</th><th style="width:18%">Fælles søgeord</th></tr></thead><tbody>${r.market.own ? `<tr><td><b>${esc(r.site.host)} (jer${r.market.sharedEtv ? ", alle søgninger" : ""})</b></td><td><b>${r.market.own.etv.toLocaleString("da-DK")}</b></td><td>-</td></tr>` : ""}${r.market.rivals.map((x) => `<tr><td>${esc(x.domain)}${x.portal ? ` <span class="badge low">Portal</span>` : ""}</td><td>${x.etv.toLocaleString("da-DK")}</td><td>${x.shared}</td></tr>`).join("")}</tbody></table><p class="muted">Besøgene er et skøn ud fra Googles data, ikke målte tal.${r.market.sharedEtv ? " For de andre sider tæller kun de søgninger, I deler." : ""}</p>` : ""}` : ""}

  ${ai?.searches.length ? `<h2>Bliver I fundet, når kunder spørger?</h2>
  <p>Vi søgte på ${ai.searches.length} spørgsmål, som jeres kunder kunne stille Google eller en AI-assistent. Jeres side var blandt resultaterne i <b>${found} af ${ai.searches.length}</b>.</p>
  <table><thead><tr><th style="width:42%">Søgning</th><th style="width:16%">Jeres side</th><th>Hvem bliver vist i stedet</th></tr></thead><tbody>
  ${ai.searches.map((x) => `<tr><td>${esc(x.query)}</td><td>${x.position != null ? `<span class="badge ok-b">Nr. ${x.position}</span>` : `<span class="badge high">Ikke fundet</span>`}</td><td class="muted">${esc(x.top.filter((t) => t.host !== r.site.host).slice(0, 3).map((t) => t.host).join(", "))}</td></tr>`).join("")}
  </tbody></table>
  ${ai.competitors.length ? `<p class="muted" style="margin-top:8px">Går igen i resultaterne: ${esc(ai.competitors.slice(0, 6).map((c) => `${c.host} (${c.count})`).join(", "))}</p>` : ""}` : ""}

  ${r.pagespeed ? lighthouseHtml(r.pagespeed) : ""}

  ${aiSearchHtml(aiSearchReport(r), r, fmtDate(a.createdAt))}

  <h2 style="break-before:page;margin-top:0">Alle fund</h2>
  ${issuesBy.length ? issuesBy.map((g) => g.list.map((i) => `<div class="issue"><span class="badge ${g.sev}">${esc(SEVERITY_NAMES[g.sev])}</span> <span class="muted" style="font-size:8.5pt">${esc(AREA_NAMES[i.area])}</span><h3 style="margin-top:4px">${esc(i.title)}</h3><p>${esc(i.detail)}</p>${i.pages.length ? `<div class="pages">${esc(i.pages.slice(0, 8).map(pathOf).join(", "))}${i.pages.length > 8 ? ` og ${i.pages.length - 8} flere` : ""}</div>` : ""}</div>`).join("")).join("") : "<p>Ingen fund. Flot.</p>"}

  <h2>Siderne vi læste</h2>
  <table><thead><tr><th>Side</th><th>Titel</th><th style="text-align:right">Ord</th><th style="text-align:right">Svar</th></tr></thead><tbody>
  ${r.pages.map((p) => `<tr><td>${esc(pathOf(p.url))}</td><td class="muted">${esc(p.title || "(ingen titel)")}</td><td style="text-align:right">${p.words}</td><td style="text-align:right">${p.status === 0 ? "-" : p.status}</td></tr>`).join("")}
  </tbody></table>
  <p class="muted" style="font-size:9pt;margin-top:6px">Sitemap: ${r.site.sitemap.found ? `${r.site.sitemap.urls} adresser` : "ikke fundet"}. https: ${r.site.https ? "ja" : "nej"}.</p>

  ${a.deep ? deepHtml(a.deep) : ""}

  <div class="foot">Lavet af Nextview360 ApS, ${esc(fmtDate(a.createdAt))}. Søgeresultater skifter fra dag til dag og fra person til person, så placeringerne er et øjebliksbillede.</div>
  </body></html>`;
}
