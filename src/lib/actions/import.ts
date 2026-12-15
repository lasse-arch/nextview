"use server";

import Papa from "papaparse";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { ParsedRow } from "@/lib/import-helpers";
import { createDealsFromRows, fetchSheetCsv } from "@/lib/deal-import";
import { defaultListName } from "@/lib/call-list-service";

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

  if (!csvText && sourceUrl) csvText = await fetchSheetCsv(sourceUrl);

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
