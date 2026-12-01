/*
 * Addresses made from a name (a tour's /t/<slug>, a showcase link): lower case, æ/ø/å written out, only a-z, 0-9 and
 * "-". Made from a company's name, its legal form is left out - "Buddha ApS" becomes /buddha, not /buddha-aps.
 */

/** Legal forms that never belong in an address: ApS, A/S, IVS, I/S, K/S, P/S, AMBA, FMBA, SMBA (also A.m.b.a. and the like). */
const LEGAL_FORM = /(^|[\s,.\-])(a\s*\/\s*s|i\s*\/\s*s|k\s*\/\s*s|p\s*\/\s*s|aps|ivs|a\.?\s*m\.?\s*b\.?\s*a\.?|f\.?\s*m\.?\s*b\.?\s*a\.?|s\.?\s*m\.?\s*b\.?\s*a\.?)(?=$|[\s,.\-)])/gi;

export function withoutLegalForm(name: string): string {
  const out = name.replace(LEGAL_FORM, "$1").replace(/[\s,.\-]+$/g, "").replace(/\s{2,}/g, " ").trim();
  return out || name.trim();
}

/** Plain: exactly what was typed, made safe (used when someone types the address themselves). */
export function slugify(s: string, max = 60): string {
  return s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** From a name: its legal form left out, then made safe - "Buddha ApS" → "buddha", "Hals Camping A/S" → "hals-camping". */
export const nameSlug = (name: string, max = 60) => slugify(withoutLegalForm(name), max);
