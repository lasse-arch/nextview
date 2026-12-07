import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { ringBell } from "@/lib/team-notifications";
import { guardReview } from "@/lib/sites/review-db";
import { shootSpot } from "@/lib/sites/review-shot";
import { pageTexts, plain } from "@/lib/sites/review";
import type { SiteContent } from "@/lib/sites/content";

export const runtime = "nodejs";
export const maxDuration = 60;

/*
 * POST: the customer's feedback in a review before launch (/gennemsyn/<key>) -
 * a note at a spot, or a text they corrected. The key is checked on every
 * call (lib/sites/review-db.ts), always against the newest review; the page,
 * block and text must be in the version they are looking at; the input is
 * kept small, and there are limits per address and per site. A picture of the
 * spot is taken afterwards on our side (lib/sites/review-shot.ts). The
 * feedback goes to the team's "Kundens gennemsyn" and rings the bell.
 */

const PER_HOUR = 120;
const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, n) : null);

export async function POST(request: Request) {
  if (tooManyFrom(request, "site-feedback", 20)) return NextResponse.json({ error: "Du har skrevet meget lige nu. Prøv igen om lidt." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const access = body ? await guardReview(body.key) : null;
  if (!body || !access) return NextResponse.json({ error: "Linket virker ikke længere." }, { status: 404 });
  const review = await prisma.siteReview.findFirst({ where: { siteId: access.site.id }, orderBy: { createdAt: "desc" }, select: { id: true, version: true, approvedAt: true } });
  if (!review || review.version !== body.version) return NextResponse.json({ error: "Der er kommet en nyere udgave. Opdatér siden." }, { status: 409 });
  if (review.approvedAt) return NextResponse.json({ error: "Hjemmesiden er godkendt. Skriv til os, hvis der er mere." }, { status: 409 });
  const v = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: access.site.id, number: review.version } }, select: { content: true } });
  const content = v?.content as unknown as SiteContent | undefined;
  const page = typeof body.page === "string" ? content?.pages.find((p) => p.slug === body.page) : undefined;
  if (!content || !page) return NextResponse.json({ error: "Siden findes ikke." }, { status: 404 });

  const kind = body.kind === "tekst" ? "tekst" : "note";
  const device = body.device === "mobil" ? "mobil" : "computer";
  const block = Number.isInteger(body.block) && (body.block as number) >= 0 && (body.block as number) < page.blocks.length ? (body.block as number) : null;
  const text = typeof body.text === "string" ? body.text.trim().slice(0, kind === "tekst" ? 6000 : 2000) : "";
  let oldText: string | null = null;
  let field: string | null = null;
  if (kind === "tekst") {
    oldText = typeof body.oldText === "string" ? body.oldText.trim().slice(0, 6000) : "";
    if (!oldText) return NextResponse.json({ error: "Teksten mangler." }, { status: 400 });
    if (plain(oldText) === plain(text)) return NextResponse.json({ error: "Teksten er ikke ændret." }, { status: 400 });
    // From the list of texts: the field must be one of the page's, holding exactly that text.
    if (typeof body.field === "string" && block != null) {
      const t = pageTexts(content, page.slug).find((x) => x.block === block && x.field === body.field);
      if (!t || plain(t.value) !== plain(oldText)) return NextResponse.json({ error: "Teksten er ændret siden. Opdatér siden." }, { status: 409 });
      field = t.field;
    }
  } else if (!text) return NextResponse.json({ error: "Skriv, hvad der skal ændres." }, { status: 400 });

  const recent = await prisma.siteFeedback.count({ where: { siteId: access.site.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= PER_HOUR) return NextResponse.json({ error: "Der er skrevet meget lige nu. Prøv igen om lidt." }, { status: 429 });

  const fb = await prisma.siteFeedback.create({
    data: {
      siteId: access.site.id,
      reviewId: review.id,
      page: page.slug,
      device,
      kind,
      block,
      field,
      spot: str(body.spot, 160),
      text,
      oldText,
      // From a login: their own name, not one they typed.
      author: access.via === "login" ? access.who : str(body.author, 80),
      authorId: access.accountId,
    },
    select: { id: true, author: true },
  });
  // The picture of the spot, after the answer: the customer doesn't wait for it.
  after(async () => {
    const jpeg = await shootSpot(access.site.slug, content, page.slug, block, device);
    if (jpeg) await prisma.siteFeedback.update({ where: { id: fb.id }, data: { image: new Uint8Array(jpeg) } }).catch(() => {});
  });
  const what = kind === "tekst" ? `retter "${plain(oldText ?? "").slice(0, 60)}"` : text;
  await ringBell({ kind: "feedback", title: `Gennemsyn af ${access.site.name}`, text: `${fb.author ? `${fb.author}: ` : ""}${what}`, href: `/arpo/hjemmesider/${access.site.id}?fane=gennemsyn` });
  return NextResponse.json({ ok: true, id: fb.id });
}
