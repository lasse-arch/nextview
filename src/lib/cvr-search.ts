/**
 * Filter-based search against the official CVR register (distribution.virk.dk,
 * the same "cvr-permanent" Elasticsearch index src/lib/cvr.ts already looks
 * single companies up in by CVR number) - powers Leadgeneration's saved
 * filters. Confirmed live (not a frozen snapshot): a company founded today
 * shows up immediately.
 *
 * Two hard-won quirks of this index, found by direct testing:
 * - `wildcard` queries match against the *indexed* (analyzer-lowercased)
 *   terms, not the original text, so a wildcard pattern must itself be
 *   lowercased - "*Restaurant*" matches nothing, "*restaurant*" matches
 *   "Restauranter". `match` queries don't have this problem (the query text
 *   goes through the same analyzer at query time), which is why status and
 *   municipality below use `match` instead.
 * - `sammensatStatus`/`kommuneNavn` are analyzed text fields, not keywords -
 *   `term` (exact) queries against them silently return zero hits; `match`
 *   is required.
 */

type VirkAddress = {
  vejnavn?: string | null;
  husnummerFra?: number | null;
  husnummerTil?: number | null;
  bogstavFra?: string | null;
  bogstavTil?: string | null;
  postnummer?: number | null;
  postdistrikt?: string | null;
  kommune?: { kommuneNavn?: string | null } | null;
};

import { looksLikeWebsite } from "@/lib/cvr";

function formatVirkAddress(addr: VirkAddress | null | undefined): string | null {
  if (!addr) return null;
  let houseNumber = "";
  if (addr.husnummerFra != null) {
    houseNumber = `${addr.husnummerFra}${addr.bogstavFra ?? ""}`;
    if (addr.husnummerTil != null) houseNumber += `-${addr.husnummerTil}${addr.bogstavTil ?? ""}`;
  }
  const street = [addr.vejnavn, houseNumber].filter(Boolean).join(" ");
  const city = addr.postnummer && addr.postdistrikt ? `${addr.postnummer} ${addr.postdistrikt}` : addr.postdistrikt;
  return [street, city].filter(Boolean).join(", ") || null;
}

export type CvrSearchFilter = {
  /** Comma-separated free-text terms, any-of, matched against branchetekst. */
  industryQuery?: string | null;
  /** Comma-separated municipality names, any-of. */
  municipality?: string | null;
  activeOnly?: boolean;
  /** Founding-date window, "YYYY-MM-DD" - either or both bounds may be set. */
  foundedFrom?: string | null;
  foundedTo?: string | null;
  /** Search production units (P-enheder) - each workplace with its own address - instead of companies. No founding dates there. */
  productionUnits?: boolean;
  /** Match the industry against the bibrancher too, not only the hovedbranche. */
  secondaryIndustries?: boolean;
};

export type CvrSearchHit = {
  cvr: string;
  /** The P-nummer when the hit is a production unit (then `cvr` is its company's). */
  pNumber: string | null;
  name: string;
  address: string | null;
  industryText: string | null;
  /** The branche/DB07 code behind `industryText` (e.g. "561010"). */
  industryCode: string | null;
  foundedDate: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
};

function splitTerms(raw: string | null | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isConfigured(): boolean {
  return Boolean(process.env.CVR_API_USERNAME && process.env.CVR_API_PASSWORD);
}

/** `total` is how many companies match in the whole register (not just this
 * page) - null if the index didn't report it. */
export type CvrSearchResult = { ok: true; hits: CvrSearchHit[]; total: number | null } | { ok: false; error: string };

/**
 * Elasticsearch's default index.max_result_window - `from + size` past this
 * is rejected, so paging through a filter's matches stops here.
 */
export const MAX_CVR_SEARCH_WINDOW = 10000;

/**
 * Hard upper bound on `limit` below - this is still a single ES query
 * regardless of size, so raising it doesn't add extra round-trips against
 * the shared government service, but a runaway value (e.g. a bad manual
 * edit) shouldn't be able to ask it for everything at once either. Well
 * under Elasticsearch's own default 10,000 max_result_window, so there's no
 * server-side ceiling to worry about at this size.
 */
export const CVR_PAGE_SIZE = 1000;

/** The most new leads one filter run may add ("Op til N pr. kørsel") - more than one page, so the run pages through. */
export const MAX_LEAD_FILTER_RESULTS = 2000;

export async function searchCvr(filter: CvrSearchFilter, limit = 50, from = 0): Promise<CvrSearchResult> {
  limit = Math.min(Math.max(1, limit), CVR_PAGE_SIZE);
  from = Math.max(0, from);
  if (from + limit > MAX_CVR_SEARCH_WINDOW) limit = MAX_CVR_SEARCH_WINDOW - from;
  if (limit <= 0) return { ok: true, hits: [], total: null };
  if (!isConfigured()) {
    return { ok: false, error: "Officiel CVR-adgang er ikke konfigureret (CVR_API_USERNAME/CVR_API_PASSWORD)." };
  }

  const must: unknown[] = [];

  // A purely numeric term (e.g. "931300") is a DB07 branchekode, not free
  // text to match against the industry's description - matched as a prefix
  // against branchekode instead, so a shorter code like "9313" still catches
  // every code underneath it in the hierarchy. The official branche-code
  // lists (and copy-pasting from them) commonly write the code with dots as
  // group separators instead ("87.99.10") - the indexed branchekode field
  // itself has no dots, so those are stripped before the digits-only check
  // and the search, or a dotted code would otherwise fall through to the
  // free-text branch below and match nothing. Mixed with ordinary text terms
  // in the same comma-separated field, since a seller might know the code
  // for one industry and only the name for another.
  // A production unit (P-enhed) is its own document with the same shape under other names.
  const units = Boolean(filter.productionUnits);
  const meta = units ? "VrproduktionsEnhed.produktionsEnhedMetadata" : "Vrvirksomhed.virksomhedMetadata";
  // The hovedbranche - and, when asked, the up to three bibrancher as well.
  const branches = ["nyesteHovedbranche", ...(filter.secondaryIndustries ? ["nyesteBibranche1", "nyesteBibranche2", "nyesteBibranche3"] : [])];
  const industryTerms = splitTerms(filter.industryQuery);
  if (industryTerms.length > 0) {
    must.push({
      bool: {
        should: industryTerms.flatMap((term) => {
          const trimmed = term.trim();
          const digitsOnly = trimmed.replace(/\./g, "");
          return branches.map((b) =>
            /^\d+$/.test(digitsOnly)
              ? { wildcard: { [`${meta}.${b}.branchekode`]: `${digitsOnly}*` } }
              : { wildcard: { [`${meta}.${b}.branchetekst`]: `*${trimmed.toLowerCase()}*` } }
          );
        }),
        minimum_should_match: 1,
      },
    });
  }

  const municipalities = splitTerms(filter.municipality);
  if (municipalities.length > 0) {
    must.push({
      bool: {
        should: municipalities.map((m) => ({
          match: { [`${meta}.nyesteBeliggenhedsadresse.kommune.kommuneNavn`]: m },
        })),
        minimum_should_match: 1,
      },
    });
  }

  // A running company's sammensatStatus is "NORMAL" only for those with a
  // registered status at Erhvervsstyrelsen (ApS, A/S, ...) - enkeltmands-
  // virksomheder, foreninger and selvejende institutioner (efterskoler,
  // friskoler, ...) read "AKTIV" instead, so matching "NORMAL" alone silently
  // dropped every one of those from an "only active" filter.
  // A production unit reads "Aktiv" or "Ophørt" (matched case-insensitively, like the others).
  if (filter.activeOnly !== false) {
    must.push({
      bool: {
        should: (units ? ["AKTIV"] : ["NORMAL", "AKTIV"]).map((status) => ({
          match: { [`${meta}.sammensatStatus`]: status },
        })),
        minimum_should_match: 1,
      },
    });
  }

  if (!units && (filter.foundedFrom || filter.foundedTo)) {
    const range: Record<string, string> = {};
    if (filter.foundedFrom) range.gte = filter.foundedFrom;
    if (filter.foundedTo) range.lte = filter.foundedTo;
    must.push({ range: { "Vrvirksomhed.virksomhedMetadata.stiftelsesDato": range } });
  }

  if (industryTerms.length === 0 && municipalities.length === 0 && (units || (!filter.foundedFrom && !filter.foundedTo))) {
    return { ok: false, error: units ? "Angiv branche eller område, når der søges i afdelinger (P-numre)." : "Angiv mindst ét kriterie (branche, område eller periode)." };
  }

  const username = process.env.CVR_API_USERNAME!;
  const password = process.env.CVR_API_PASSWORD!;
  const auth = Buffer.from(`${username}:${password}`).toString("base64");

  let res: Response;
  try {
    res = await fetch(`http://distribution.virk.dk/cvr-permanent/${units ? "produktionsenhed" : "virksomhed"}/_search`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        size: limit,
        // Reklamebeskyttede companies (and P-units) have said no to marketing - never found at all.
        query: { bool: { must, must_not: [{ term: { [units ? "VrproduktionsEnhed.reklamebeskyttet" : "Vrvirksomhed.reklamebeskyttet"]: true } }] } },
        // cvrNummer as tiebreaker so paging (`from`) is stable across
        // companies sharing a founding date - otherwise a page boundary
        // could skip or repeat some of them.
        // P-units have no founding date - by P-nummer, which is stable for paging.
        sort: units
          ? [{ "VrproduktionsEnhed.pNummer": "asc" }]
          : [
              { "Vrvirksomhed.virksomhedMetadata.stiftelsesDato": "desc" },
              { "Vrvirksomhed.cvrNummer": "asc" },
            ],
      }),
    });
  } catch {
    return { ok: false, error: "Kunne ikke kontakte det officielle CVR-register. Prøv igen senere." };
  }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "Adgang til det officielle CVR-register blev afvist." };
  }
  if (!res.ok) {
    return { ok: false, error: "Det officielle CVR-register svarede med en fejl." };
  }

  const json = await res.json();
  const hits: unknown[] = json?.hits?.hits ?? [];
  // ES 6 reports the total as a plain number, ES 7+ as { value, relation }.
  const rawTotal = json?.hits?.total;
  const total = typeof rawTotal === "number" ? rawTotal : typeof rawTotal?.value === "number" ? rawTotal.value : null;

  const results: CvrSearchHit[] = hits
    .map((hit) => {
      const source = hit as {
        _source?: {
          Vrvirksomhed?: { cvrNummer?: number; virksomhedMetadata?: Record<string, unknown> };
          VrproduktionsEnhed?: {
            pNummer?: number | string;
            produktionsEnhedMetadata?: Record<string, unknown> & { nyesteCvrNummerRelation?: number | string | null };
            virksomhedsrelation?: { cvrNummer?: number | string | null; periode?: { gyldigTil?: string | null } | null }[] | null;
          };
        };
      };
      const pu = source._source?.VrproduktionsEnhed;
      const company = source._source?.Vrvirksomhed;
      // A P-unit's company: its latest CVR relation (or the open one in its relation history).
      const cvrNummer = units
        ? (pu?.produktionsEnhedMetadata?.nyesteCvrNummerRelation ?? pu?.virksomhedsrelation?.find((r) => r.cvrNummer && !r.periode?.gyldigTil)?.cvrNummer ?? pu?.virksomhedsrelation?.at(-1)?.cvrNummer)
        : company?.cvrNummer;
      const v = cvrNummer ? { cvrNummer } : undefined;
      const meta = (units ? pu?.produktionsEnhedMetadata : company?.virksomhedMetadata) as
        | {
            nyesteNavn?: { navn?: string | null } | null;
            nyesteBeliggenhedsadresse?: VirkAddress | null;
            nyesteHovedbranche?: { branchetekst?: string | null; branchekode?: string | null } | null;
            stiftelsesDato?: string | null;
            nyesteKontaktoplysninger?: string[] | null;
          }
        | undefined;
      if (!v?.cvrNummer || !meta?.nyesteNavn?.navn) return null;

      const contactInfo: string[] = Array.isArray(meta.nyesteKontaktoplysninger) ? meta.nyesteKontaktoplysninger : [];

      return {
        cvr: String(v.cvrNummer),
        pNumber: units && pu?.pNummer != null ? String(pu.pNummer) : null,
        name: meta.nyesteNavn.navn,
        address: formatVirkAddress(meta.nyesteBeliggenhedsadresse),
        industryText: meta.nyesteHovedbranche?.branchetekst ?? null,
        industryCode: meta.nyesteHovedbranche?.branchekode ?? null,
        foundedDate: meta.stiftelsesDato ?? null,
        contactEmail: contactInfo.find((c) => c.includes("@")) ?? null,
        contactPhone: contactInfo.find((c) => !c.includes("@") && !looksLikeWebsite(c)) ?? null,
        website: contactInfo.find((c) => !c.includes("@") && looksLikeWebsite(c)) ?? null,
      };
    })
    .filter((h): h is CvrSearchHit => h !== null);

  return { ok: true, hits: results, total };
}
