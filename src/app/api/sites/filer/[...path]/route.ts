import { guardSitePreview } from "@/lib/sites/access";
import { engineFile } from "@/lib/sites/renderer";

export const runtime = "nodejs";

/** GET: the engine's own stylesheet, scripts and fonts for the Website-builder's preview. Admins and sellers (read-only); nothing outside those files. */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await guardSitePreview())) return new Response(null, { status: 401 });
  const file = await engineFile((await params).path.join("/"));
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.body), { headers: { "content-type": file.type, "cache-control": "private, max-age=3600" } });
}
