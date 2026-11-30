/*
 * "Skriv det" on Min tilgængelighed: a line in plain Danish turned into days and hours - worked out here, by rules,
 * never sent anywhere. E.g. "uge 44, kun fra 11-20 hver dag, dog ikke lørdag og søndag", "hverdage i december 8-16",
 * "1.-15. dec formiddag", "næste uge ikke ledig". Only days inside the calendar's window count.
 */

export type ParsedAvailability = { dates: string[]; span: { fromMin: number; toMin: number } | null; summary: string };

const MONTHS: [RegExp, number][] = [
  [/^jan(uar)?$/, 1], [/^feb(ruar)?$/, 2], [/^mar(ts)?$/, 3], [/^apr(il)?$/, 4], [/^maj$/, 5], [/^jun(i)?$/, 6],
  [/^jul(i)?$/, 7], [/^aug(ust)?$/, 8], [/^sep(t(ember)?)?$/, 9], [/^okt(ober)?$/, 10], [/^nov(ember)?$/, 11], [/^dec(ember)?$/, 12],
];
const MONTH_WORD = "jan(?:uar)?|feb(?:ruar)?|mar(?:ts)?|apr(?:il)?|maj|jun(?:i)?|jul(?:i)?|aug(?:ust)?|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const monthOf = (w: string) => MONTHS.find(([r]) => r.test(w))?.[1] ?? 0;

const WEEKDAYS: [RegExp, number[]][] = [
  [/^hverdag(e|ene)?$/, [0, 1, 2, 3, 4]],
  [/^weekend(en|er|erne)?$/, [5, 6]],
  [/^man(dag(e|en)?)?$/, [0]], [/^tir(s(dag(e|en)?)?)?$/, [1]], [/^ons(dag(e|en)?)?$/, [2]], [/^tor(s(dag(e|en)?)?)?$/, [3]],
  [/^fre(dag(e|en)?)?$/, [4]], [/^l[øo]r(dag(e|en)?)?$/, [5]], [/^s[øo]n(dag(e|en)?)?$/, [6]],
];
const DAY_WORD = "hverdag(?:e|ene)?|weekend(?:en|er|erne)?|man(?:dag(?:e|en)?)?|tir(?:s(?:dag(?:e|en)?)?)?|ons(?:dag(?:e|en)?)?|tor(?:s(?:dag(?:e|en)?)?)?|fre(?:dag(?:e|en)?)?|l[øo]r(?:dag(?:e|en)?)?|s[øo]n(?:dag(?:e|en)?)?";
const weekdaysOf = (w: string) => WEEKDAYS.find(([r]) => r.test(w))?.[1] ?? [];

const DAY_MS = 86_400_000;
const add = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const dow = (s: string) => (new Date(`${s}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
const ymd = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : null;
};
/** ISO week number. */
export function isoWeek(s: string): number {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - dow(s));
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - first.getTime()) / DAY_MS - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
}
const clock = (m: number) => `${Math.floor(m / 60)}${m % 60 ? `.${String(m % 60).padStart(2, "0")}` : ""}`;
const MONTH_SHORT = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];
const DAY_SHORT = ["man", "tir", "ons", "tor", "fre", "lør", "søn"];
const nice = (s: string) => `${DAY_SHORT[dow(s)]} ${Number(s.slice(8))}. ${MONTH_SHORT[Number(s.slice(5, 7)) - 1]}`;

export function parseAvailability(input: string, window: { today: string; last: string }): ParsedAvailability | { error: string } {
  let t = ` ${input.toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ")} `;
  const all: string[] = [];
  for (let d = window.today; d <= window.last; d = add(d, 1)) all.push(d);
  // The year for a day and month: the one that falls in the window (it can span new year).
  const inWindow = (m: number, day: number) => {
    const y = Number(window.today.slice(0, 4));
    for (const yy of [y, y + 1]) {
      const s = ymd(yy, m, day);
      if (s && s >= window.today && s <= window.last) return s;
    }
    return ymd(y, m, day) && ymd(y, m, day)! >= window.today ? ymd(y, m, day) : ymd(y + 1, m, day);
  };
  const range = (a: string, b: string) => all.filter((d) => d >= a && d <= b);

  // Not available at all ("ikke ledig", "optaget", "fri").
  let unavailable = false;
  t = t.replace(/\b(ikke (?:ledig|tilg[æa]ngelig)|optaget|kan ikke)\b/g, () => ((unavailable = true), " "));

  // What comes after "ikke / undtagen / uden / men ikke / dog ikke" (up to the next comma or "kun") is left out.
  let excludeText = "";
  t = t.replace(/\b(?:dog ikke|men ikke|undtagen|ikke|uden)\b([^,.;]*?)(?=,|;|\bkun\b|$)/g, (_, rest: string) => ((excludeText += ` ${rest} `), " "));

  // Hours: "11-20", "fra 11 til 20", "kl. 8.30-16", or a word.
  let span: { fromMin: number; toMin: number } | null = null;
  const takeDates = (text: string) => {
    const dates = new Set<string>();
    let any = false;
    let rest = ` ${text} `;
    // Weeks: "uge 44", "uge 44-46", "uge 44 og 45", "uge 44, 45".
    rest = rest.replace(/\buger? (\d{1,2})((?:\s*(?:-|til|og|,)\s*\d{1,2})*)/g, (_, first: string, more: string) => {
      any = true;
      const nums = [Number(first)];
      const parts = more.match(/(-|til|og|,)\s*(\d{1,2})/g) ?? [];
      for (const p of parts) {
        const n = Number(p.match(/\d+/)![0]);
        if (/^(-|til)/.test(p)) for (let k = nums[nums.length - 1] + 1; k <= n; k++) nums.push(k);
        else nums.push(n);
      }
      for (const d of all) if (nums.includes(isoWeek(d))) dates.add(d);
      return " ";
    });
    // A range of days: "1.-15. dec", "1-15 december", "fra 1. dec til 15. jan", "1/12-15/12".
    rest = rest.replace(new RegExp(`\\b(?:fra )?(\\d{1,2})\\.?\\s*(${MONTH_WORD})?\\.?\\s*(?:-|til)\\s*(\\d{1,2})\\.?\\s*(${MONTH_WORD})\\b\\.?`, "g"), (_, a: string, ma: string | undefined, b: string, mb: string) => {
      const from = inWindow(monthOf(ma ?? mb), Number(a));
      const to = inWindow(monthOf(mb), Number(b));
      if (from && to) {
        any = true;
        for (const d of range(from, to)) dates.add(d);
      }
      return " ";
    });
    rest = rest.replace(/\b(\d{1,2})\/(\d{1,2})\s*(?:-|til)\s*(\d{1,2})\/(\d{1,2})\b/g, (_, a, ma, b, mb) => {
      const from = inWindow(Number(ma), Number(a));
      const to = inWindow(Number(mb), Number(b));
      if (from && to) {
        any = true;
        for (const d of range(from, to)) dates.add(d);
      }
      return " ";
    });
    // One day: "24. dec", "24 december", "24/12".
    rest = rest.replace(new RegExp(`\\b(\\d{1,2})\\.?\\s*(${MONTH_WORD})\\b\\.?`, "g"), (_, a: string, m: string) => {
      const d = inWindow(monthOf(m), Number(a));
      if (d) {
        any = true;
        if (d >= window.today && d <= window.last) dates.add(d);
      }
      return " ";
    });
    rest = rest.replace(/\b(\d{1,2})\/(\d{1,2})\b/g, (_, a, m) => {
      const d = inWindow(Number(m), Number(a));
      if (d) {
        any = true;
        if (d >= window.today && d <= window.last) dates.add(d);
      }
      return " ";
    });
    // A whole month: "december", "i jan".
    rest = rest.replace(new RegExp(`\\b(${MONTH_WORD})\\b\\.?`, "g"), (_, m: string) => {
      any = true;
      const n = monthOf(m);
      for (const d of all) if (Number(d.slice(5, 7)) === n) dates.add(d);
      return " ";
    });
    // Relative: "i dag", "i morgen", "denne uge", "næste uge".
    rest = rest.replace(/\b(i dag|i morgen|denne uge|n[æa]ste uge)\b/g, (w: string) => {
      any = true;
      if (w === "i dag") dates.add(window.today);
      else if (w === "i morgen") dates.add(add(window.today, 1));
      else {
        const monday = add(window.today, -dow(window.today) + (w === "denne uge" ? 0 : 7));
        for (const d of range(monday, add(monday, 6))) dates.add(d);
      }
      return " ";
    });
    // Weekdays: "hverdage", "weekend", "man-fre", "mandag til fredag", "tirsdag og torsdag".
    const days = new Set<number>();
    rest = rest.replace(new RegExp(`\\b(${DAY_WORD})\\s*(?:-|til)\\s*(${DAY_WORD})\\b`, "g"), (_, a: string, b: string) => {
      const [x] = weekdaysOf(a);
      const [y] = weekdaysOf(b);
      if (x != null && y != null) for (let k = x; k !== (y + 1) % 7; k = (k + 1) % 7) days.add(k);
      return " ";
    });
    rest = rest.replace(new RegExp(`\\b(${DAY_WORD})\\b`, "g"), (_, w: string) => {
      for (const k of weekdaysOf(w)) days.add(k);
      return " ";
    });
    return { dates, any, days, rest };
  };

  const inc = takeDates(t);
  t = inc.rest;
  const exc = takeDates(excludeText);

  const time = t.match(/\b(?:kl\.?\s*)?(?:fra\s*)?(\d{1,2})(?:[.:](\d{2}))?\s*(?:-|til)\s*(?:kl\.?\s*)?(\d{1,2})(?:[.:](\d{2}))?\b/);
  if (time) {
    const from = Number(time[1]) * 60 + Number(time[2] ?? 0);
    const to = Number(time[3]) * 60 + Number(time[4] ?? 0);
    if (from >= to || to > 24 * 60) return { error: `Tiden ${time[0].trim()} giver ikke mening - skriv fx 11-20.` };
    span = { fromMin: from, toMin: to };
  } else if (/\bformiddag(en)?\b/.test(t)) span = { fromMin: 480, toMin: 720 };
  else if (/\beftermiddag(en)?\b/.test(t)) span = { fromMin: 720, toMin: 1020 };
  else if (/\baften(en)?\b/.test(t)) span = { fromMin: 1020, toMin: 1260 };
  else span = { fromMin: 480, toMin: 1020 }; // "hele dagen"

  let dates = inc.any ? [...inc.dates] : all;
  if (inc.days.size) dates = dates.filter((d) => inc.days.has(dow(d)));
  if (exc.any) dates = dates.filter((d) => !exc.dates.has(d));
  if (exc.days.size) dates = dates.filter((d) => !exc.days.has(dow(d)));
  dates = dates.filter((d) => d >= window.today && d <= window.last).sort();
  if (!dates.length) return { error: inc.any ? "Ingen af de dage ligger i kalenderen (fra i dag og 3 måneder frem)." : "Jeg kunne ikke finde nogen dage i det - skriv fx \"uge 44 hverdage 11-20\"." };
  if (unavailable) span = null;

  const when = dates.length === 1 ? nice(dates[0]) : `${nice(dates[0])} - ${nice(dates[dates.length - 1])}`;
  const summary = `${dates.length} ${dates.length === 1 ? "dag" : "dage"} (${when}): ${span ? `ledig ${clock(span.fromMin)}-${clock(span.toMin)}` : "ikke ledig"}`;
  return { dates, span: unavailable ? null : span, summary };
}
