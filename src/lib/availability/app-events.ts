import "server-only";
import { readLimited, safeFetch } from "@/lib/safe-fetch";
import type { ZenbiEvent } from "@/lib/availability/zenbi";

/*
 * Visit days on a page that fetches them in the browser (e.g. Nørbæk Efterskole's "Book et besøg", a TanStack Start
 * app: the HTML says "Vælg en dag", and its script asks the site's own server for the list). We ask the same way the
 * page does for every visitor - and only for that list:
 *   1. the page's own script files (same site only) are read as text;
 *   2. the list is the query whose key says visit/event/besøg/rundvisning, and the server function it calls;
 *   3. that one function is called with no data, exactly as the page calls it on load - nothing else is ever called,
 *      and nothing is sent to the site.
 * The answer (seroval JSON) is read for items with a start time. Anything unexpected = no dates.
 */

const UA = { "User-Agent": "Mozilla/5.0 (compatible; Nextview360-tour)" };
const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const DAYS = ["Søndag", "Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag"];
const LIST_KEY = /visit|event|besoeg|besog|besøg|rundvisning|tour/i;

/** The server function behind the page's list of visit days, from its script: `queryKey:["visit-events"],queryFn:()=>n()`, `n=o(X)`, `X=a({method:"POST"}).handler(D("<id>"))`. */
export function listFunctionId(js: string): string | null {
  const q = new RegExp(String.raw`queryKey:\[[\x60"']([^\x60"']{1,60})[\x60"']\],queryFn:\(\)=>([\w$]+)\(\)`, "g");
  for (const m of js.matchAll(q)) {
    if (!LIST_KEY.test(m[1])) continue;
    // The nearest `n=o(X)` before the query (the same short name is used all over a minified file).
    const before = js.slice(Math.max(0, m.index! - 600), m.index);
    const call = [...before.matchAll(new RegExp(String.raw`[,{;(\s]${m[2].replace(/\$/g, "\\$")}=[\w$]+\(([\w$]+)\)`, "g"))].pop();
    if (!call) continue;
    const def = new RegExp(String.raw`[,;\s]${call[1].replace(/\$/g, "\\$")}=[\w$]+\(\{method:[\x60"']POST[\x60"']\}\)\.handler\([\w$]+\([\x60"']([0-9a-f]{64})[\x60"']\)\)`).exec(js);
    if (def) return def[1];
  }
  return null;
}

type Node = { t?: number; s?: unknown; i?: number; a?: Node[]; p?: { k?: string[]; v?: Node[] } };
/** seroval's JSON as plain values: objects (t 10), arrays (t 9), strings (t 1), numbers (t 0) - the rest as null. */
function plain(n: Node | undefined, depth = 0): unknown {
  if (!n || typeof n !== "object" || depth > 12) return null;
  if (n.t === 1 || n.t === 0) return n.s;
  if (n.t === 9) return (n.a ?? []).slice(0, 500).map((x) => plain(x, depth + 1));
  if (n.t === 10) return Object.fromEntries((n.p?.k ?? []).map((k, i) => [k, plain(n.p?.v?.[i], depth + 1)]));
  return null;
}

const dk = (iso: string) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("da-DK", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${Number(parts.hour)}${parts.minute === "00" ? "" : `.${parts.minute}`}` };
};

/** Items with a start time (startsAt / start / date) as "Torsdag d. 14. januar kl. 15.45-17" - coming ones with room left (spotsLeft 0 = full, left out: "Tilmeld" would lead nowhere), at most 8. */
export function eventsFromAnswer(answer: unknown, now = new Date()): ZenbiEvent[] {
  const found: { start: string; end?: string; full: boolean }[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 8 || found.length > 200 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const o = v as Record<string, unknown>;
    const start = [o.startsAt, o.startAt, o.start, o.date].find((x) => typeof x === "string" && !Number.isNaN(Date.parse(x))) as string | undefined;
    if (start) {
      const end = [o.endsAt, o.endAt, o.end].find((x) => typeof x === "string" && !Number.isNaN(Date.parse(x))) as string | undefined;
      found.push({ start, end, full: o.spotsLeft === 0 });
      return;
    }
    Object.values(o).forEach((x) => walk(x, depth + 1));
  };
  walk(answer, 0);
  const today = now.toISOString().slice(0, 10);
  return found
    .map((e) => {
      const s = dk(e.start);
      const d = new Date(`${s.date}T12:00:00Z`);
      const until = e.end ? `-${dk(e.end).time}` : "";
      return { date: s.date, full: e.full, title: `${DAYS[d.getUTCDay()]} d. ${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]} kl. ${s.time}${until}` };
    })
    .filter((e) => e.date >= today && !e.full)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8)
    .map(({ date, title }) => ({ date, title }));
}

/** The visit days a TanStack Start page loads by itself - [] when the page isn't one, or has no such list. */
export async function appEvents(page: URL, html: string): Promise<ZenbiEvent[]> {
  if (!html.includes("$_TSR") && !html.includes("_serverFn")) return [];
  const scripts = [...new Set([...html.matchAll(/["'](\/assets\/[\w.-]+\.js)["']/g)].map((m) => m[1]))].slice(0, 8);
  let id: string | null = null;
  for (const src of scripts) {
    const res = await safeFetch(new URL(src, page), { headers: UA, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!res?.ok) continue;
    id = listFunctionId((await readLimited(res, 3_000_000)).toString("utf8"));
    if (id) break;
  }
  if (!id) return [];
  const res = await safeFetch(new URL(`/_serverFn/${id}`, page), { method: "POST", headers: { ...UA, Accept: "application/json", "x-tsr-serverFn": "true" }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];
  try {
    return eventsFromAnswer(plain(JSON.parse((await readLimited(res, 1_000_000)).toString("utf8")) as Node));
  } catch {
    return [];
  }
}
