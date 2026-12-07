"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { ringBell } from "@/lib/team-notifications";
import { guardReview } from "@/lib/sites/review-db";
import type { SiteContent } from "@/lib/sites/content";

/*
 * The customer approving in a review before launch (/gennemsyn/kunde-<siteId>):
 * a page at a time, and at last the whole site - which unlocks the launch.
 * Only from the customer's own login (getCurrentCustomer, via guardReview),
 * only for a site on their own deals, only for the role that may approve -
 * never from the secret link - and only in the newest review.
 */

type Result = { ok: true } | { ok: false; error: string };

async function newest(key: string, version: number) {
  const access = await guardReview(key);
  if (!access || access.via !== "login") return { error: "Log ind på jeres kundeside for at godkende." } as const;
  if (!access.canApprove) return { error: "Din rolle kan ikke godkende - spørg en ejer hos jer." } as const;
  const review = await prisma.siteReview.findFirst({ where: { siteId: access.site.id }, orderBy: { createdAt: "desc" }, select: { id: true, version: true, pages: true, approvedAt: true } });
  if (!review || review.version !== version) return { error: "Der er kommet en nyere udgave. Opdatér siden." } as const;
  if (review.approvedAt) return { error: "Hjemmesiden er allerede godkendt." } as const;
  const v = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: access.site.id, number: version } }, select: { content: true } });
  const slugs = ((v?.content as unknown as SiteContent | undefined)?.pages ?? []).map((p) => p.slug);
  return { access, review, slugs };
}

export async function approveReviewPage(key: string, version: number, slug: string, on = true): Promise<Result> {
  const got = await newest(key, version);
  if ("error" in got) return { ok: false, error: got.error ?? "Det gik ikke." };
  const { access, review, slugs } = got;
  if (typeof slug !== "string" || !slugs.includes(slug)) return { ok: false, error: "Siden findes ikke." };
  const pages = { ...((review.pages as Record<string, unknown> | null) ?? {}) };
  if (on) pages[slug] = { by: access.who, at: new Date().toISOString() };
  else delete pages[slug];
  await prisma.siteReview.update({ where: { id: review.id }, data: { pages: pages as object } });
  revalidatePath(`/gennemsyn/${key}`);
  revalidatePath(`/arpo/hjemmesider/${access.site.id}`);
  return { ok: true };
}

export async function approveReviewSite(key: string, version: number): Promise<Result> {
  const got = await newest(key, version);
  if ("error" in got) return { ok: false, error: got.error ?? "Det gik ikke." };
  const { access, review, slugs } = got;
  const pages = (review.pages as Record<string, unknown> | null) ?? {};
  const missing = slugs.filter((s) => !pages[s]).length;
  if (missing) return { ok: false, error: `Godkend først de sidste ${missing === 1 ? "side" : `${missing} sider`}.` };
  // Only if still unapproved - two clicks at once give one approval.
  const done = await prisma.siteReview.updateMany({ where: { id: review.id, approvedAt: null }, data: { approvedAt: new Date(), approvedByName: access.who, approvedById: access.accountId } });
  if (!done.count) return { ok: false, error: "Hjemmesiden er allerede godkendt." };
  await ringBell({ kind: "approved", title: `${access.site.name}: kunden godkendte hjemmesiden`, text: `${access.who ?? "Kunden"} godkendte version ${version}. Lanceringen er låst op.`, href: `/arpo/hjemmesider/${access.site.id}?fane=gennemsyn` });
  revalidatePath(`/gennemsyn/${key}`);
  revalidatePath(`/arpo/hjemmesider/${access.site.id}`);
  return { ok: true };
}
