"use server";

import { prisma } from "@/lib/db";
import { requireEditableSite } from "@/lib/sites/site-edit-db";
import { checkChanges, MAX_EDIT_NOTE } from "@/lib/sites/site-edit";

/*
 * The customer sends their corrections from "Ret hjemmesiden" in /kunde (lib/sites/site-edit.ts). Only a customer
 * login with the "edit" role on the site's own deal; every change is checked against the published site again here.
 * Nothing goes out by itself: the team sees it in the Website-builder, puts it in the draft and publishes.
 */

type Result = { ok: true; count: number } | { ok: false; error: string };

/** Sent corrections waiting for us, per site - more must wait until we have looked at them. */
const MAX_OPEN = 10;
/** Per login a day, across sites. */
const PER_DAY = 20;

export async function submitSiteEdit(siteId: string, changes: unknown, note: unknown): Promise<Result> {
  const at = await requireEditableSite(siteId);
  if (!at) return { ok: false, error: "Hjemmesiden findes ikke." };
  const ids = (Array.isArray(changes) ? changes : [])
    .map((c) => (c && typeof c === "object" && typeof (c as { text?: unknown }).text === "string" ? /^\/site\/u\/([a-z0-9]{20,32})\.webp$/.exec((c as { text: string }).text)?.[1] : null))
    .filter((x): x is string => Boolean(x))
    .slice(0, 60);
  const own = new Set(ids.length ? (await prisma.siteFile.findMany({ where: { siteId: at.site.id, id: { in: ids }, contentType: { not: "application/pdf" } }, select: { id: true } })).map((f) => f.id) : []);
  const list = checkChanges(at.content, changes, (src) => own.has(/^\/site\/u\/([a-z0-9]{20,32})\.webp$/.exec(src)?.[1] ?? ""));
  const message = typeof note === "string" ? note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, MAX_EDIT_NOTE) : "";
  if (!list.length && !message) return { ok: false, error: "Der er ingen rettelser at sende." };
  const [open, today] = await Promise.all([
    prisma.siteEdit.count({ where: { siteId: at.site.id, status: "ny" } }),
    prisma.siteEdit.count({ where: { accountId: at.customer.id, createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
  ]);
  if (open >= MAX_OPEN) return { ok: false, error: "Der ligger allerede mange rettelser, som vi ikke har set endnu. Vent til vi har kigget på dem." };
  if (today >= PER_DAY) return { ok: false, error: "Det er mange rettelser på et døgn. Prøv igen i morgen, eller skriv til os." };
  await prisma.siteEdit.create({ data: { siteId: at.site.id, accountId: at.customer.id, author: at.customer.name || at.customer.email, version: at.site.liveVersion, changes: list, note: message || null } });
  return { ok: true, count: list.length };
}
