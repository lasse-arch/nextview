/*
 * Statens elevstøtte til efterskoleophold, from the official rates (Efterskoleforeningen's "Elevstøttesatser for
 * 2026/27", set by the finance act). Each school year: add the new year's table here and point CURRENT at it - the
 * "Hvad koster det?" block shows the year it uses, so an old table is never passed off as this year's.
 */
export type SupportRates = {
  /** The school year the rates are for. */
  schoolYear: string;
  /** The income year they are worked out from (two years before the school start). */
  incomeYear: number;
  /** Taken off the household income for each other child under 18 living at the address (kr.). */
  childDeduction: number;
  /** [highest income in the bracket (kr., null = and above), support in kr. per week], lowest income first. */
  brackets: [number | null, number][];
};

const Y2026_27: SupportRates = {
  schoolYear: "2026/27",
  incomeYear: 2024,
  childDeduction: 44957,
  brackets: [
    [385000, 1515], [410000, 1480], [435000, 1447], [460000, 1414], [485000, 1381], [510000, 1347],
    [535000, 1314], [560000, 1280], [585000, 1246], [610000, 1214], [635000, 1181], [660000, 1145],
    [685000, 1112], [710000, 1031], [735000, 998], [760000, 965], [785000, 931], [810000, 898],
    [835000, 863], [860000, 830], [885000, 798], [910000, 763], [935000, 730], [null, 730],
  ],
};

export const CURRENT_SUPPORT = Y2026_27;

/** The support per week for a household income and a number of other children under 18 at the address. */
export function supportPerWeek(rates: SupportRates, income: number, children: number): number {
  const base = Math.max(0, income - Math.max(0, children) * rates.childDeduction);
  return (rates.brackets.find(([top]) => top === null || base <= top) ?? rates.brackets[rates.brackets.length - 1])[1];
}
