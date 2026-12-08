import type { AiSearchReport, Card, Tone } from "@/lib/seo-audit/ai-search";
import type { AuditResult } from "@/lib/seo-audit/run";

/*
 * The AI Search part of the analysis PDF (report-html.ts): the score per area,
 * the counts, the three most important things, one card per check, the link
 * map, how often the site came up in AI searches and the customers' questions.
 * Its own pages, its own class names (as-*). Everything from the site or
 * nextviewAI is escaped; JavaScript is off when the PDF is made.
 */

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const COLOR: Record<Tone, { fg: string; bg: string }> = {
  good: { fg: "#0b6446", bg: "#e3f5ec" },
  warn: { fg: "#8a5300", bg: "#fff3db" },
  bad: { fg: "#a1281f", bg: "#fde8e6" },
  info: { fg: "#475569", bg: "#eef2f7" },
};
const MARK: Record<Tone, string> = { good: "✓", warn: "!", bad: "×", info: "–" };
const badge = (text: string, tone: Tone) => `<span class="as-badge" style="color:${COLOR[tone].fg};background:${COLOR[tone].bg}">${MARK[tone]} ${esc(text)}</span>`;

export const AI_SEARCH_CSS = `
  .as { break-before: page; }
  .as-hero { background: #1b222b; color: #fff; border-radius: 14px; padding: 18px 20px; display: grid; grid-template-columns: 130px 1fr; gap: 18px; align-items: center; break-inside: avoid; }
  .as-hero .eyebrow { color: #9aa7b6; }
  .as-hero h1 { color: #fff; font-size: 18pt; margin: 2px 0 2px; }
  .as-area { display: grid; grid-template-columns: 1fr 34px; gap: 2px 8px; align-items: center; font-size: 8.5pt; color: #c7d0db; margin-bottom: 4px; }
  .as-area b { color: #fff; text-align: right; }
  .as-track { grid-column: 1 / -1; height: 5px; border-radius: 3px; background: #333d49; overflow: hidden; }
  .as-track i { display: block; height: 100%; background: #fff; border-radius: 3px; }
  .as-counts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
  .as-count { background: #f6f8fb; border-radius: 10px; padding: 10px 12px; }
  .as-count b { font-size: 18pt; display: block; line-height: 1.1; }
  .as-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; break-inside: avoid; }
  .as-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
  .as-head h3 { font-size: 11.5pt; margin: 0; display: flex; align-items: center; gap: 8px; }
  .as-no { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; border: 1px solid #e2e8f0; font-size: 7.5pt; color: #64748b; font-weight: 600; }
  .as-badge { font-size: 8pt; font-weight: 700; padding: 2px 8px; border-radius: 99px; white-space: nowrap; }
  .as-rows { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  .as-rows td { padding: 5px 0; border-bottom: 1px solid #eef1f5; }
  .as-rows td:last-child { text-align: right; white-space: nowrap; }
  .as-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; margin: 8px 0; }
  .as-stat { background: #f6f8fb; border-radius: 10px; padding: 8px 10px; }
  .as-stat b { font-size: 14pt; display: block; }
  .as-stat span { font-size: 8pt; color: #64748b; }
  .as-note { background: #f6f8fb; border-radius: 8px; padding: 7px 10px; font-size: 8.5pt; color: #475569; margin-top: 8px; }
  .as-chips span { display: inline-block; border: 1px solid #e2e8f0; border-radius: 99px; padding: 2px 9px; font-size: 8.5pt; margin: 0 4px 4px 0; }
  .as-lines { columns: 2; font-size: 9.5pt; margin: 6px 0 0; padding: 0; list-style: none; }
  .as-lines li { margin-bottom: 3px; }
  .as-vbars { display: flex; align-items: flex-end; gap: 3px; height: 70px; margin-top: 4px; }
  .as-vbars i { flex: 1; background: #334155; border-radius: 2px 2px 0 0; min-height: 2px; }
  .as-hbar { display: grid; grid-template-columns: 110px 1fr 30px; gap: 8px; align-items: center; font-size: 9pt; margin-bottom: 5px; }
  .as-hbar div { height: 6px; background: #eef1f5; border-radius: 3px; overflow: hidden; }
  .as-hbar i { display: block; height: 100%; border-radius: 3px; }
  .as-hbar b { text-align: right; }
  .as-sub { font-size: 8.5pt; color: #64748b; margin: 8px 0 2px; }
`;

function ring(n: number): string {
  const r = 52;
  const c = 2 * Math.PI * r;
  return `<svg width="124" height="124" viewBox="0 0 124 124"><circle cx="62" cy="62" r="${r}" fill="none" stroke="#333d49" stroke-width="10"/><circle cx="62" cy="62" r="${r}" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-dasharray="${((n / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 62 62)"/><text x="62" y="60" text-anchor="middle" font-size="30" font-weight="700" fill="#fff">${n}</text><text x="62" y="82" text-anchor="middle" font-size="9" fill="#9aa7b6" letter-spacing="1">AF 100</text></svg>`;
}

function cardHtml(c: Card, i: number): string {
  const max = Math.max(1, ...(c.bars ?? []).map((b) => b.value));
  const bars = c.bars?.length
    ? c.bars.length > 6
      ? `${c.barsTitle ? `<div class="as-sub">${esc(c.barsTitle)}</div>` : ""}<div class="as-vbars">${c.bars.map((b) => `<i title="${esc(b.label)}" style="height:${Math.max(3, (b.value / max) * 100).toFixed(0)}%;${b.tone ? `background:${COLOR[b.tone].fg}` : ""}"></i>`).join("")}</div>`
      : c.bars.map((b) => `<div class="as-hbar"><span>${esc(b.label)}</span><div><i style="width:${((b.value / max) * 100).toFixed(0)}%;background:${COLOR[b.tone ?? "info"].fg}"></i></div><b>${b.value}</b></div>`).join("")
    : "";
  return `<div class="as-card"><div class="as-head"><h3><span class="as-no">${String(i + 1).padStart(2, "0")}</span>${esc(c.title)}</h3>${badge(c.badge.text, c.badge.tone)}</div>
  ${c.stats?.length ? `<div class="as-stats">${c.stats.map((s) => `<div class="as-stat"><b${s.tone ? ` style="color:${COLOR[s.tone].fg}"` : ""}>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join("")}</div>` : ""}
  ${c.key === "status" ? bars : ""}
  ${c.rows?.length ? `<table class="as-rows"><tbody>${c.rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${r.tone && r.tone !== "info" ? badge(r.value, r.tone) : esc(r.value)}</td></tr>`).join("")}</tbody></table>` : ""}
  ${c.chips?.length ? `<div class="as-chips" style="margin-top:8px">${c.chips.map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : ""}
  ${c.lines?.length ? `<ul class="as-lines">${c.lines.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  ${c.key !== "status" ? bars : ""}
  ${c.key === "sender" ? "%LINKMAP%" : ""}
  ${c.note ? `<div class="as-note">${esc(c.note)}</div>` : ""}</div>`;
}

/** The pages as dots in a circle round the front page, lines where one links to another; few links in = orange. */
function linkMap(result: AuditResult): string {
  const links = result.site.links;
  const pages = result.pages;
  if (!links?.length || pages.length < 3) return "";
  const W = 480;
  const H = 230;
  const pos = pages.map((_, i) => (i === 0 ? { x: W / 2, y: H / 2 } : { x: W / 2 + Math.cos(((i - 1) / (pages.length - 1)) * 2 * Math.PI) * 200, y: H / 2 + Math.sin(((i - 1) / (pages.length - 1)) * 2 * Math.PI) * 95 }));
  const lines = links
    .filter(([a, b]) => pos[a] && pos[b])
    .map(([a, b]) => `<line x1="${pos[a].x.toFixed(0)}" y1="${pos[a].y.toFixed(0)}" x2="${pos[b].x.toFixed(0)}" y2="${pos[b].y.toFixed(0)}" stroke="#cbd5e1" stroke-width="0.7"/>`)
    .join("");
  const dots = pos
    .map((p, i) => {
      const weak = i > 0 && (pages[i].inlinks ?? 0) < 3;
      return `<circle cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" r="${i === 0 ? 14 : 6}" fill="${i === 0 ? "#0f172a" : weak ? "#d9952f" : "#64748b"}"/>`;
    })
    .join("");
  return `<div class="as-sub">Links mellem de læste sider. Forsiden i midten, orange = under 3 links fra de andre sider.</div><svg width="100%" viewBox="0 0 ${W} ${H}">${lines}${dots}</svg>`;
}

export function aiSearchHtml(rep: AiSearchReport, result: AuditResult, date: string): string {
  const v = rep.voice;
  const q = rep.prompts;
  return `<div class="as">
  <div class="as-hero"><div>${ring(rep.total)}</div><div>
    <div class="eyebrow">AI Search-rapport</div><h1>${esc(rep.host)}</h1>
    <div style="font-size:8.5pt;color:#9aa7b6;margin-bottom:10px">${esc(date)}, ${rep.pagesRead} sider undersøgt som rå HTML uden JavaScript</div>
    ${rep.areas.map((a) => (a.score == null ? `<div class="as-area"><span>${esc(a.name)}</span><b>?</b><div class="as-track"></div></div>` : `<div class="as-area"><span>${esc(a.name)}</span><b>${a.score}</b><div class="as-track"><i style="width:${a.score}%"></i></div></div>`)).join("")}
  </div></div>
  <p class="muted" style="font-size:8.5pt;margin-top:6px">Scoren samler det, vi kan måle på siden selv, og hvor ofte den kom frem, da nextviewAI søgte som en kunde. Et område med ? er ikke målt i denne analyse og tæller ikke med.</p>
  <div class="as-counts">
    <div class="as-count"><b style="color:#0b6446">${rep.counts.good}</b>Bestået</div>
    <div class="as-count"><b style="color:#b26b00">${rep.counts.warn}</b>Bør forbedres</div>
    <div class="as-count"><b style="color:#c0352b">${rep.counts.bad}</b>Kritiske</div>
  </div>
  ${rep.priorities.length ? `<div class="as-card"><div class="eyebrow" style="margin-bottom:6px">Vigtigste prioriteter</div><table class="as-rows"><tbody>${rep.priorities.map((p, i) => `<tr><td><span class="muted" style="font-size:8pt;margin-right:6px">${String(i + 1).padStart(2, "0")}</span>${esc(p.text)}</td><td>${badge(p.tone === "bad" ? "Kritisk" : "Forbedr", p.tone)}</td></tr>`).join("")}</tbody></table></div>` : ""}
  ${rep.cards.map((c, i) => cardHtml(c, i).replace("%LINKMAP%", linkMap(result))).join("")}
  ${
    v
      ? `<div class="as-card"><div class="as-head"><h3><span class="as-no">${rep.cards.length + 1}</span>Nævnt i AI-søgninger</h3>${badge(`${v.own} af ${v.searches}`, v.own === 0 ? "bad" : v.own < v.searches / 2 ? "warn" : "good")}</div>
    <p>nextviewAI søgte som en kunde ${v.searches} gange. Jeres side kom frem i <b>${v.own}</b> af dem.</p>
    ${v.rivals.length ? `<div class="as-sub">Kom oftest frem i stedet</div>${[{ host: `${rep.host} (jer)`, count: v.own }, ...v.rivals].map((r, i) => `<div class="as-hbar"><span>${esc(r.host)}</span><div><i style="width:${((r.count / v.searches) * 100).toFixed(0)}%;background:${i === 0 ? "#0f172a" : "#94a3b8"}"></i></div><b>${r.count}</b></div>`).join("")}` : ""}
    <div class="as-note">Søgeresultater skifter fra dag til dag og fra person til person. Tallet er et øjebliksbillede.</div></div>`
      : ""
  }
  ${
    q
      ? `<div class="as-card"><div class="as-head"><h3><span class="as-no">${rep.cards.length + (v ? 2 : 1)}</span>Svarer siden på det, kunderne spørger AI om?</h3>${badge(`${q.filter((x) => x.covered === "ja").length} af ${q.length} besvaret`, q.filter((x) => x.covered === "ja").length >= q.length / 2 ? "good" : "warn")}</div>
    <table class="as-rows"><tbody>${q.map((x) => `<tr><td><b style="font-weight:600">${esc(x.prompt)}</b>${x.note ? `<div class="muted" style="font-size:8.5pt">${esc(x.note)}${x.page ? ` (${esc(x.page)})` : ""}</div>` : ""}</td><td>${badge(x.covered === "ja" ? "Besvaret" : x.covered === "delvist" ? "Delvist" : "Mangler", x.covered === "ja" ? "good" : x.covered === "delvist" ? "warn" : "bad")}</td></tr>`).join("")}</tbody></table>
    <div class="as-note">Spørgsmålene er nextviewAI's bud på, hvad jeres kunder spørger om. Vurderet ud fra de læste siders titler, overskrifter og forsidens tekst.</div></div>`
      : ""
  }
  <div class="as-card"><div class="eyebrow" style="margin-bottom:4px">Sådan er AI Search-delen lavet</div><ul class="as-lines" style="columns:1;color:#475569">
    <li>✓ robots.txt, sitemap og llms.txt hentes direkte fra domænet.</li>
    <li>✓ Op til 20 sider undersøges som rå HTML uden JavaScript, ligesom de fleste AI-bots læser dem.</li>
    <li>✓ Tallene er tekniske signaler, ikke placeringer. Backlinks er ikke målt.</li>
  </ul></div>
  </div>`;
}
