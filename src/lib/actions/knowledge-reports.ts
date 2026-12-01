"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { teamCan } from "@/lib/team-roles";
import { MAX_PDF, readReport } from "@/lib/knowledge-reports";
import { forgetKnowledgeCache } from "@/lib/sales-helper";

/*
 * Generator → Spørg → Rapporter (lib/knowledge-reports.ts). The team only (requireUser): anyone can add a report and
 * read the notes; only the one who added it, or an admin, can remove it. At most 10 reports read an hour per person.
 * A link is fetched through safeFetch (public addresses only); an upload must be a PDF of at most 25 MB.
 */

export type ReportRow = { id: string; title: string; publisher: string | null; year: number | null; topics: string | null; url: string | null; fileName: string | null; notes: string; createdByName: string | null; createdAt: string; mine: boolean };

const PER_HOUR = 10;

export async function listReports(): Promise<{ rows: ReportRow[]; admin: boolean }> {
  const user = await requireUser();
  const rows = await prisma.knowledgeReport.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return {
    admin: teamCan(user, "admin"),
    rows: rows.map((r) => ({ id: r.id, title: r.title, publisher: r.publisher, year: r.year, topics: r.topics, url: r.url, fileName: r.fileName, notes: r.notes, createdByName: r.createdByName, createdAt: r.createdAt.toISOString(), mine: r.createdById === user.id })),
  };
}

export async function addReport(f: FormData): Promise<{ ok: true; title: string; partial: boolean } | { ok: false; error: string }> {
  const user = await requireUser();
  const url = String(f.get("url") ?? "").trim().slice(0, 500);
  const file = f.get("pdf");
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (!url && !upload) return { ok: false, error: "Sæt et link ind, eller vælg en PDF." };
  if (upload && (upload.size > MAX_PDF || !/\.pdf$/i.test(upload.name))) return { ok: false, error: "Kun PDF-filer på højst 25 MB." };
  const recent = await prisma.tourAiUsage.count({ where: { kind: "rapport", userName: user.name, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= PER_HOUR) return { ok: false, error: "Du har tilføjet mange rapporter den sidste time - prøv igen om lidt." };
  let pdf: Buffer | undefined;
  if (upload) {
    pdf = Buffer.from(await upload.arrayBuffer());
    if (pdf.subarray(0, 5).toString() !== "%PDF-") return { ok: false, error: "Filen er ikke en PDF." };
  }
  const link = url ? (/^https?:\/\//i.test(url) ? url : `https://${url}`) : undefined;
  const r = await readReport(user, { url: pdf ? undefined : link, pdf });
  if (!r.ok) return r;
  await prisma.knowledgeReport.create({
    data: { ...r.report, url: link ?? null, fileName: upload ? upload.name.slice(0, 200) : null, createdById: user.id, createdByName: user.name },
  });
  forgetKnowledgeCache();
  revalidatePath("/arpo/generator");
  return { ok: true, title: r.report.title, partial: r.partial };
}

export async function deleteReport(id: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  const row = await prisma.knowledgeReport.findUnique({ where: { id: String(id) }, select: { createdById: true } });
  if (!row) return { ok: false, error: "Rapporten findes ikke længere." };
  if (row.createdById !== user.id && !teamCan(user, "admin")) return { ok: false, error: "Kun den, der tilføjede rapporten, eller en admin kan fjerne den." };
  await prisma.knowledgeReport.delete({ where: { id: String(id) } });
  forgetKnowledgeCache();
  revalidatePath("/arpo/generator");
  return { ok: true };
}
