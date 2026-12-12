import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ipOf, tooManyFrom } from "@/lib/ip-limit";
import { checkHuman, HUMAN_CHECK_ERROR } from "@/lib/turnstile";
import { sealLeadText } from "@/lib/sites/lead-crypt";
import { webLeadIntoArpo } from "@/lib/sites/web-leads";
import { noticeCustomerOfLead } from "@/lib/sites/lead-notice";
import { isLeadRole, leadSourceOf } from "@/lib/sites/leads";
import { allowedOrigin, corsHeaders, siteOrigins } from "@/lib/sites/origins";

export const runtime = "nodejs";

/** Messages a site may receive a day - far above a real site, low enough that a script can't fill the list. */
const PER_DAY = 200;

/*
 * The forms on a published site post here (the engine's Contact and Signup
 * blocks). Public by necessity, so: only from the site's own addresses
 * (CORS), a limit per address and per site, a hidden "website" field for
 * bots, Turnstile's human check when it is set up (lib/turnstile.ts), every field cut to size. The message is kept with the site
 * (SiteLead) for Arpo's Website-builder; on our own site it also becomes a
 * lead in Arpo (lib/sites/web-leads.ts).
 */
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function OPTIONS(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await siteOrigins((await params).id);
  const origin = site && allowedOrigin(request.headers.get("origin"), site.origins);
  return origin ? new Response(null, { status: 204, headers: corsHeaders(origin) }) : new Response(null, { status: 403 });
}

/** The wished days ("YYYY-MM-DD", today to a year ahead, at most 3) and times of day (at most 4, short). */
function visitWishesOf(days: unknown, times: unknown) {
  const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((x): x is string => typeof x === "string");
  const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const last = new Date(Date.now() + 366 * 86_400_000).toISOString().slice(0, 10);
  const d = [...new Set(list(days).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && x >= today && x <= last))].sort().slice(0, 3);
  const t = [...new Set(list(times).map((x) => text(x, 30)).filter(Boolean))].slice(0, 4);
  return { days: d, times: t };
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await siteOrigins((await params).id);
  const origin = site && allowedOrigin(request.headers.get("origin"), site.origins);
  if (!site || !origin) return NextResponse.json({ error: "Ukendt side." }, { status: 403 });
  const headers = corsHeaders(origin);
  if (tooManyFrom(request, "site-form", 5)) return NextResponse.json({ error: "Du har sendt flere beskeder lige nu. Prøv igen om lidt." }, { status: 429, headers });

  const raw = await request.text();
  if (raw.length > 20_000) return NextResponse.json({ error: "Beskeden er for lang." }, { status: 413, headers });
  let data: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(raw);
    data = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    data = null;
  }
  if (!data) return NextResponse.json({ error: "Ugyldig besked." }, { status: 400, headers });
  if (text(data.website, 200)) return NextResponse.json({ ok: true }, { headers });

  const name = text(data.navn, 120);
  // "Bliv ringet op" (an ad's landing page) asks for name and phone only; every other form for an e-mail.
  const callback = data.slags === "ring";
  // "Skriv kort" (nextview360.dk's Kontakt os): a name, a line and a phone number or an e-mail - one of the two is enough.
  const short = data.slags === "kort";
  const email = callback ? "" : text(data.email, 200);
  const phone = text(data.telefon, 40);
  const digits = phone.replace(/\D/g, "");
  const phoneOk = /^\+?[\d\s().-]{8,40}$/.test(phone) && digits.length >= 8 && digits.length <= 15;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (callback) {
    if (!name || !phoneOk) return NextResponse.json({ error: "Skriv dit navn og dit telefonnummer." }, { status: 400, headers });
  } else if (short) {
    if (!name || !(emailOk || (!email && phoneOk))) return NextResponse.json({ error: "Skriv dit navn og et telefonnummer eller en e-mail." }, { status: 400, headers });
  } else if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Skriv dit navn og en gyldig e-mail." }, { status: 400, headers });
  const human = await checkHuman(data.cf, ipOf(request));
  if (human === "missing" || human === "failed") return NextResponse.json({ error: HUMAN_CHECK_ERROR }, { status: 400, headers });
  const since = new Date(Date.now() - 86_400_000);
  if ((await prisma.siteLead.count({ where: { siteId: site.id, createdAt: { gte: since } } })) >= PER_DAY) return NextResponse.json({ error: "Beskeden kunne ikke sendes lige nu. Ring eller skriv i stedet." }, { status: 429, headers });

  const page = text(data.side, 300);
  // Where the visit came from (Mini-CRM): the browser's word for it, so checked and cut to size - the channel is worked out here.
  const source = leadSourceOf(data.kilde);
  const lead = await prisma.siteLead.create({
    data: {
      siteId: site.id,
      name,
      email,
      phone: phone || null,
      company: text(data.firma, 160) || null,
      // A quiz on the page gives its result's name (site.ts), shown in the form before it's sent.
      interest: [text(data.interesse, 120), text(data.quiz, 100) && `Quiz: ${text(data.quiz, 100)}`].filter(Boolean).join(", ").slice(0, 240) || null,
      message: sealLeadText(text(data.besked, 5000) || null),
      page: page.startsWith("/") && !page.startsWith("//") ? page : null,
      ...source,
      // The extra questions a form can ask (an efterskole's: which line, which school year, who is writing).
      line: text(data.linje, 80) || null,
      schoolYear: text(data.skoleaar, 20) || null,
      role: isLeadRole(data.rolle) ? data.rolle : null,
      // Ønsk et besøg: the days and times the family wishes (checked: real days from today up to a year ahead).
      ...(data.slags === "besoeg" ? { kind: "besoeg", visitWishes: visitWishesOf(data.dag, data.tid) } : callback ? { kind: "ring" } : {}),
    },
    select: { id: true },
  });
  // Our own site: the message becomes a lead in Arpo (Leadindbakken, the bell, a mail to the admins). Never fails the form.
  await webLeadIntoArpo(lead.id);
  // The customer's people get a short mail (when the team has switched it on). Never fails the form.
  await noticeCustomerOfLead(site.id, data.slags === "besoeg" ? "besoeg" : null);
  return NextResponse.json({ ok: true }, { headers });
}
