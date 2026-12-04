import { cronAuthorized } from "@/lib/cron-auth";
import { NextResponse, type NextRequest } from "next/server";
import { copyFilesOffsite } from "@/lib/offsite-files";
import { archiveMissingContracts } from "@/lib/contract-archive";
import { setInternalState } from "@/lib/integration-settings";

/*
 * Every 3 hours: signed contracts still missing a copy in Drev / R2
 * (lib/contract-archive.ts), then the tours' files to R2 (lib/offsite-files.ts).
 * At most ~4 minutes in all; what's left is taken on the next run.
 */
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const contracts = await archiveMissingContracts(60_000);
  await setInternalState("CONTRACTS_ARCHIVE", JSON.stringify(contracts));
  const files = await copyFilesOffsite(170_000);
  const failed = Boolean(contracts.error || files?.error);
  return NextResponse.json({ contracts, files: files ?? "R2 eller Vercel Blob er ikke sat op" }, { status: failed ? 500 : 200 });
}
