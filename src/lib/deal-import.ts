import "server-only";
import Papa from "papaparse";
import { readLimited, safeFetch } from "@/lib/safe-fetch";
import { prisma } from "@/lib/db";
import { buildDealEmailAddress } from "@/lib/email-address";
import { stageLabels } from "@/lib/labels";
import { pick, parseAmount, type ParsedRow } from "@/lib/import-helpers";
import type { ImportType, DealStage } from "@prisma/client";

/*
 * Importing a list of companies (a CSV, a pasted table or a shared Google Sheet) as deals - from Deals → Importér and
 * from the ringeliste's "Tilføj leads" box when a Google Sheets link is pasted there.
 */

/** A Google Sheets link (shared or published). */
export const SHEET_LINK = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/;

/** Reads a Google Docs/Sheets/Drive link's table as CSV text - only those hosts, at most 5 MB. */
export async function fetchSheetCsv(sourceUrl: string): Promise<string> {
  let host = "";
  try {
    const u = new URL(sourceUrl);
    host = u.protocol === "https:" ? u.hostname : "";
  } catch {}
  if (!["docs.google.com", "drive.google.com"].includes(host)) throw new Error("Indsæt et link fra Google Sheets/Docs (https://docs.google.com/…).");
  const res = await safeFetch(sheetCsvUrl(sourceUrl), { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res?.ok) throw new Error("Kunne ikke hente arket. Sørg for at det er delt med \"Alle med linket\".");
  const text = (await readLimited(res, 5_000_000)).toString("utf8").replace(/^\uFEFF/, "");
  if (/^\s*<(?:!doctype|html)/i.test(text)) throw new Error("Arket kunne ikke læses som en tabel. Sørg for at det er delt med \"Alle med linket\".");
  return text;
}

/** CSV text (with a header row) as rows. */
export function parseRows(text: string): ParsedRow[] {
  return Papa.parse<ParsedRow>(text, { header: true, skipEmptyLines: true }).data;
}

/** Maps a free-text status/stage cell (Danish or English) onto our pipeline stages. */
function mapStatusToStage(raw: string): DealStage {
  const s = raw.trim().toLowerCase();
  if (["won", "vundet", "solgt", "signed", "kontrakt underskrevet"].includes(s)) return "CONTRACT_SIGNED";
  if (["lost", "tabt"].includes(s)) return "LOST";
  if (["contacted", "kontaktet"].includes(s)) return "CONTACTED";
  if (["meeting booked", "møde booket", "mødebooket", "møde booked"].includes(s)) return "MEETING_BOOKED";
  if (["contract sent", "kontrakt sendt", "tilbud sendt"].includes(s)) return "CONTRACT_SENT";
  if (["filmed", "filmet"].includes(s)) return "FILMED";
  if (["live"].includes(s)) return "LIVE";
  return "LEAD";
}

/** Matches an owner column value against a user by email, full name, or first name. */
function matchOwner<U extends { id: string; name: string; email: string }>(raw: string | null, users: U[]): U | null {
  if (!raw) return null;
  const needle = raw.trim().toLowerCase();
  return (
    users.find((u) => u.email.toLowerCase() === needle) ||
    users.find((u) => u.name.toLowerCase() === needle) ||
    users.find((u) => u.name.toLowerCase().split(" ")[0] === needle) ||
    null
  );
}

/** A website reduced to its domain (no www, no path), to see that two rows are the same company. */
function siteKey(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

/** A shared Google Sheets link (".../edit?usp=sharing") points at the sheet's page - fetch its table as CSV instead. */
export function sheetCsvUrl(url: string): string {
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)\/(?:edit|view)?/.exec(url);
  if (!m || /output=csv|format=csv/.test(url)) return url;
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

export async function createDealsFromRows(
  rows: ParsedRow[],
  importType: ImportType,
  meta: { fileName?: string; sourceUrl?: string },
  importerId: string,
  callListId: string | null = null
) {
  const users = await prisma.user.findMany();

  const batch = await prisma.importBatch.create({
    data: {
      importType,
      fileName: meta.fileName,
      sourceUrl: meta.sourceUrl,
      importedById: importerId,
    },
  });

  let created = 0;
  const existing: { id: string; name: string; stage: string; noted: boolean }[] = [];

  // What is already in Arpo (any stage), so a list can be imported again without making a second deal per company.
  // A row that matches one (same name, e-mail or website) isn't created again - its note goes on the existing deal.
  type Known = { id: string; companyName: string; stage: DealStage };
  const known = await prisma.deal.findMany({ select: { id: true, companyName: true, stage: true, contactEmail: true, websiteUrl: true } });
  const byName = new Map<string, Known>();
  const byEmail = new Map<string, Known>();
  const bySite = new Map<string, Known>();
  for (const d of known) {
    byName.set(d.companyName.trim().toLowerCase(), d);
    const e = d.contactEmail?.trim().toLowerCase();
    if (e) byEmail.set(e, d);
    const w = siteKey(d.websiteUrl);
    if (w) bySite.set(w, d);
  }
  const handled = new Set<string>();

  for (const row of rows) {
    const companyName = pick(row, "companyName", "company", "firma", "firmanavn", "virksomhed", "navn", "højskole", "efterskole", "skole");
    if (!companyName) continue;

    const cvrNumber = pick(row, "cvrNumber", "cvr", "cvrnr");
    const address = pick(row, "address", "adresse", "postnr. og by", "postnummer og by");
    const contactName = pick(row, "contactName", "contact", "kontaktperson");
    const contactEmail = pick(row, "contactEmail", "email", "e-mail", "mail");
    const contactPhone = pick(row, "contactPhone", "phone", "telefon", "tlf", "nummer");
    const websiteUrl = pick(row, "websiteUrl", "hjemmeside", "website", "webside");

    const email = contactEmail?.toLowerCase();
    const site = siteKey(websiteUrl);
    const match = byName.get(companyName.toLowerCase()) ?? (email ? byEmail.get(email) : undefined) ?? (site ? bySite.get(site) : undefined);

    const ownerRaw = pick(row, "ownerEmail", "owner", "ejer", "saelger", "sælger", "sales rep", "salesrep");
    const soldProduct = pick(row, "soldProduct", "produkt", "ydelse", "service", "salgtype");
    const saleAmountRaw = pick(row, "saleAmount", "salgsbeløb", "månedligt beløb", "beløb", "potentiel mrr", "mrr");
    const saleAmount = saleAmountRaw ? parseAmount(saleAmountRaw) : null;
    const establishmentFeeRaw = pick(row, "establishmentFee", "etableringspris", "opstart", "opstartspris", "oprettelse");
    const establishmentFee = establishmentFeeRaw ? parseAmount(establishmentFeeRaw) : null;
    const bindingMonthsRaw = pick(row, "bindingMonths", "binding", "bindingsperiode", "binding (mdr)");
    const bindingMonths = bindingMonthsRaw ? parseInt(bindingMonthsRaw, 10) || null : null;
    const statusRaw = pick(row, "status", "stadie", "stage");
    const stage: DealStage = statusRaw ? mapStatusToStage(statusRaw) : "LEAD";
    const provisionRaw = pick(row, "provision", "commission");
    const provision = provisionRaw ? parseAmount(provisionRaw) : null;
    const lastTouchRaw = pick(row, "sidste touch (dato)", "sidste touch", "sidste kontakt", "sidst kontaktet", "last touch");
    // A sales list's own status and notes ("Mail sendt", "Telefonsvarer", what was found) go on the deal as one note;
    // "Ikke kontakt" says nothing, so it is left out.
    const salesStatus = pick(row, "salgsstatus");
    const noteText =
      [
        salesStatus && !/^ikke kontakt/i.test(salesStatus) ? `Salgsstatus: ${salesStatus}` : null,
        pick(row, "noter", "note", "notes", "kommentar"),
        pick(row, "gustavs noter"),
        pick(row, "link til rundvisning") ? `Rundvisning: ${pick(row, "link til rundvisning")}` : null,
        pick(row, "profil på hojskolerne.dk", "profil på højskolerne.dk", "profil") ? `Profil: ${pick(row, "profil på hojskolerne.dk", "profil på højskolerne.dk", "profil")}` : null,
      ]
        .filter(Boolean)
        .join("\n") || null;

    const owner = matchOwner(ownerRaw, users) || users.find((u) => u.id === importerId) || users[0];

    if (match) {
      // Already in Arpo - the same row twice in the sheet counts once.
      if (handled.has(match.id)) continue;
      handled.add(match.id);
      let noted = false;
      if (noteText && !(await prisma.note.findFirst({ where: { dealId: match.id, body: noteText }, select: { id: true } }))) {
        await prisma.note.create({ data: { dealId: match.id, authorId: importerId, kind: "MANUAL", body: noteText } });
        noted = true;
      }
      existing.push({ id: match.id, name: match.companyName, stage: stageLabels[match.stage] ?? match.stage, noted });
      continue;
    }
    const fresh: Known = { id: "", companyName, stage };
    byName.set(companyName.toLowerCase(), fresh);
    if (email) byEmail.set(email, fresh);
    if (site) bySite.set(site, fresh);

    const deal = await prisma.deal.create({
      data: {
        companyName,
        cvrNumber,
        address,
        contactName,
        contactEmail,
        contactPhone,
        websiteUrl,
        ownerId: owner.id,
        importType,
        importBatchId: batch.id,
        // Put straight on a ringeliste: a lead to call, so it starts in Leadindbakken like the list's own leads.
        ...(callListId ? { callListId, inLeadInbox: true, stage: "LEAD" as DealStage } : {}),
        stage,
        soldProduct,
        saleAmount,
        establishmentFee,
        bindingMonths,
      },
    });

    fresh.id = deal.id;
    handled.add(deal.id);
    await prisma.deal.update({
      where: { id: deal.id },
      data: { dealEmailAddress: buildDealEmailAddress(deal.id) },
    });

    if (noteText || lastTouchRaw) {
      const body = lastTouchRaw ? `Sidste touch (${lastTouchRaw}): ${noteText ?? ""}`.trim() : noteText!;
      await prisma.note.create({
        data: { dealId: deal.id, authorId: owner.id, kind: "MANUAL", body },
      });
    }

    // The imported "provision" is a flat historical commission from the old
    // system, unrelated to our rate-based engine - stored as-is rather than
    // run through recalcCommission, which would replace it with a computed
    // amount based on the seller's current commission rate.
    if (provision !== null) {
      await prisma.commission.create({
        data: {
          dealId: deal.id,
          sellerId: owner.id,
          rate: 0,
          baseAmount: saleAmount ?? 0,
          amount: provision,
          frequency: owner.payoutFrequency,
        },
      });
    }

    created++;
  }

  return { batchId: batch.id, created, existing, existingNames: existing.map((e) => e.name) };
}

