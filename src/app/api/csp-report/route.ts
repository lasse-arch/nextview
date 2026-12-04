import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";

/*
 * Where browsers send Content-Security-Policy reports (lib/csp.ts). Public by
 * necessity - a browser reports without logging in - so it trusts nothing:
 * limited per address, a small body, at most 10 reports a call, only the kind
 * of block is kept (rule, the blocked origin or keyword, the page with ids
 * removed) and counted. No full URLs, no IPs. Never more than MAX kinds.
 */

const MAX_BODY = 32_000;
const MAX = 1000;

type Raw = Record<string, unknown>;

/** Both formats: the old report-uri one ({"csp-report": {...}}) and the Reporting API's ([{type, body}]). */
function reportsOf(data: unknown): Raw[] {
  if (Array.isArray(data)) return data.filter((r): r is { type: string; body: Raw } => r?.type === "csp-violation" && typeof r.body === "object" && r.body).map((r) => r.body);
  const one = (data as Raw | null)?.["csp-report"];
  return one && typeof one === "object" ? [one as Raw] : [];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

function blockedOf(raw: string): string | null {
  if (/^(inline|eval|wasm-eval|trusted-types-\w+|data|blob|self)$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    if (!/^(https?|wss?):$/.test(u.protocol)) return u.protocol.replace(":", "").slice(0, 20) === "data" ? "data" : u.protocol === "blob:" ? "blob" : null;
    return u.origin.slice(0, 100);
  } catch {
    return raw ? null : "inline";
  }
}

function pageOf(raw: string): string | null {
  try {
    const path = new URL(raw).pathname;
    if (!/^\/(arpo|kunde|login)(\/|$)/.test(path)) return null;
    return path
      .split("/")
      .map((s) => (/^\d+$|^[a-z0-9_-]{16,}$/i.test(s) ? ":id" : s))
      .join("/")
      .slice(0, 120);
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (tooManyFrom(request, "csp-report", 30)) return new NextResponse(null, { status: 429 });
  const text = await request.text().catch(() => "");
  if (!text || text.length > MAX_BODY) return new NextResponse(null, { status: 204 });
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  const kinds = new Map<string, { directive: string; blocked: string; page: string }>();
  for (const r of reportsOf(data).slice(0, 10)) {
    const directive = (str(r.effectiveDirective) || str(r["effective-directive"]) || str(r["violated-directive"])).split(" ")[0];
    const source = str(r.sourceFile) || str(r["source-file"]);
    // Browser extensions inject their own scripts - not ours to fix.
    if (/^(chrome|moz|safari(-web)?)-extension:/.test(source) || /-extension:/.test(str(r.blockedURL) || str(r["blocked-uri"]))) continue;
    const blocked = blockedOf(str(r.blockedURL) || str(r["blocked-uri"]));
    const page = pageOf(str(r.documentURL) || str(r["document-uri"]));
    if (!/^[a-z-]{3,30}$/.test(directive) || !blocked || !page) continue;
    kinds.set(`${directive} ${blocked} ${page}`, { directive, blocked, page });
  }
  if (!kinds.size) return new NextResponse(null, { status: 204 });
  const known = await prisma.cspReport.count();
  for (const k of kinds.values()) {
    const where = { directive_blocked_page: k };
    if (known >= MAX) {
      await prisma.cspReport.updateMany({ where: k, data: { count: { increment: 1 }, lastAt: new Date() } });
      continue;
    }
    await prisma.cspReport.upsert({ where, create: k, update: { count: { increment: 1 }, lastAt: new Date() } });
  }
  return new NextResponse(null, { status: 204 });
}
