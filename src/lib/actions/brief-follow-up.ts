"use server";

import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { asFollowUp, cleanSources, followUpsOf, writeFollowUp, type FollowUp } from "@/lib/brief-follow-up";

/*
 * "Spørg videre" on a meeting brief or a call card (lib/brief-follow-up.ts). The team only (requireUser). A meeting
 * brief is open to the whole team, like the brief itself; a call card only to the one who made it, or an admin -
 * the same as opening the card. At most 30 questions an hour per person.
 */

const PER_HOUR = 30;

type Kind = "meeting" | "call";

/** The brief, if this person may see it. */
async function briefFor(user: { id: string; role: string }, kind: Kind, id: string): Promise<{ title: string; body: string; sources: unknown } | null> {
  if (kind === "meeting") {
    const b = await prisma.meetingBrief.findUnique({ where: { id }, select: { title: true, body: true, sources: true } });
    return b;
  }
  const c = await prisma.callBrief.findUnique({ where: { id }, select: { site: true, body: true, sources: true, userId: true } });
  if (!c || (user.role !== "ADMIN" && c.userId !== user.id)) return null;
  return { title: c.site, body: c.body, sources: c.sources };
}

export async function listFollowUps(kind: Kind, briefId: string): Promise<FollowUp[]> {
  const user = await requireUser();
  if (kind !== "meeting" && kind !== "call") return [];
  if (!(await briefFor(user, kind, String(briefId)))) return [];
  return followUpsOf(kind, String(briefId));
}

export async function askFollowUp(kind: Kind, briefId: string, rawQuestion: string): Promise<{ ok: true; followUp: FollowUp } | { ok: false; error: string }> {
  const user = await requireUser();
  if (kind !== "meeting" && kind !== "call") return { ok: false, error: "Ukendt forberedelse." };
  const question = typeof rawQuestion === "string" ? rawQuestion.trim().slice(0, 600) : "";
  if (question.length < 3) return { ok: false, error: "Skriv et spørgsmål." };
  const brief = await briefFor(user, kind, String(briefId));
  if (!brief) return { ok: false, error: "Forberedelsen findes ikke." };
  const recent = await prisma.tourAiUsage.count({ where: { kind: "opfoelgning", userName: user.name, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= PER_HOUR) return { ok: false, error: "Du har spurgt meget den sidste time - prøv igen om lidt." };
  const earlier = (await followUpsOf(kind, String(briefId))).slice(-8);
  const r = await writeFollowUp(user, { title: brief.title, body: brief.body, sources: cleanSources(brief.sources) }, earlier, question);
  if (!r.ok) return r;
  const row = await prisma.briefFollowUp.create({ data: { briefKind: kind, briefId: String(briefId), question, answer: r.body.slice(0, 20_000), sources: r.sources, createdById: user.id, createdByName: user.name } });
  return { ok: true, followUp: asFollowUp(row) };
}
