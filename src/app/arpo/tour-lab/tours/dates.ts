import type { TourConfig, TourDate } from "./types";

/*
 * "Datoer" (TourConfig.dates): the tour's dates kept in one place - indskrivning, åbent hus, første skoledag. Any text
 * says {dato:<id>} ("7. januar - 6. februar 2027"), {dag:<id>} ("27. maj", without the year) or {ugedag:<id>}
 * ("onsdag"), so next year only the dates are changed. A date's `buttons` (their labels) disappear from the tour the
 * day after it is over, so the tour is never out of date. weekdayProblems() finds a weekday in a text that doesn't
 * fit its date ("onsdag 27. maj" when 27 May is a Thursday).
 */

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const DAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
/** Today in Denmark, as YYYY-MM-DD (the tour's dates are Danish days). */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(now);
}

function fmt(iso: string, lang: string, year: boolean): string {
  try {
    return new Intl.DateTimeFormat(lang || "da", { day: "numeric", month: "long", ...(year && { year: "numeric" }), timeZone: "UTC" }).format(parse(iso));
  } catch {
    return iso;
  }
}

/** How a date reads: "27. maj 2027", or "7. januar - 6. februar 2027" for a period. */
export function dateText(d: TourDate, lang = "da", year = true): string {
  if (!ISO.test(d.date)) return "";
  if (!d.end || !ISO.test(d.end) || d.end === d.date) return fmt(d.date, lang, year);
  const sameYear = d.date.slice(0, 4) === d.end.slice(0, 4);
  return `${fmt(d.date, lang, year && !sameYear)} - ${fmt(d.end, lang, year)}`;
}

function weekday(d: TourDate, lang: string): string {
  if (!ISO.test(d.date)) return "";
  try {
    return new Intl.DateTimeFormat(lang || "da", { weekday: "long", timeZone: "UTC" }).format(parse(d.date));
  } catch {
    return DAYS[parse(d.date).getUTCDay()];
  }
}

const PLACEHOLDER = /\{(dato|dag|ugedag):([a-z0-9-]+)\}/gi;

/** Over: the last day (end, or the date) is before today. */
export const isOver = (d: TourDate, today = todayIso()) => ISO.test(d.date) && (d.end && ISO.test(d.end) ? d.end : d.date) < today;

/** The setup with its dates written into the texts and the buttons of dates that are over taken out. */
export function withDates(T: TourConfig, lang = "da", now = new Date()): TourConfig {
  const dates = T.dates?.filter((d) => d.id && ISO.test(d.date));
  if (!dates?.length) return T;
  const byId = new Map(dates.map((d) => [d.id.toLowerCase(), d]));
  const today = todayIso(now);
  // The labels as written, and as the tour shows them in this language.
  const dict = T.translations?.[lang];
  const gone = new Set(
    dates
      .filter((d) => isOver(d, today))
      .flatMap((d) => d.buttons ?? [])
      .flatMap((l) => [l, dict?.[l.trim()] ?? ""])
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean)
  );
  const fill = (s: string) =>
    s.replace(PLACEHOLDER, (all, kind: string, id: string) => {
      const d = byId.get(id.toLowerCase());
      if (!d) return all;
      const k = kind.toLowerCase();
      return k === "ugedag" ? weekday(d, lang) : dateText(d, lang, k === "dato");
    });
  // A button, tile or menu item (something with a label or title and somewhere to go) whose label is on a date that is over.
  const expired = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.length === 2 && typeof v[0] === "string" && typeof v[1] === "string" && gone.has(v[0].trim().toLowerCase());
    if (!v || typeof v !== "object") return false;
    const o = v as Record<string, unknown>;
    const name = typeof o.label === "string" ? o.label : typeof o.title === "string" ? o.title : null;
    return name != null && ("href" in o || "go" in o) && !("items" in o) && gone.has(name.trim().toLowerCase());
  };
  const walk = (v: unknown, key?: string): unknown => {
    if (key === "dates" || key === "translations" || key === "linkTranslations") return v;
    if (typeof v === "string") return v.includes("{") ? fill(v) : v;
    if (Array.isArray(v)) {
      const kept = gone.size ? v.filter((x) => !expired(x)) : v;
      const out = kept.map((x) => walk(x));
      return out.length !== v.length || out.some((x, i) => x !== v[i]) ? out : v;
    }
    if (v && typeof v === "object") {
      let changed = false;
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        if (gone.size && expired(x)) {
          changed = true;
          continue;
        }
        o[k] = walk(x, k);
        if (o[k] !== x) changed = true;
      }
      return changed ? o : v;
    }
    return v;
  };
  return walk(T) as TourConfig;
}

export type WeekdayProblem = { text: string; said: string; date: string; actual: string };

/**
 * Weekdays that don't fit their date anywhere in the tour's texts (after the dates are filled in), e.g. "onsdag 27.
 * maj" when 27 May is a Thursday. Without a year in the text: the year of a date in the list with that month, else
 * the next time that day comes.
 */
export function weekdayProblems(T: TourConfig, now = new Date()): WeekdayProblem[] {
  const filled = withDates({ ...T, dates: T.dates?.map((d) => ({ ...d, buttons: undefined })) }, "da", now);
  const texts: string[] = [];
  const collect = (v: unknown, key?: string) => {
    if (key === "translations" || key === "linkTranslations" || key === "dates") return;
    if (typeof v === "string") texts.push(v);
    else if (Array.isArray(v)) v.forEach((x) => collect(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) collect(x, k);
  };
  collect(filled);
  const re = new RegExp(`\\b(${DAYS.join("|")})(?:en)?(?:,)?\\s+(?:d\\.\\s*|den\\s+)?(\\d{1,2})\\.\\s*(${MONTHS.join("|")})(?:\\s+(\\d{4}))?`, "gi");
  const today = todayIso(now);
  const out: WeekdayProblem[] = [];
  const seen = new Set<string>();
  for (const t of texts) {
    for (const m of t.matchAll(re)) {
      const said = m[1].toLowerCase();
      const day = Number(m[2]);
      const month = MONTHS.indexOf(m[3].toLowerCase());
      let year = m[4] ? Number(m[4]) : NaN;
      if (!m[4]) {
        const listed = T.dates?.find((d) => ISO.test(d.date) && Number(d.date.slice(5, 7)) === month + 1);
        year = listed ? Number(listed.date.slice(0, 4)) : Number(today.slice(0, 4));
        if (!listed && `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` < today) year++;
      }
      const when = new Date(Date.UTC(year, month, day, 12));
      if (when.getUTCDate() !== day) continue;
      const actual = DAYS[when.getUTCDay()];
      const key = `${m[0]}|${year}`;
      if (actual !== said && !seen.has(key)) {
        seen.add(key);
        out.push({ text: m[0], said, date: `${day}. ${MONTHS[month]} ${year}`, actual });
      }
    }
  }
  return out;
}

/** Every button, tile and menu item label in the tour (something with a label or title and somewhere to go), for the editor's "Fjernes efter datoen" picker. */
export function buttonLabels(T: TourConfig): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, key?: string) => {
    if (key === "dates" || key === "translations" || key === "linkTranslations") return;
    if (Array.isArray(v)) {
      if (v.length === 2 && typeof v[0] === "string" && typeof v[1] === "string" && /^(https?:|mailto:|tel:|#|\/)/i.test(v[1].trim())) out.add(v[0].trim());
      v.forEach((x) => walk(x));
    } else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const name = typeof o.label === "string" ? o.label : typeof o.title === "string" ? o.title : null;
      if (name?.trim() && ("href" in o || "go" in o) && !("items" in o)) out.add(name.trim());
      for (const [k, x] of Object.entries(o)) walk(x, k);
    }
  };
  walk(T);
  return [...out].sort((a, b) => a.localeCompare(b, "da"));
}
