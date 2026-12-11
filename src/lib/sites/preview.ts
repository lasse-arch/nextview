import "server-only";
import { prisma } from "@/lib/db";
import { fillCustomerBand } from "@/lib/site-customers";
import { createHash } from "node:crypto";
import { privacyFacts, renderer, type CheckResult } from "./renderer";
import { danishIssues } from "./issues";

/*
 * The Website-builder's preview: one page of a site, rendered by the engine
 * exactly as it would be published, with its links, styles, fonts and
 * pictures pointed back into Arpo (/api/sites/...), its forms at a test
 * address that keeps nothing, and closed to Google. Used for saved versions
 * and for the draft the editor saves as you work.
 */

const hashOf = (css: string) => `sha256-${createHash("sha256").update(css).digest("base64")}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A copy without empty text, empty lists, pictures without a file and objects left empty by that. */
function stripEmpty(v: unknown): unknown {
  if (typeof v === "string") return v.trim() === "" ? undefined : v;
  if (Array.isArray(v)) {
    const kept = v.map(stripEmpty).filter((x) => x !== undefined);
    return kept.length ? kept : undefined;
  }
  if (v && typeof v === "object") {
    // A picture without a file (nextviewAI leaves them empty for the customer's own) is left out, not half kept.
    if ("src" in v && typeof (v as { src: unknown }).src === "string" && !(v as { src: string }).src.trim()) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const y = stripEmpty(x);
      if (y !== undefined) out[k] = y;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return v;
}

/**
 * The editor keeps every field a block can have, filled or not - but an empty
 * link or picture fails the contract, and an empty optional text would take
 * the place of the engine's default. So everything empty goes before the
 * check, and only what the contract requires comes back (empty, so it is
 * still flagged as missing in the editor).
 */
export async function checkPruned(raw: unknown): Promise<CheckResult & { content: unknown }> {
  const r = await renderer();
  const content = (stripEmpty(raw) ?? {}) as Record<string, unknown>;
  let res = r.check(content);
  for (let round = 0; round < 40 && !res.ok; round++) {
    let restored = false;
    for (const issue of res.issues) {
      const kind = /expected (string|array|object), received undefined/.exec(issue.message)?.[1];
      if (!kind || !issue.path) continue;
      const keys = issue.path.split(".");
      let at: Record<string, unknown> = content;
      for (const k of keys.slice(0, -1)) {
        if (!at[k] || typeof at[k] !== "object") at[k] = {};
        at = at[k] as Record<string, unknown>;
      }
      at[keys[keys.length - 1]] = kind === "string" ? "" : kind === "array" ? [] : {};
      restored = true;
    }
    if (!restored) break;
    res = r.check(content);
  }
  // Said in Danish, with where it is ("Forsiden, blok 4 (Ydelser), Overskrift: skal udfyldes").
  return res.ok ? { ...res, content } : { ok: false, issues: danishIssues(res.issues, content), content };
}

/**
 * One page of a site as HTML for the preview iframe; `base` is the preview's own address for the site's links.
 * `files` and `media` move the engine's own files and the site's pictures elsewhere (the team's /web/ for site #0).
 */
export async function previewPage(siteId: string, raw: unknown, base: string, path: string[], at: { files?: string; media?: string; endpoint?: string } = {}): Promise<Response> {
  const checked = await checkPruned(raw);
  if (!checked.ok) {
    const list = checked.issues
      .slice(0, 20)
      .map((i) => `<li><b>${esc(i.path)}</b>: ${esc(i.message)}</li>`)
      .join("");
    return new Response(
      `<!doctype html><meta charset="utf-8"><title>Kan ikke vises</title><body style="font:15px/1.5 system-ui,sans-serif;padding:24px;color:#1d1d1f"><h1 style="font-size:18px">Siden kan ikke vises endnu</h1><p>Indholdet passer ikke til motorens regler:</p><ul>${list}</ul></body>`,
      { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } }
    );
  }
  const r = await renderer();
  const page = `/${path.map((p) => encodeURIComponent(p)).join("/")}`;
  const facts = await privacyFacts(siteId);
  // The site's own code folder (site-engine/src/kode-rules.ts) is named by its slug - from the database, never the content.
  const kode = (await prisma.site.findUnique({ where: { id: siteId }, select: { slug: true } }).catch(() => null))?.slug;
  const res = await r.render(page, { site: checked.site, indexable: false, endpoint: at.endpoint ?? `/api/sites/${siteId}/proeve-formular`, facts, kode, // The helper only in the team's own previews (it asks as an admin); review links for customers go without it.
    helper: facts.helper && !at.endpoint ? `/api/sites/${siteId}/hjaelper?proeve=1` : undefined });
  const files = at.files ?? "/api/sites/filer";
  const media = at.media ?? `/api/sites/${siteId}/medier`;
  const type = res.headers.get("content-type") ?? "text/html; charset=utf-8";
  let body = await res.text();
  if (type.startsWith("text/html")) {
    const to = (p: string) =>
      /^\/(_astro|fonts|skins)\//.test(p) ? `${files}${p}` : p.startsWith("/site/") ? `${media}${p.slice(5)}` : `${base}${p === "/" ? "" : p}`;
    // A film's still and its full-quality file (data-hd) point at the site's files too.
    body = body.replace(/(href|src|poster|data-hd)="(\/(?!\/)[^"]*)"/g, (_m, attr: string, p: string) => `${attr}="${to(p)}"`);
    // The design's fonts point here too - and that style's hash in the page's policy follows it, or the browser would (rightly) refuse it.
    const hashes: [string, string][] = [];
    body = body.replace(/<style>([^<]*url\(\/fonts\/[^<]*)<\/style>/g, (_m, css: string) => {
      const moved = css.replace(/url\((\/fonts\/[^)]+)\)/g, (_u, p: string) => `url(${to(p)})`);
      hashes.push([hashOf(css), hashOf(moved)]);
      return `<style>${moved}</style>`;
    });
    for (const [was, now] of hashes) body = body.replace(`'${was}'`, `'${now}'`);
    // nextview360.dk's own front page: the customers who are online now (after the addresses above are moved - the logos are where they are).
    body = await fillCustomerBand(body, undefined, media);
  }
  return new Response(body, {
    status: res.status,
    headers: { "content-type": type, "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" },
  });
}
