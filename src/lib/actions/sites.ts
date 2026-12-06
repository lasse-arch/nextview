"use server";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { renderer } from "@/lib/sites/renderer";

/*
 * The Website-builder's actions: a new site, a new version of a site's
 * content (every save is a version: who, why, when), and site #0 -
 * nextview360.dk - brought in from the engine's own content file. Content is
 * checked against the engine's contract before it is saved, because it may
 * come from an AI or a customer. Admins only.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; issues?: { path: string; message: string }[] };
const SLUG = /^[a-z0-9-]{2,40}$/;

async function nextNumber(siteId: string): Promise<number> {
  const last = await prisma.siteVersion.findFirst({ where: { siteId }, orderBy: { number: "desc" }, select: { number: true } });
  return (last?.number ?? 0) + 1;
}

async function saveChecked(siteId: string, raw: unknown, note: string | null, who: string): Promise<Result<{ number: number }>> {
  const r = await renderer();
  const checked = r.check(raw);
  if (!checked.ok) return { ok: false, error: "Indholdet passer ikke til kontrakten.", issues: checked.issues.slice(0, 30) };
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = await nextNumber(siteId);
    try {
      await prisma.siteVersion.create({ data: { siteId, number, content: checked.site as Prisma.InputJsonValue, note: note?.slice(0, 300) || null, createdByName: who } });
      await prisma.site.update({ where: { id: siteId }, data: { name: checked.site.business.name.slice(0, 120) } });
      return { ok: true, number };
    } catch (err) {
      // Two saves at the same moment: the other got the number - take the next.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  return { ok: false, error: "Kunne ikke gemme - prøv igen." };
}

/** Saves the editor's content as the site's next version. */
export async function saveSiteVersion(siteId: string, json: string, note: string): Promise<Result<{ number: number }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (typeof json !== "string" || json.length > 2_000_000) return { ok: false, error: "Indholdet er for stort." };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    return { ok: false, error: `Ikke gyldig JSON: ${err instanceof Error ? err.message : "ukendt fejl"}` };
  }
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true } });
  if (!site) return { ok: false, error: "Hjemmesiden findes ikke." };
  const res = await saveChecked(site.id, raw, typeof note === "string" ? note.trim() : null, user.name);
  if (res.ok) revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return res;
}

/** An older version back as the newest - nothing is lost, the versions in between stay. */
export async function restoreSiteVersion(siteId: string, number: number): Promise<Result<{ number: number }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const old = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId, number: Number(number) } }, select: { content: true } });
  if (!old) return { ok: false, error: "Versionen findes ikke." };
  const res = await saveChecked(siteId, old.content, `Gendannet fra version ${number}`, user.name);
  if (res.ok) revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return res;
}

/**
 * A new site for a customer: their name and domain on a front page with one
 * heading - the design studio and nextviewAI fill it in. Nothing made up.
 */
export async function createSite(input: { name: string; slug: string; domain: string; dealId?: string | null }): Promise<Result<{ id: string }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const name = String(input.name ?? "").trim().slice(0, 120);
  const slug = String(input.slug ?? "").trim().toLowerCase();
  const domain = String(input.domain ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  if (!name) return { ok: false, error: "Skriv kundens navn." };
  if (!SLUG.test(slug)) return { ok: false, error: "Kort navn: 2-40 små bogstaver, tal og bindestreger." };
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return { ok: false, error: "Skriv domænet, fx advokat-hansen.dk." };
  if (await prisma.site.findUnique({ where: { slug }, select: { id: true } })) return { ok: false, error: "Det korte navn er taget." };
  const dealId = input.dealId ? String(input.dealId) : null;
  if (dealId && !(await prisma.deal.findUnique({ where: { id: dealId }, select: { id: true } }))) return { ok: false, error: "Kunden findes ikke." };
  const site = await prisma.site.create({ data: { slug, name, dealId, createdById: user.id } });
  const res = await saveChecked(
    site.id,
    {
      id: slug,
      domain,
      business: { name, about: name },
      // A plain starting point, not a design: the design studio makes the real directions.
      themes: {
        start: {
          name: "Start",
          note: "Neutralt udgangspunkt, indtil designet er lavet.",
          colors: { background: "#ffffff", surface: "#ffffff", ink: "#1d1d1f", muted: "#4a4a4f", accent: "#1d1d1f", soft: "#f5f5f7", dark: "#1d1d1f" },
          fonts: { heading: "Inter", body: "Inter" },
          radius: {},
        },
      },
      theme: "start",
      pages: [{ slug: "", title: name, description: name, blocks: [{ type: "hero", variant: "minimal", title: name }] }],
    },
    "Oprettet",
    user.name
  );
  if (!res.ok) {
    await prisma.site.delete({ where: { id: site.id } });
    return res;
  }
  revalidatePath("/arpo/hjemmesider");
  return { ok: true, id: site.id };
}

/** Site #0: nextview360.dk from the engine's content file (site-engine/sites/nextview360.json), as its first version. */
export async function bringInOwnSite(): Promise<Result<{ id: string }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const existing = await prisma.site.findUnique({ where: { slug: "nextview360" }, select: { id: true } });
  if (existing) return { ok: true, id: existing.id };
  const raw = JSON.parse(await readFile(path.join(process.cwd(), "site-engine", "sites", "nextview360.json"), "utf8"));
  const site = await prisma.site.create({ data: { slug: "nextview360", name: "Nextview360", createdById: user.id } });
  const res = await saveChecked(site.id, raw, "Hentet fra motorens indholdsfil", user.name);
  if (!res.ok) {
    await prisma.site.delete({ where: { id: site.id } });
    return res;
  }
  revalidatePath("/arpo/hjemmesider");
  return { ok: true, id: site.id };
}
