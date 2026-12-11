"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireTeam, requireTour } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";
import { prisma } from "@/lib/db";
import { normalizeEmail } from "@/lib/customer-login";
import { setFilmingActual, updateDealStage } from "@/lib/actions/deals";
import { tourChanged } from "@/lib/tour-cache";
import { configHash, currentEngine } from "@/lib/tour-publish";
import { arpoOrigin, cloudflareReady, PAGES_PROJECT, publishTour, republishAll, setLiveVersion } from "@/lib/tour-publish";
import { filmingTime } from "@/lib/filming-time";
import { describeTourChanges } from "@/lib/tour-changes";

/* "Udgiv på tour.nextview360.dk" in the tour editor - admins only. */

export type Publication = { version: number; note: string | null; by: string | null; at: string; engine: string };
export type GoLiveState = { name: string; contactEmail: string | null; filmingMissing: boolean; liveAt: string | null; welcomeMailSentAt: string | null; portal: boolean };
/** upToDate: the live version already has the tour's current setup and engine - nothing new to publish. */
export type PublishState = { ready: boolean; project: string; live: number | null; upToDate: boolean; versions: Publication[]; deal: GoLiveState | null };
type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Putting a tour (version) live on tour.nextview360.dk - admins and developers. */
async function admin(slug: string) {
  const user = await requireTour(slug);
  if (!teamCan(user, "tourPublish")) throw new Error("Du har ikke adgang til at udgive tours.");
  return user;
}
/** Setting the customer Live starts their billing - also needs the company's numbers (admin or seller), not just publishing. */
async function liveAllowed(slug: string) {
  const user = await admin(slug);
  if (!teamCan(user, "numbers")) throw new Error("At sætte kunden live starter faktureringen - det gør en admin eller sælger. Du kan godt udgive nye versioner.");
  return user;
}
async function origin() {
  const h = await headers();
  return arpoOrigin(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`);
}

export async function publishState(slug: string): Promise<PublishState> {
  await requireTour(slug); // anyone on the tour may see what's live; putting it live is admin()
  const tour = await prisma.tour.findUnique({
    where: { slug },
    select: {
      liveVersion: true,
      config: true,
      deal: { select: { id: true, companyName: true, displayName: true, contactEmail: true, filmingActualMinutes: true, stage: true, liveAt: true, welcomeMailSentAt: true, customerAccounts: { select: { accountId: true } } } },
      publications: { orderBy: { version: "desc" }, take: 30, select: { version: true, note: true, createdByName: true, createdAt: true, engine: true, configHash: true } } },
  });
  const live = tour?.publications.find((p) => p.version === tour.liveVersion);
  const upToDate = Boolean(tour && live?.configHash && live.configHash === configHash(tour.config) && live.engine === (await currentEngine(await origin())));
  return {
    ready: cloudflareReady(),
    project: PAGES_PROJECT,
    live: tour?.liveVersion ?? null,
    upToDate,
    versions: (tour?.publications ?? []).map((p) => ({ version: p.version, note: p.note, by: p.createdByName, at: p.createdAt.toISOString(), engine: p.engine })),
    deal: tour?.deal
      ? {
          name: tour.deal.displayName ?? tour.deal.companyName,
          contactEmail: tour.deal.contactEmail,
          filmingMissing: (await filmingTime(tour.deal)).minutes == null,
          liveAt: tour.deal.stage === "LIVE" ? (tour.deal.liveAt ?? new Date()).toISOString() : null,
          welcomeMailSentAt: tour.deal.welcomeMailSentAt?.toISOString() ?? null,
          portal: tour.deal.customerAccounts.length > 0,
        }
      : null,
  };
}

export async function publishNow(slug: string, note: string, anyway = false): Promise<Result<{ version: number; missing: string[] }>> {
  try {
    const user = await admin(slug);
    // Nothing new since the live version: no new version unless asked for on purpose ("Udgiv alligevel").
    if (!anyway && (await publishState(slug)).upToDate) return { ok: false, error: "Den live version har allerede touren, som den er nu - intet nyt at udgive." };
    // No note typed: what changed since the last published version, written by itself.
    const said = note.trim().slice(0, 300) || (await describeTourChanges(slug, user.name).catch(() => null));
    const r = await publishTour(slug, user.name, said || null, await origin());
    revalidatePath(`/arpo/tour-lab/${slug}/rediger`);
    return { ok: true, value: r };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function putVersionLive(slug: string, version: number | null): Promise<Result<null>> {
  try {
    await admin(slug);
    await setLiveVersion(slug, version, await origin());
    revalidatePath(`/arpo/tour-lab/${slug}/rediger`);
    return { ok: true, value: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * "Udgiv touren endelig og gør kunden live": the tour goes out (on
 * tour.nextview360.dk when Cloudflare is set up, and at /t/<slug>), the
 * contact person gets access to the customer page, the deal is set Live -
 * and that sends the welcome mail, with the customer page in it. The
 * filming time has to be there first, as everywhere a deal goes Live.
 */
export async function goLive(slug: string, filmingHours: number | null): Promise<Result<{ mail: string | null; version: number | null }>> {
  try {
    const user = await liveAllowed(slug);
    const tour = await prisma.tour.findUnique({
      where: { slug },
      select: { deal: { select: { id: true, companyName: true, displayName: true, contactName: true, contactEmail: true, filmingActualMinutes: true, stage: true, welcomeMailSentAt: true, branches: { select: { id: true } } } } },
    });
    const deal = tour?.deal;
    if (!deal) return { ok: false, error: "Touren er ikke koblet til en kunde i Arpo." };
    // A customer who is already live (e.g. moved over from MPSkins) gets nothing from here: no mail, no new billing - "Udgiv ny version" is for them.
    if (deal.stage === "LIVE") return { ok: false, error: "Kunden er allerede live - brug \"Udgiv ny version\". Der sendes ingen mail." };
    if (!deal.contactEmail) return { ok: false, error: "Kunden har ingen kontakt-e-mail på dealen - tilføj den først." };
    const email = normalizeEmail(deal.contactEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: `Kontakt-e-mailen på dealen ser forkert ud (${deal.contactEmail}).` };
    if ((await filmingTime(deal)).minutes == null) {
      if (filmingHours == null) return { ok: false, error: "Registrér filmtiden i timeregistreringen (Filming) - eller udfyld den her." };
      const r = await setFilmingActual(deal.id, filmingHours);
      if (!r.ok) return r;
    }

    // 1: the tour out there. If this fails, nothing else happens.
    let version: number | null = null;
    if (cloudflareReady()) version = (await publishTour(slug, user.name, "Udgivet endeligt - kunden sat live", await origin())).version;
    else await prisma.tour.update({ where: { slug }, data: { published: true } });
    tourChanged(slug);
    revalidatePath(`/t/${slug}`);

    // 2: the contact person may see their own customer page (this deal, and its locations).
    const account = await prisma.customerAccount.upsert({ where: { email }, create: { email, name: deal.contactName?.trim() || null, invitedByName: user.name }, update: {} });
    for (const id of [deal.id, ...deal.branches.map((b) => b.id)]) {
      await prisma.customerAccountDeal.upsert({ where: { accountId_dealId: { accountId: account.id, dealId: id } }, create: { accountId: account.id, dealId: id }, update: {} });
    }

    // 3: Live - which sends the welcome mail the first time (a failure is left as a note on the deal).
    await updateDealStage(deal.id, "LIVE");
    const after = await prisma.deal.findUnique({ where: { id: deal.id }, select: { welcomeMailSentAt: true } });
    await prisma.note.create({ data: { dealId: deal.id, authorId: user.id, kind: "MANUAL", body: `Touren udgivet endeligt, og kunden sat live. Login til kundesiden givet til ${email}.` } });
    revalidatePath(`/arpo/tour-lab/${slug}/rediger`);
    revalidatePath(`/arpo/deals/${deal.id}`);
    return { ok: true, value: { mail: after?.welcomeMailSentAt ? email : null, version } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** "Opdater alle udgivne tours" (Tours → Tour-motoren): the engine of now on every live tour, same content - admins only. */
export async function republishAllTours(): Promise<Result<{ updated: string[]; skipped: { slug: string; why: string }[] }>> {
  try {
    const user = await requireTeam("tours");
    if (!teamCan(user, "admin")) throw new Error("Kun en admin kan udgive alle tours igen.");
    if (!cloudflareReady()) throw new Error("Cloudflare er ikke sat op.");
    const r = await republishAll(user.name, await origin());
    for (const slug of r.updated) tourChanged(slug);
    revalidatePath("/arpo/tour-lab");
    return { ok: true, value: { updated: r.updated, skipped: r.skipped } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
