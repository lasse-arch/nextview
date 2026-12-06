import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { tooManyFrom } from "@/lib/ip-limit";
import { ringBell } from "@/lib/team-notifications";
import { guardDesign } from "@/lib/sites/design-db";

/*
 * POST: a note on a design round, from the secret link or the customer's own
 * login (/udkast/<key>) - the key is checked on every call (lib/sites/design-db.ts),
 * the input kept small, and there are limits per address and per site. The
 * notes go to the team's Design stage and ring the bell.
 */

const PER_HOUR = 60;
const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, n) : null);

export async function POST(request: Request) {
  if (tooManyFrom(request, "design-note", 10)) return NextResponse.json({ error: "Du har skrevet meget lige nu. Prøv igen om lidt." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const access = body ? await guardDesign(body.key) : null;
  if (!body || !access) return NextResponse.json({ error: "Linket virker ikke længere." }, { status: 404 });
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 2000) : "";
  if (!text) return NextResponse.json({ error: "Skriv, hvad du har set." }, { status: 400 });
  const round = Number.isInteger(body.round) ? await prisma.siteDesignRound.findUnique({ where: { siteId_number: { siteId: access.site.id, number: body.round as number } }, select: { id: true, directions: true } }) : null;
  if (!round) return NextResponse.json({ error: "Runden findes ikke." }, { status: 404 });
  const recent = await prisma.siteDesignNote.count({ where: { siteId: access.site.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
  if (recent >= PER_HOUR) return NextResponse.json({ error: "Der er skrevet meget lige nu. Prøv igen om lidt." }, { status: 429 });
  const direction = typeof body.direction === "string" && round.directions.includes(body.direction) ? body.direction : null;
  const page = str(body.page, 200);
  const note = await prisma.siteDesignNote.create({
    data: {
      siteId: access.site.id,
      roundId: round.id,
      direction,
      page: page && /^\/[A-Za-z0-9\-/]*$/.test(page) ? page : null,
      spot: str(body.spot, 160),
      text,
      // From a login: their own name, not one they typed.
      author: access.via === "login" ? access.who : str(body.author, 80),
    },
  });
  await ringBell({ kind: "feedback", title: `Designnote på ${access.site.name}`, text: `${note.author ? `${note.author}: ` : ""}${text}`, href: `/arpo/hjemmesider/${access.site.id}?fane=design` });
  return NextResponse.json({ ok: true, id: note.id });
}
