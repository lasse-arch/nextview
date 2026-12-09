import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { guardSiteAdmin } from "@/lib/sites/access";

/**
 * A film for a website (the hero's film, a video block), uploaded straight from
 * the Website-builder to Vercel Blob - a film is too big to go through a server
 * function. Only the Website-builder's admins get an upload token, only for
 * .mp4, at most 200 MB, and only under sites/.
 */
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!(await guardSiteAdmin())) throw new Error("Du har ikke adgang til at uploade.");
        if (!/^sites\/[a-z0-9-]{2,60}\/[A-Za-z0-9._-]{1,120}\.mp4$/.test(pathname)) throw new Error("Filmen skal være en .mp4-fil.");
        return { allowedContentTypes: ["video/mp4"], maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
