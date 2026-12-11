import "server-only";
import { elevenLabsKey } from "@/lib/elevenlabs";
import { prisma } from "@/lib/db";
import { backups, lastRestoreTest, offsiteStatus } from "@/lib/backup";
import { offsiteReady } from "@/lib/offsite-backup";
import { filesOffsiteStatus } from "@/lib/offsite-files";
import { isDineroConfigured, pingDinero } from "@/lib/dinero";
import { isDocuSealConfigured } from "@/lib/docuseal";
import { getInternalState, getSettingValue, isDineroTestMode } from "@/lib/integration-settings";
import { getValidAccessToken } from "@/lib/google-calendar";
import { WELCOME_MAIL_SENDER } from "@/lib/welcome-mail";
import { cloudflareReady, PAGES_PROJECT } from "@/lib/tour-publish";
import { smsReady } from "@/lib/sms";

/*
 * Health (Arpo → Virksomheden → Health): is everything Arpo depends on
 * working right now - a short, read-only check of each, with a time limit,
 * so one slow system can't hold the page up. Never shows a key or a
 * password, only whether it works.
 */

export type Status = "ok" | "warn" | "down" | "off";
export type Check = { name: string; status: Status; detail: string; ms?: number };
export type CheckGroup = { title: string; checks: Check[] };

const LIMIT_MS = 6000;

async function timed(name: string, run: () => Promise<Omit<Check, "name" | "ms">>): Promise<Check> {
  const started = Date.now();
  try {
    const r = await Promise.race([run(), new Promise<never>((_, no) => setTimeout(() => no(new Error("svarede ikke inden for 6 sek.")), LIMIT_MS))]);
    return { name, ms: Date.now() - started, ...r };
  } catch (err) {
    // Only the error's own short text - never anything that could hold a key.
    return { name, status: "down", detail: (err instanceof Error ? err.message : String(err)).slice(0, 160), ms: Date.now() - started };
  }
}

async function reach(url: string): Promise<Omit<Check, "name" | "ms">> {
  const res = await fetch(url, { method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(LIMIT_MS) });
  return res.status < 400 ? { status: "ok", detail: `Svarer (${res.status})` } : { status: "down", detail: `Svarer med fejl ${res.status}` };
}

const ago = (d: Date) => {
  const h = (Date.now() - d.getTime()) / 3600_000;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min. siden` : h < 48 ? `${Math.round(h)} timer siden` : `${Math.round(h / 24)} dage siden`;
};

export async function healthChecks(): Promise<CheckGroup[]> {
  const site = (process.env.APP_BASE_URL || "https://nextview360.dk").replace(/\/+$/, "");
  const [db, web, tours, explore, gmail, resend, eleven, dinero, docuseal, bs, backup, offsite, files, contracts, restore, matterport, ai, gemini, sms] = await Promise.all([
    timed("Database", async () => {
      const t = Date.now();
      await prisma.$queryRawUnsafe("SELECT 1");
      const ms = Date.now() - t;
      return { status: ms < 100 ? "ok" : "warn", detail: `Svarer på ${ms} ms${process.env.VERCEL_REGION ? ` fra ${process.env.VERCEL_REGION}` : ""}` };
    }),
    timed("Hjemmesiden (nextview360.dk)", () => reach(`${site}/`)),
    timed("Tours på Cloudflare", async () => {
      if (!cloudflareReady()) return { status: "off", detail: "Ikke sat op endnu" };
      const live = await prisma.tour.count({ where: { liveVersion: { not: null } } });
      const r = await reach(`https://${PAGES_PROJECT}.pages.dev/`);
      return r.status === "ok" ? { status: "ok", detail: `${live} tours udgivet` } : r;
    }),
    timed("explore.nextview360.dk (MPSkins)", () => reach("https://explore.nextview360.dk/")),
    timed(`Gmail og kalender (${WELCOME_MAIL_SENDER})`, async () => {
      const account = await prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: WELCOME_MAIL_SENDER } });
      if (!account) return { status: "down", detail: "Ikke forbundet - mails til kunder kan ikke sendes" };
      await getValidAccessToken(account);
      return { status: "ok", detail: "Forbundet" };
    }),
    timed("Resend (Arpos egne mails)", async () => {
      // Login links, the review mail, reports … - without it they go through Gmail.
      const key = process.env.RESEND_API_KEY;
      if (!key) return { status: "off", detail: "Ikke sat op - Arpos egne mails sendes via Gmail" };
      const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(LIMIT_MS) }).catch(() => null);
      if (!res) return { status: "warn", detail: "Kunne ikke nå Resend lige nu - mails sendes via Gmail imens" };
      const body = (await res.json().catch(() => null)) as { data?: { name: string; status: string }[]; name?: string } | null;
      // A key with only "Sending access" may not list domains - then it's set, and sending tells the rest.
      if (res.status === 401 && body?.name === "restricted_api_key") return { status: "ok", detail: "Nøgle sat (kun afsendelse)" };
      if (!res.ok) return { status: "down", detail: `Resend afviser nøglen (${res.status}) - mails sendes via Gmail` };
      const domain = body?.data?.find((d) => d.name === "nextview360.dk");
      if (!domain) return { status: "down", detail: "nextview360.dk er ikke tilføjet i Resend - mails sendes via Gmail" };
      return domain.status === "verified" ? { status: "ok", detail: "nextview360.dk godkendt - mails sendes via Resend" } : { status: "warn", detail: `nextview360.dk er ikke godkendt endnu (${domain.status}) - tjek DNS-posterne` };
    }),
    timed("ElevenLabs (stemme i Vis mig rundt)", async () => {
      const key = elevenLabsKey();
      if (!key) return { status: "off", detail: "Ikke sat op - lyd kan stadig uploades som fil" };
      const res = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": key }, cache: "no-store", signal: AbortSignal.timeout(LIMIT_MS) }).catch(() => null);
      if (!res) return { status: "warn", detail: "Kunne ikke nå ElevenLabs lige nu" };
      if (res.status === 401 || res.status === 403) {
        // ElevenLabs' own reason (never the key): a wrong key, or one without the access it needs.
        const body = (await res.json().catch(() => null)) as { detail?: { status?: string; message?: string } | string } | null;
        const why = typeof body?.detail === "string" ? body.detail : `${body?.detail?.status ?? ""} ${body?.detail?.message ?? ""}`.trim();
        const hint = /permission/i.test(why)
          ? "Nøglen mangler adgang: giv den Text to Speech og Voices: Read i ElevenLabs"
          : /invalid|api.?key/i.test(why)
            ? "Nøglen findes ikke hos ElevenLabs: lav en ny, og læg den i Vercel"
            : "ElevenLabs afviser nøglen";
        return { status: "down", detail: `${hint} (${res.status}${why ? `: ${why.slice(0, 140)}` : ""})` };
      }
      return res.ok ? { status: "ok", detail: "Forbundet" } : { status: "warn", detail: `ElevenLabs svarede ${res.status}` };
    }),
    timed("Dinero (fakturaer)", async () => {
      if (!(await isDineroConfigured())) return { status: "off", detail: "Slået fra" };
      await pingDinero();
      return (await isDineroTestMode()) ? { status: "warn", detail: "Forbundet - men i testtilstand" } : { status: "ok", detail: "Forbundet" };
    }),
    timed("DocuSeal (kontrakter)", async () => ((await isDocuSealConfigured()) ? { status: "ok", detail: "Sat op" } : { status: "off", detail: "Slået fra" })),
    timed("Betalingsservice", async () => {
      const last = await prisma.bsDelivery.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true, sftpError: true } });
      if (!last) return { status: "ok", detail: "Ingen leverancer endnu" };
      return last.sftpError ? { status: "down", detail: `Seneste levering fejlede: ${last.sftpError.slice(0, 100)}` } : { status: "ok", detail: `Seneste levering ${ago(last.createdAt)}` };
    }),
    timed("Natlig backup", async () => {
      const [newest] = await backups();
      if (!newest) return { status: "down", detail: "Ingen backup fundet" };
      const hours = (Date.now() - newest.uploadedAt.getTime()) / 3600_000;
      // Encrypted with its own key (BACKUP_KEY in Vercel) - not the login's AUTH_SECRET, which then would open both.
      const own = Boolean(process.env.BACKUP_KEY);
      return { status: hours >= 30 ? "down" : own ? "ok" : "warn", detail: `Seneste ${ago(newest.uploadedAt)} (${Math.round(newest.size / 1024 / 1024)} MB)${own ? "" : " - krypteret med AUTH_SECRET: sæt en egen BACKUP_KEY i Vercel"}` };
    }),
    // The copy outside Vercel (Cloudflare R2, own account) - so a break-in at Vercel can't take the backups with it.
    timed("Backup uden for Vercel", async () => {
      if (!offsiteReady()) return { status: "warn", detail: "Ikke sat op: R2_BACKUP_* i Vercel (Cloudflare R2 på en separat konto)" };
      const last = await offsiteStatus();
      if (!last) return { status: "warn", detail: "Sat op - venter på første backup" };
      const hours = (Date.now() - new Date(last.at).getTime()) / 3600_000;
      if (!last.ok) return { status: "down", detail: `Seneste kopi fejlede: ${last.detail}` };
      return hours >= 30 ? { status: "down", detail: `Seneste kopi ${ago(new Date(last.at))}` } : { status: "ok", detail: `Seneste kopi ${ago(new Date(last.at))}, læst tilbage og tjekket` };
    }),
    // The tours' files (Vercel Blob) copied to the same R2 bucket, a few times a day (lib/offsite-files.ts).
    timed("Filer uden for Vercel", async () => {
      if (!process.env.BLOB_READ_WRITE_TOKEN) return { status: "off", detail: "Ingen filer i Vercel Blob" };
      if (!offsiteReady()) return { status: "warn", detail: "Ikke sat op: R2_BACKUP_* i Vercel" };
      const s = await filesOffsiteStatus();
      if (!s) return { status: "warn", detail: "Sat op - venter på første kørsel (hver 3. time)" };
      const hours = (Date.now() - new Date(s.at).getTime()) / 3600_000;
      const gb = (s.bytes / 1024 ** 3).toLocaleString("da-DK", { maximumFractionDigits: 1 });
      const base = `${s.copied.toLocaleString("da-DK")} filer (${gb} GB) kopieret, senest ${ago(new Date(s.at))}`;
      if (s.error) return { status: "down", detail: `${base} - fejl: ${s.error}` };
      if (hours > 8) return { status: "down", detail: `Har ikke kørt siden ${ago(new Date(s.at))}` };
      return { status: s.pending ? "warn" : "ok", detail: s.pending ? `${base} - ${s.pending.toLocaleString("da-DK")} mangler endnu` : base };
    }),
    // Every fully signed contract copied to Drev and R2 - outside DocuSeal (lib/contract-archive.ts).
    timed("Kontrakter uden for DocuSeal", async () => {
      const raw = await getInternalState("CONTRACTS_ARCHIVE");
      if (!raw) return { status: "warn", detail: "Venter på første kørsel (hver 3. time)" };
      const s = JSON.parse(raw) as { at: string; done: number; waiting: number; missing: number; error: string | null };
      const hours = (Date.now() - new Date(s.at).getTime()) / 3600_000;
      if (s.error) return { status: "down", detail: `Fejl: ${s.error}` };
      if (hours > 8) return { status: "down", detail: `Har ikke kørt siden ${ago(new Date(s.at))}` };
      const left = s.missing - s.waiting;
      return left > 0
        ? { status: "warn", detail: `${left} kontrakter mangler stadig en kopi - tages ved næste kørsel` }
        : { status: "ok", detail: `Alle underskrevne kontrakter har deres kopier${s.waiting ? ` (${s.waiting} venter på sidste underskrift)` : ""}, tjekket ${ago(new Date(s.at))}` };
    }),
    // A full restore into an empty database, by hand, every quarter (docs/sikkerhed.md).
    timed("Gendannelsestest", async () => {
      const at = await lastRestoreTest();
      if (!at) return { status: "warn", detail: "Aldrig testet - læg en backup tilbage i en tom database (docs/sikkerhed.md)" };
      const days = (Date.now() - at.getTime()) / 86400_000;
      return { status: days > 100 ? "warn" : "ok", detail: `Sidst testet ${ago(at)}${days > 100 ? " - tid til kvartalets test" : ""}` };
    }),
    timed("Matterport", async () => ((await getSettingValue("MATTERPORT_SDK_KEY")) ? { status: "ok", detail: "SDK-nøgle sat" } : { status: "warn", detail: "Ingen SDK-nøgle - tourene bruger Matterports almindelige visning" })),
    timed("nextviewAI", async () => (process.env.ANTHROPIC_API_KEY ? { status: "ok", detail: "Nøgle sat i Vercel" } : { status: "off", detail: "Ingen ANTHROPIC_API_KEY i Vercel" })),
    timed("AI-billeder (Gemini)", async () => {
      // The key in Vercel (GEMINI_API_KEY) - and whether Google takes it.
      const key = process.env.GEMINI_API_KEY;
      if (!key) return { status: "off", detail: "Ingen GEMINI_API_KEY i Vercel" };
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!res) return { status: "warn", detail: "Kunne ikke nå Google lige nu" };
      return res.ok ? { status: "ok", detail: "Nøgle i Vercel virker" } : { status: "down", detail: `Google afviser nøglen (${res.status})` };
    }),
    // Only whether the key is there - a real check would cost an SMS.
    timed("SureSMS (Send eksempel på SMS)", async () =>
      smsReady() ? { status: "ok", detail: "Nøglen er sat - SMS'er sendes fra Arpo" } : { status: "off", detail: "Ikke sat op - SMS'en åbnes på sælgerens telefon" }
    ),
  ]);
  return [
    { title: "Drift", checks: [db, web, tours, explore, backup, offsite, files, contracts, restore] },
    { title: "Integrationer", checks: [gmail, resend, eleven, dinero, docuseal, bs, matterport, ai, gemini, sms] },
  ];
}

export type TourSpeed = { slug: string; name: string; device: string; visits: number; median: number; slow: number };

/**
 * How fast the tours are for real visitors (the last 7 days): the time until
 * the tour is ready (event tour_ready, kept in tenths of a second) - the
 * typical visit (median) and the slowest tenth (90 %), per tour and device.
 */
export async function tourSpeed(): Promise<{ all: { device: string; visits: number; median: number; slow: number }[]; tours: TourSpeed[] }> {
  const since = new Date(Date.now() - 7 * 86400_000);
  const rows = await prisma.$queryRaw<{ slug: string; device: string | null; visits: bigint; median: number; slow: number }[]>`
    SELECT "tourSlug" AS slug, device, count(*) AS visits,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY value) / 10.0 AS median,
      percentile_cont(0.9) WITHIN GROUP (ORDER BY value) / 10.0 AS slow
    FROM "TourEvent" WHERE name = 'tour_ready' AND value IS NOT NULL AND "createdAt" > ${since}
    GROUP BY "tourSlug", device`;
  const all = await prisma.$queryRaw<{ device: string | null; visits: bigint; median: number; slow: number }[]>`
    SELECT device, count(*) AS visits,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY value) / 10.0 AS median,
      percentile_cont(0.9) WITHIN GROUP (ORDER BY value) / 10.0 AS slow
    FROM "TourEvent" WHERE name = 'tour_ready' AND value IS NOT NULL AND "createdAt" > ${since}
    GROUP BY device`;
  const names = new Map((await prisma.tour.findMany({ where: { slug: { in: [...new Set(rows.map((r) => r.slug))] } }, select: { slug: true, name: true } })).map((t) => [t.slug, t.name]));
  const r1 = (n: number) => Math.round(Number(n) * 10) / 10;
  return {
    all: all.map((a) => ({ device: a.device ?? "ukendt", visits: Number(a.visits), median: r1(a.median), slow: r1(a.slow) })),
    tours: rows
      .map((r) => ({ slug: r.slug, name: names.get(r.slug) ?? r.slug, device: r.device ?? "ukendt", visits: Number(r.visits), median: r1(r.median), slow: r1(r.slow) }))
      .sort((a, b) => b.slow - a.slow),
  };
}

/**
 * "Let tilstand" in the last 7 days, per device (mobil/computer): the visits whose browser struggled with the 3D
 * (lite-mode.ts), and why - no graphics acceleration, or slow drawing - out of all visits with a ready tour. Also the
 * same among the visits where a person touched the tour ("tour_use"): machines (link previews, ad review, crawlers)
 * open a tour but never use it, and they draw 3D without a graphics card - so that share is the one about people.
 */
export type LiteShare = { device: string; lite: number; noGpu: number; slow: number; visits: number; used: number; usedLite: number };
export async function liteModeShare(): Promise<LiteShare[]> {
  const since = new Date(Date.now() - 7 * 86400_000);
  const rows = await prisma.$queryRaw<{ device: string | null; lite: bigint; nogpu: bigint; slow: bigint; visits: bigint; used: bigint; usedlite: bigint }[]>`
    WITH s AS (
      SELECT session, max(device) AS device,
        bool_or(name = 'tour_ready') AS ready,
        bool_or(name = 'tour_use') AS used,
        bool_or(name = 'lite_mode') AS lite,
        bool_or(name = 'lite_mode' AND label = 'Ingen grafikacceleration') AS nogpu,
        bool_or(name = 'lite_mode' AND label = 'Langsom grafik') AS slow
      FROM "TourEvent" WHERE "createdAt" > ${since} AND name IN ('lite_mode', 'tour_ready', 'tour_use')
      GROUP BY session
    )
    SELECT device,
      count(*) FILTER (WHERE lite) AS lite,
      count(*) FILTER (WHERE nogpu) AS nogpu,
      count(*) FILTER (WHERE slow) AS slow,
      count(*) FILTER (WHERE ready) AS visits,
      count(*) FILTER (WHERE ready AND used) AS used,
      count(*) FILTER (WHERE ready AND used AND lite) AS usedlite
    FROM s GROUP BY device ORDER BY device`;
  return rows.map((r) => ({
    device: r.device ?? "ukendt",
    lite: Number(r.lite),
    noGpu: Number(r.nogpu),
    slow: Number(r.slow),
    visits: Number(r.visits),
    used: Number(r.used),
    usedLite: Number(r.usedlite),
  }));
}

export type TourVisits = { slug: string; name: string; now: number; day: number; week: number; month: number };

/** What the browsers reported against Arpo's Content-Security-Policy (lib/csp.ts) the last 30 days, most first. */
export async function cspReports() {
  const since = new Date(Date.now() - 30 * 86400_000);
  return prisma.cspReport.findMany({ where: { lastAt: { gte: since } }, orderBy: { count: "desc" }, take: 30 });
}

/** Visitors on the tours that are out there: right now (last 5 min.), the last day, 7 and 30 days - one visit = one browser tab. */
export async function tourVisits(): Promise<{ total: Omit<TourVisits, "slug" | "name">; tours: TourVisits[] }> {
  const tours = await prisma.tour.findMany({ where: { published: true }, select: { slug: true, name: true }, orderBy: { name: "asc" } });
  const slugs = tours.map((t) => t.slug);
  if (!slugs.length) return { total: { now: 0, day: 0, week: 0, month: 0 }, tours: [] };
  const since = (ms: number) => new Date(Date.now() - ms);
  const rows = await prisma.$queryRaw<{ slug: string; now: bigint; day: bigint; week: bigint; month: bigint }[]>`
    SELECT "tourSlug" AS slug,
      count(DISTINCT session) FILTER (WHERE "createdAt" > ${since(5 * 60_000)}) AS now,
      count(DISTINCT session) FILTER (WHERE "createdAt" > ${since(86400_000)}) AS day,
      count(DISTINCT session) FILTER (WHERE "createdAt" > ${since(7 * 86400_000)}) AS week,
      count(DISTINCT session) AS month
    FROM "TourEvent"
    WHERE "createdAt" > ${since(30 * 86400_000)} AND "tourSlug" = ANY(${slugs})
    GROUP BY "tourSlug"`;
  const [all] = await prisma.$queryRaw<{ now: bigint; day: bigint; week: bigint; month: bigint }[]>`
    SELECT count(DISTINCT session) FILTER (WHERE "createdAt" > ${since(5 * 60_000)}) AS now,
      count(DISTINCT session) FILTER (WHERE "createdAt" > ${since(86400_000)}) AS day,
      count(DISTINCT session) FILTER (WHERE "createdAt" > ${since(7 * 86400_000)}) AS week,
      count(DISTINCT session) AS month
    FROM "TourEvent" WHERE "createdAt" > ${since(30 * 86400_000)} AND "tourSlug" = ANY(${slugs})`;
  const by = new Map(rows.map((r) => [r.slug, r]));
  const n = (v: bigint | undefined) => Number(v ?? 0);
  return {
    total: { now: n(all?.now), day: n(all?.day), week: n(all?.week), month: n(all?.month) },
    tours: tours
      .map((t) => {
        const r = by.get(t.slug);
        return { slug: t.slug, name: t.name, now: n(r?.now), day: n(r?.day), week: n(r?.week), month: n(r?.month) };
      })
      .sort((a, b) => b.now - a.now || b.day - a.day || b.month - a.month),
  };
}
