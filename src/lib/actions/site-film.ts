"use server";

import { guardSiteAdmin } from "@/lib/sites/access";

/** Whether films can be uploaded in the Website-builder (they go to Vercel Blob, which needs BLOB_READ_WRITE_TOKEN). */
export async function filmUploadReady(): Promise<boolean> {
  if (!(await guardSiteAdmin())) return false;
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}
