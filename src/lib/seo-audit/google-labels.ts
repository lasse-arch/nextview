/** Words for Google's data in the analysis, shared by the report in Arpo and the PDF. */

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** "2026-03" -> "mar" (or "mar 2026"). */
export function monthShort(ym: string, withYear = false): string {
  const [y, m] = ym.split("-").map(Number);
  const name = MONTHS[(m || 1) - 1] ?? ym;
  return withYear ? `${name} ${y}` : name;
}

/** A place in Google: "3", "ikke i top 100", or "-" when it couldn't be measured. */
export function rankText(n: number | null | undefined): string {
  return n === undefined ? "-" : n === null ? "ikke i top 100" : String(n);
}

/** How often the owner answers the newest reviews. */
export function answerWord(share: number | null): string {
  if (share == null) return "-";
  if (share >= 0.8) return "Næsten altid";
  if (share >= 0.4) return "Nogle gange";
  if (share > 0) return "Sjældent";
  return "Aldrig";
}
