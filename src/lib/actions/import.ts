"use server";

import { readLimited, safeFetch } from "@/lib/safe-fetch";
import Papa from "papaparse";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { buildDealEmailAddress } from "@/lib/email-address";
import type { ImportType, DealStage } from "@prisma/client";

import { pick, parseAmount, type ParsedRow } from "@/lib/import-helpers";
import { defaultListName } from "@/lib/call-list-service";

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
function sheetCsvUrl(url: string): string {
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)\/(?:edit|view)?/.exec(url);
  if (!m || /output=csv|format=csv/.test(url)) return url;
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

async function createDealsFromRows(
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
  const existingNames: string[] = [];

  // What is already in Arpo (any stage), so a list can be imported again without making a second deal per company.
  const known = await prisma.deal.findMany({ select: { companyName: true, contactEmail: true, websiteUrl: true } });
  const seenNames = new Set(known.map((d) => d.companyName.trim().toLowerCase()));
  const seenEmails = new Set(known.map((d) => d.contactEmail?.trim().toLowerCase()).filter((e): e is string => Boolean(e)));
  const seenSites = new Set(known.map((d) => siteKey(d.websiteUrl)).filter((w): w is string => Boolean(w)));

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
    if (seenNames.has(companyName.toLowerCase()) || (email && seenEmails.has(email)) || (site && seenSites.has(site))) {
      existingNames.push(companyName);
      continue;
    }
    seenNames.add(companyName.toLowerCase());
    if (email) seenEmails.add(email);
    if (site) seenSites.add(site);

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

  return { batchId: batch.id, created, existingNames };
}

/**
 * "Læg på ringeliste" in the import form: "new" makes a ringeliste (named in callListName), an id picks an existing
 * one, anything else imports as deals only.
 */
async function callListFor(formData: FormData, userId: string): Promise<{ id: string; name: string } | null> {
  const choice = String(formData.get("callList") || "");
  if (choice === "new") {
    const name = String(formData.get("callListName") || "").trim().slice(0, 120) || defaultListName();
    return prisma.callList.create({ data: { name, createdById: userId }, select: { id: true, name: true } });
  }
  if (!choice || choice === "none") return null;
  const list = await prisma.callList.findUnique({ where: { id: choice }, select: { id: true, name: true } });
  if (!list) throw new Error("Ringelisten findes ikke længere.");
  return list;
}

function ringelisteUrl(listId: string, existingNames: string[]): string {
  const params = new URLSearchParams({ list: listId });
  if (existingNames.length > 0) params.set("existing", existingNames.join(","));
  return `/arpo/ringeliste?${params.toString()}`;
}

function buildImportRedirectUrl(batchId: string, existingNames: string[]): string {
  const params = new URLSearchParams({ importBatchId: batchId });
  if (existingNames.length > 0) {
    params.set("existing", existingNames.join(","));
  }
  return `/arpo/deals?${params.toString()}`;
}

export async function importFromCsvFile(formData: FormData) {
  const user = await requireUser();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return;
  }

  const text = await file.text();
  const parsed = Papa.parse<ParsedRow>(text, { header: true, skipEmptyLines: true });
  const rows = parsed.data;

  const list = await callListFor(formData, user.id);
  const { batchId, existingNames } = await createDealsFromRows(rows, "CSV", { fileName: file.name }, user.id, list?.id ?? null);

  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/ringeliste");
  redirect(list ? ringelisteUrl(list.id, existingNames) : buildImportRedirectUrl(batchId, existingNames));
}

export async function importFromGoogleDocs(formData: FormData) {
  const user = await requireUser();
  const sourceUrl = String(formData.get("sourceUrl") || "").trim();
  const pastedText = String(formData.get("pastedText") || "").trim();

  let csvText = pastedText;

  if (!csvText && sourceUrl) {
    // Only a Google Docs/Sheets/Drive address - never anything else our server would fetch on someone's behalf.
    let host = "";
    try {
      const u = new URL(sourceUrl);
      host = u.protocol === "https:" ? u.hostname : "";
    } catch {}
    if (!["docs.google.com", "drive.google.com"].includes(host)) throw new Error("Indsæt et link fra Google Sheets/Docs (https://docs.google.com/…).");
    const res = await safeFetch(sheetCsvUrl(sourceUrl), { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!res?.ok) {
      throw new Error("Kunne ikke hente dokumentet. Sørg for at det er delt/publiceret offentligt.");
    }
    csvText = (await readLimited(res, 5_000_000)).toString("utf8");
  }

  if (!csvText) {
    throw new Error("Angiv enten en URL eller indsæt tekst/tabel.");
  }

  const parsed = Papa.parse<ParsedRow>(csvText, { header: true, skipEmptyLines: true });
  const rows = parsed.data;

  const list = await callListFor(formData, user.id);
  const { batchId, existingNames } = await createDealsFromRows(
    rows,
    "GOOGLE_DOCS",
    { sourceUrl: sourceUrl || undefined },
    user.id,
    list?.id ?? null
  );

  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/ringeliste");
  redirect(list ? ringelisteUrl(list.id, existingNames) : buildImportRedirectUrl(batchId, existingNames));
}

/** Removes an import batch that didn't actually create any deals (e.g. an empty/failed file). */
export async function deleteEmptyImportBatch(batchId: string) {
  await requireUser();
  const dealCount = await prisma.deal.count({ where: { importBatchId: batchId } });
  if (dealCount > 0) {
    throw new Error("Denne import har importeret deals og kan ikke slettes herfra.");
  }
  await prisma.importBatch.delete({ where: { id: batchId } });
  revalidatePath("/arpo/deals");
}
