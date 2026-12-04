import { getValidAccessToken } from "@/lib/google-calendar";
import type { EmailAccount } from "@prisma/client";

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";

/** Folder every signed contract gets filed into - created on first use. */
export const CONTRACTS_FOLDER_NAME = "Nextview360 - Underskrevne kontrakter";

/** Folder every visitor-stats report sent to a customer gets filed into -
 * one subfolder per customer (Stats / <kundens navn> / <rapport>.pdf). */
export const CUSTOMER_STATS_FOLDER_NAME = "Stats";

/**
 * Finds a named folder among files this app has created, or creates it if it
 * doesn't exist yet. Scoped by drive.file, so this only ever sees/creates
 * files the app itself owns - never the connected account's other Drive
 * content.
 */
export async function findOrCreateFolder(account: EmailAccount, folderName: string, parentId?: string): Promise<string> {
  const accessToken = await getValidAccessToken(account);

  // Escaped for the query string - customer names can hold ' (e.g. "Jensen's").
  const quoted = folderName.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const query =
    `mimeType='application/vnd.google-apps.folder' and name='${quoted}' and trashed=false` +
    (parentId ? ` and '${parentId}' in parents` : "");
  const listRes = await fetch(`${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listRes.ok) throw new Error(`Google Drev-fejl ved mappesøgning (${listRes.status}): ${await listRes.text()}`);
  const listData = (await listRes.json()) as { files: { id: string; name: string }[] };
  if (listData.files.length > 0) return listData.files[0].id;

  const createRes = await fetch(`${DRIVE_API_BASE}/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) throw new Error(`Google Drev-fejl ved oprettelse af mappe (${createRes.status}): ${await createRes.text()}`);
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findOrCreateContractsFolder(account: EmailAccount): Promise<string> {
  return findOrCreateFolder(account, CONTRACTS_FOLDER_NAME);
}

/** The customer's own folder under Stats, made on first use. */
export async function findOrCreateCustomerStatsFolder(account: EmailAccount, customerName: string): Promise<string> {
  const statsFolderId = await findOrCreateFolder(account, CUSTOMER_STATS_FOLDER_NAME);
  return findOrCreateFolder(account, customerName.trim() || "Ukendt kunde", statsFolderId);
}

/** Uploads a PDF into the given Drive folder, returning its file ID and a viewable link. */
export async function uploadPdfToDrive(
  account: EmailAccount,
  folderId: string,
  fileName: string,
  pdfBuffer: Buffer
): Promise<{ id: string; webViewLink: string }> {
  const accessToken = await getValidAccessToken(account);

  const boundary = "nextview360-drive-upload";
  const metadata = JSON.stringify({ name: fileName, parents: [folderId] });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/pdf\r\n` +
    `Content-Transfer-Encoding: base64\r\n\r\n` +
    `${pdfBuffer.toString("base64")}\r\n` +
    `--${boundary}--`;

  const res = await fetch(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,webViewLink`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw new Error(`Google Drev-fejl ved upload (${res.status}): ${await res.text()}`);
  return res.json();
}

/** Whether a file with one of these names is already in the folder (so a copy isn't made twice). */
export async function driveFileExists(account: EmailAccount, folderId: string, names: string[]): Promise<boolean> {
  const accessToken = await getValidAccessToken(account);
  const quote = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const query = `'${quote(folderId)}' in parents and trashed=false and (${names.map((n) => `name='${quote(n)}'`).join(" or ")})`;
  const res = await fetch(`${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Google Drev-fejl ved søgning (${res.status})`);
  return ((await res.json()) as { files: unknown[] }).files.length > 0;
}
