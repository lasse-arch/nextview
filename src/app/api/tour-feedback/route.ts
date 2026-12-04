import { tourOfReviewToken } from "@/lib/review-tokens";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { storeTourFile } from "@/lib/tour-files";
import { ringBell } from "@/lib/team-notifications";
import { textSpots } from "@/app/arpo/tour-lab/tours/text-spots";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";

/** General feedback (not at a spot) is about one of these. */
const TOPICS = ["menu", "funktioner", "design", "andet"];
const TOPIC_NAMES: Record<string, string> = { menu: "menuen", funktioner: "funktionerne", design: "designet", andet: "andet" };

/*
 * Feedback from a tour's review link (/p/<token>) - open to anyone with the
 * link, so the token is checked on every call and the input is kept small.
 * GET lists what's been said (so reviewers see each other's), POST adds one.
 */

async function tourOf(token: unknown) {
  // Either review link may write notes (the notes-only one too).
  const hit = await tourOfReviewToken(token);
  return hit ? prisma.tour.findUnique({ where: { slug: hit.slug }, select: { slug: true, name: true, config: true } }) : null;
}

export async function GET(request: Request) {
  const tour = await tourOf(new URL(request.url).searchParams.get("token"));
  if (!tour) return NextResponse.json({ error: "Linket virker ikke længere." }, { status: 404 });
  // "Tekst-feedback": every text in the tour as it is saved now, with where it stands.
  if (new URL(request.url).searchParams.has("tekster")) return NextResponse.json(textSpots(tour.config as TourConfig));
  const rows = await prisma.tourFeedback.findMany({ where: { tourSlug: tour.slug }, orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json(rows.map((r) => ({ id: r.id, kind: r.kind, text: r.text, oldText: r.oldText, author: r.author, href: r.href, room: r.room, topic: r.topic, status: r.status, at: r.createdAt })));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const tour = await tourOf(body?.token);
  if (!tour || !body) return NextResponse.json({ error: "Linket virker ikke længere." }, { status: 404 });
  if (body.topic === "tekst") return textFeedback(tour, body);
  const text = String(body.text ?? "").trim().slice(0, 2000);
  if (!text) return NextResponse.json({ error: "Skriv hvad du har set." }, { status: 400 });
  // A flood guard: at most 60 notes an hour per tour.
  const recent = await prisma.tourFeedback.count({ where: { tourSlug: tour.slug, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= 60) return NextResponse.json({ error: "Der er sendt meget lige nu - prøv igen om lidt." }, { status: 429 });
  // General feedback (about the menu, the functions …) has no spot and no picture.
  const topic = typeof body.topic === "string" && TOPICS.includes(body.topic) ? body.topic : null;
  let image: string | null = null;
  const data = !topic && typeof body.image === "string" ? /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body.image) : null;
  if (data && data[1].length < 2_500_000) image = await storeTourFile(tour.slug, `feedback-${Date.now()}.jpg`, "image/jpeg", Buffer.from(data[1], "base64")).catch(() => null);
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const row = await prisma.tourFeedback.create({
    data: {
      tourSlug: tour.slug,
      kind: body.kind === "fejl" ? "fejl" : "forslag",
      text,
      author: str(body.author, 80),
      href: !topic && str(body.href, 500)?.startsWith("https://") ? str(body.href, 500) : null,
      ss: !topic && Number.isInteger(body.ss) ? (body.ss as number) : null,
      room: topic ? null : str(body.room, 120),
      topic,
      image,
      device: str(body.device, 120),
    },
  });
  const where = topic ? `om ${TOPIC_NAMES[topic]}` : row.room ? `ved ${row.room}` : null;
  await ringBell({
    kind: "feedback",
    title: `Feedback på ${tour.name}`,
    text: `${row.author ? `${row.author}: ` : ""}${where ? `(${where}) ` : ""}${text}`,
    href: `/arpo/tour-lab/${tour.slug}/rediger?fane=feedback`,
    tourSlug: tour.slug,
  });
  return NextResponse.json({ ok: true, id: row.id });
}

/** At most this many text corrections in one go, and per tour in an hour (a long tour has many texts). */
const MAX_TEXTS = 300;

/**
 * "Tekst-feedback": many corrections at once - each an old text and the new
 * one. Only texts that are in the tour as it is now are taken (anything else
 * is left out), and where each stands is worked out here, from the tour
 * itself - nothing about the place is taken from the visitor.
 */
async function textFeedback(tour: { slug: string; name: string; config: unknown }, body: Record<string, unknown>) {
  const items = Array.isArray(body.items) ? body.items.slice(0, MAX_TEXTS) : [];
  const spots = new Map(textSpots(tour.config as TourConfig).map((s) => [s.text, s]));
  const seen = new Set<string>();
  const rows: { old: string; text: string; where: string; href: string | null }[] = [];
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const old = String((it as Record<string, unknown>).old ?? "").trim();
    const text = String((it as Record<string, unknown>).text ?? "").trim().slice(0, 2000);
    const spot = spots.get(old);
    if (!spot || !text || text === old || seen.has(old)) continue;
    seen.add(old);
    rows.push({ old, text, where: [spot.group, spot.where].filter(Boolean).join(": ").slice(0, 120), href: spot.href?.slice(0, 500) ?? null });
  }
  if (!rows.length) return NextResponse.json({ error: "Skriv mindst én ny tekst." }, { status: 400 });
  const recent = await prisma.tourFeedback.count({ where: { tourSlug: tour.slug, topic: "tekst", createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent + rows.length > MAX_TEXTS) return NextResponse.json({ error: "Der er sendt meget lige nu - prøv igen om lidt." }, { status: 429 });
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const author = str(body.author, 80);
  const device = str(body.device, 120);
  await prisma.tourFeedback.createMany({
    data: rows.map((r) => ({ tourSlug: tour.slug, kind: "forslag", topic: "tekst", text: r.text, oldText: r.old, room: r.where, href: r.href, author, device })),
  });
  await ringBell({
    kind: "feedback",
    title: `Tekst-feedback på ${tour.name}`,
    text: `${author ? `${author}: ` : ""}${rows.length} ${rows.length === 1 ? "tekst" : "tekster"} rettet`,
    href: `/arpo/tour-lab/${tour.slug}/rediger?fane=feedback`,
    tourSlug: tour.slug,
  });
  return NextResponse.json({ ok: true, count: rows.length });
}
