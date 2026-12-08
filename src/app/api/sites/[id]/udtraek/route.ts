import { guardSiteAdmin } from "@/lib/sites/access";
import { exportSite } from "@/lib/sites/export";

export const runtime = "nodejs";
export const maxDuration = 120;

/** One export per site at a time, per server instance. */
const running = new Set<string>();

/*
 * GET ?version=N&astro=1 → the site as a ZIP (lib/sites/export.ts): the finished files, the content and, with
 * astro=1, the engine as an Astro project. Team admins only - the customer gets it from us.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await guardSiteAdmin())) return new Response("Kun admin.", { status: 401 });
  const { id } = await params;
  const url = new URL(request.url);
  const raw = url.searchParams.get("version");
  const version = raw ? Number(raw) : undefined;
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) return new Response("Ugyldig version.", { status: 400 });
  if (running.has(id)) return new Response("Siden hentes allerede. Vent et øjeblik.", { status: 429 });
  running.add(id);
  try {
    const out = await exportSite(id, { version, astro: url.searchParams.get("astro") === "1" });
    return new Response(new Uint8Array(out.file), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${out.filename}"`, "cache-control": "no-store", "x-content-type-options": "nosniff" },
    });
  } catch (err) {
    return new Response(err instanceof Error ? err.message : "Siden kunne ikke hentes.", { status: 400 });
  } finally {
    running.delete(id);
  }
}
