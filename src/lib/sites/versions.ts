import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { checkPruned } from "@/lib/sites/preview";
import { OWN_SITE_SLUG, ownFileNote, ownSiteFile } from "@/lib/sites/own-site";
import { keepTeamMedia, OWN_PATCHES, ownPatchNote } from "@/lib/sites/own-patch";

/*
 * Saving a site's content as its next version (checked against the engine's contract first), and laying a change
 * from development on top of nextview360.dk's content. Who may do it is checked by the caller (guardSiteAdmin).
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; issues?: { path: string; message: string }[] };

export async function nextNumber(siteId: string): Promise<number> {
  const last = await prisma.siteVersion.findFirst({ where: { siteId }, orderBy: { number: "desc" }, select: { number: true } });
  return (last?.number ?? 0) + 1;
}

export async function saveChecked(siteId: string, raw: unknown, note: string | null, who: string): Promise<Result<{ number: number }>> {
  const checked = await checkPruned(raw);
  if (!checked.ok) return { ok: false, error: "Indholdet passer ikke til kontrakten.", issues: checked.issues.slice(0, 30) };
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = await nextNumber(siteId);
    try {
      await prisma.siteVersion.create({ data: { siteId, number, content: checked.site as Prisma.InputJsonValue, note: note?.slice(0, 300) || null, createdByName: who } });
      // The draft has become this version - the work goes on from it.
      await prisma.site.update({ where: { id: siteId }, data: { name: checked.site.business.name.slice(0, 120), draft: Prisma.DbNull, draftAt: null, draftByName: null } });
      return { ok: true, number };
    } catch (err) {
      // Two saves at the same moment: the other got the number - take the next.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  return { ok: false, error: "Kunne ikke gemme - prøv igen." };
}

/**
 * Site #0 only: a change from development (lib/sites/own-patch.ts) laid on top of the content as it is now - the
 * draft if there is one, else the newest version - and saved as the next version, so the team's own edits stay. The
 * note also marks the engine's content file as brought in, so "Hent den ind" (which would replace everything) isn't
 * offered for the same file. Once per tag.
 */
export async function layOwnPatch(siteId: string, tag: string, who: string): Promise<Result<{ number: number }>> {
  const patch = OWN_PATCHES.find((p) => p.tag === tag);
  if (!patch) return { ok: false, error: "Rettelsen findes ikke." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { slug: true, draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!site || site.slug !== OWN_SITE_SLUG) return { ok: false, error: "Kun for nextview360.dk." };
  const done = await prisma.siteVersion.findFirst({ where: { siteId, note: { startsWith: ownPatchNote(tag) } }, select: { number: true } });
  if (done) return { ok: true, number: done.number };
  const now = site.draft ?? site.versions[0]?.content;
  if (!now || typeof now !== "object" || Array.isArray(now)) return { ok: false, error: "Siden har intet indhold." };
  const file = await ownSiteFile();
  const note = `${ownPatchNote(tag)}${file ? ` - ${ownFileNote(file.tag)}` : ""}`;
  const after = patch.apply(now as Record<string, unknown>);
  // The team's own pictures and films stay where they put them, whatever the patch sets.
  const kept = keepTeamMedia(now as Record<string, unknown>, after);
  return saveChecked(siteId, after, kept ? `${note} - ${kept} af jeres egne billeder/film beholdt` : note, who);
}
