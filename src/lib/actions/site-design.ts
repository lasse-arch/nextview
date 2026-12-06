"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { ANSWER_DAYS, briefGaps, briefRows, type RoundKind } from "@/lib/sites/design";
import { newDesignToken } from "@/lib/sites/design-db";
import { checkPruned } from "@/lib/sites/preview";
import { strategyOf } from "@/lib/sites/strategy";
import type { SiteContent } from "@/lib/sites/content";

/*
 * The team's side of Designudkast (Design stage): sending a round to the
 * customer (a copy of the brief or the site as it is saved now), the secret
 * link on and off, and marking the customer's notes. Admins only, like the
 * rest of the Website-builder. The customer's answer is in site-design-answer.ts.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const KINDS: RoundKind[] = ["brief", "retninger", "udkast"];

export async function sendDesignRound(siteId: string, input: { kind: RoundKind; directions: string[]; message: string }): Promise<Result<{ number: number }>> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Log ind igen." };
  if (!KINDS.includes(input.kind)) return { ok: false, error: "Ukendt slags runde." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, dealId: true, strategy: true, draft: true, designToken: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  const content = (site?.draft ?? site?.versions[0]?.content) as unknown as SiteContent | undefined;
  if (!site || !content) return { ok: false, error: "Ukendt hjemmeside." };
  if (!site.dealId) return { ok: false, error: "Hjemmesiden er ikke koblet til en kunde." };
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 2000) : "";
  const directions = Array.isArray(input.directions) ? [...new Set(input.directions.filter((k): k is string => typeof k === "string" && Boolean(content.themes?.[k])))] : [];

  let brief = null;
  if (input.kind === "brief") {
    const s = strategyOf(site.strategy);
    const gaps = briefGaps(s);
    if (gaps.length) return { ok: false, error: `Briefen mangler ${gaps.join(", ")}.` };
    brief = briefRows(s, content);
  } else {
    if (input.kind === "retninger" && (directions.length < 2 || directions.length > 3)) return { ok: false, error: "Vælg to eller tre retninger." };
    if (input.kind === "udkast" && directions.length !== 1) return { ok: false, error: "Vælg den retning, udkastet er i." };
    // The customer must see the site, not a list of what's wrong with it.
    const checked = await checkPruned(content);
    if (!checked.ok) return { ok: false, error: `Siden kan ikke vises endnu: ${checked.issues[0]?.path}: ${checked.issues[0]?.message}` };
  }

  const last = await prisma.siteDesignRound.findFirst({ where: { siteId }, orderBy: { number: "desc" }, select: { number: true } });
  const number = (last?.number ?? 0) + 1;
  await prisma.siteDesignRound.create({
    data: {
      siteId,
      number,
      kind: input.kind,
      message: message || null,
      brief: brief ?? undefined,
      content: input.kind === "brief" ? undefined : (content as object),
      directions: input.kind === "brief" ? [] : directions,
      sentByName: user.name,
      deadline: new Date(Date.now() + ANSWER_DAYS * 86_400_000),
    },
  });
  // The first round opens the link.
  if (!site.designToken) await prisma.site.update({ where: { id: siteId }, data: { designToken: newDesignToken() } });
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true, number };
}

/** A round nobody has answered can be taken back while it is the newest. */
export async function deleteDesignRound(siteId: string, number: number): Promise<Result> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  const last = await prisma.siteDesignRound.findFirst({ where: { siteId }, orderBy: { number: "desc" }, select: { id: true, number: true, answer: true } });
  if (!last || last.number !== number || last.answer) return { ok: false, error: "Kun den nyeste runde, som kunden ikke har svaret på, kan tages tilbage." };
  await prisma.siteDesignRound.delete({ where: { id: last.id } });
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true };
}

/** The secret link: on (a new one when asked), or off - an old link stops working at once. */
export async function setDesignLink(siteId: string, to: "on" | "new" | "off"): Promise<Result<{ token: string | null }>> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { designToken: true } });
  if (!site) return { ok: false, error: "Ukendt hjemmeside." };
  const token = to === "off" ? null : to === "new" || !site.designToken ? newDesignToken() : site.designToken;
  await prisma.site.update({ where: { id: siteId }, data: { designToken: token } });
  revalidatePath(`/arpo/hjemmesider/${siteId}`);
  return { ok: true, token };
}

export async function setDesignNoteStatus(noteId: string, status: "ny" | "rettet" | "ikke"): Promise<Result> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Log ind igen." };
  if (!["ny", "rettet", "ikke"].includes(status)) return { ok: false, error: "Ukendt status." };
  const note = await prisma.siteDesignNote.update({ where: { id: noteId }, data: { status }, select: { siteId: true } }).catch(() => null);
  if (!note) return { ok: false, error: "Noten findes ikke." };
  revalidatePath(`/arpo/hjemmesider/${note.siteId}`);
  return { ok: true };
}
