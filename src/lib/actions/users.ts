"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { recalcCommission } from "@/lib/commission-service";
import type { CommissionFrequency, Role } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { TEAM_ROLES } from "@/lib/team-roles";
import { createWorkspaceUser, onOurDomain, resetWorkspacePassword, setWorkspaceSuspended, signOutWorkspaceUser, workspaceReady, workspaceState } from "@/lib/google-workspace";

/** The roles from the form, checked - never trust the posted value. */
function rolesFrom(formData: FormData): { role: Role; extraRoles: Role[] } {
  const raw = String(formData.get("role") || "SALES");
  const role = (TEAM_ROLES as string[]).includes(raw) ? (raw as Role) : "SALES";
  // Extra roles: never ADMIN (only the main role can be that), never the main role again.
  const extraRoles = formData.getAll("extraRoles").map(String).filter((r): r is Role => (TEAM_ROLES as string[]).includes(r) && r !== "ADMIN" && r !== role);
  return { role, extraRoles: [...new Set(extraRoles)] };
}

async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("Kun admin har adgang");
  return user;
}

export async function createUser(formData: FormData) {
  await requireAdmin();

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const { role, extraRoles } = rolesFrom(formData);
  const isCommissionBased = formData.get("isCommissionBased") === "on";
  const canAccessBilling = formData.get("canAccessBilling") === "on";
  const commissionRate = parseFloat(String(formData.get("commissionRate") || "0"));
  const payoutFrequency = String(formData.get("payoutFrequency") || "MONTHLY") as CommissionFrequency;

  if (!name || !email) throw new Error("Navn og e-mail er påkrævet");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mailen ser forkert ud");

  // No password: they log in with Google (same e-mail) - a long random one nobody knows keeps the password door shut.
  const passwordHash = await hashPassword(password || randomBytes(32).toString("base64url"));

  await prisma.user.create({
    data: { name, email, passwordHash, role, extraRoles, isCommissionBased, canAccessBilling, commissionRate, payoutFrequency },
  });

  revalidatePath("/arpo/users");
  redirect("/arpo/users?saved=Bruger%20oprettet");
}

export async function updateUser(userId: string, formData: FormData) {
  const me = await requireAdmin();

  // The name is given here (the person can't change it on their profile).
  const name = String(formData.get("name") || "").trim().slice(0, 80);
  const lastName = String(formData.get("lastName") || "").trim().slice(0, 80) || null;
  if (!name) throw new Error("Fornavn kan ikke være tomt.");
  const { role, extraRoles } = rolesFrom(formData);
  // An admin can't take their own admin away (nobody would be left to give it back).
  if (userId === me.id && role !== "ADMIN") throw new Error("Du kan ikke fjerne din egen admin-rolle");
  const isCommissionBased = formData.get("isCommissionBased") === "on";
  const canAccessBilling = formData.get("canAccessBilling") === "on";
  const commissionRate = parseFloat(String(formData.get("commissionRate") || "0"));
  const payoutFrequency = String(formData.get("payoutFrequency") || "MONTHLY") as CommissionFrequency;
  const newPassword = String(formData.get("newPassword") || "");
  const recalcExisting = formData.get("recalcExisting") === "on";

  const data: Record<string, unknown> = { name, lastName, role, extraRoles, isCommissionBased, canAccessBilling, commissionRate, payoutFrequency };
  if (newPassword) {
    data.passwordHash = await hashPassword(newPassword);
    // A new password ends every session made with the old one.
    data.sessionVersion = { increment: 1 };
  }

  await prisma.user.update({ where: { id: userId }, data });

  // Only touch existing deals' commissions if the admin explicitly asked to -
  // otherwise a settings change only affects deals saved from now on.
  if (recalcExisting) {
    const ownedDeals = await prisma.deal.findMany({
      where: { ownerId: userId, saleAmount: { not: null }, soldAt: { not: null } },
      select: { id: true },
    });
    for (const deal of ownedDeals) {
      await recalcCommission(deal.id);
    }
  }

  revalidatePath("/arpo/users");
  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/commission");
  redirect("/arpo/users?saved=1");
}

/**
 * Deactivates a team member (left the company): no login, every session ends
 * at once, nothing of theirs is deleted (deals, notes and commission keep
 * their name). Admins only, and never yourself.
 */
export async function setUserActive(userId: string, active: boolean) {
  const me = await requireAdmin();
  if (userId === me.id) throw new Error("Du kan ikke deaktivere dig selv.");
  const u = await prisma.user.update({ where: { id: userId }, data: active ? { disabledAt: null, sessionVersion: { increment: 1 } } : { disabledAt: new Date(), sessionVersion: { increment: 1 } } });
  // The Google account follows (when Arpo manages it) - so a person is closed out of everything from here.
  let google = "";
  if (workspaceReady() && onOurDomain(u.email)) {
    const state = await workspaceState(u.email);
    if (state.state === "active" || state.state === "suspended") {
      try {
        await setWorkspaceSuspended(u.email, !active);
        google = active ? " - Google-kontoen er åben igen" : " - Google-kontoen er lukket";
      } catch (err) {
        google = ` - men Google: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
  }
  revalidatePath("/arpo/users");
  redirect(`/arpo/users?saved=${encodeURIComponent((active ? "Genaktiveret" : "Deaktiveret - alle sessioner er afsluttet") + google)}`);
}

/** The person's own e-mail (from HR) - where a new Google password may go. Never the work mailbox they can't open. */
/**
 * "Nulstil adgangskode" (admins only): a new temporary password for the Google account, shown once on the admin's
 * screen to pass on - never mailed, saved or logged. Google makes them choose their own the next time they log in.
 */
export async function resetGooglePassword(userId: string): Promise<{ ok: true; email: string; password: string } | { ok: false; error: string }> {
  try {
    const me = await requireAdmin();
    if (userId === me.id) return { ok: false, error: "Din egen adgangskode skifter du i Google." };
    if (!workspaceReady()) return { ok: false, error: "Google Workspace er ikke sat op i Arpo endnu." };
    const u = await prisma.user.findUnique({ where: { id: String(userId) }, select: { email: true } });
    if (!u) return { ok: false, error: "Brugeren findes ikke." };
    const { password } = await resetWorkspacePassword(u.email);
    console.info(`[users] ${me.email} nulstillede Google-adgangskoden for ${u.email}`);
    return { ok: true, email: u.email, password };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Adgangskoden kunne ikke nulstilles." };
  }
}

/**
 * "Opret Google-konto" (admins): a team member in Arpo who has no Google account yet gets one on their Arpo e-mail
 * (@nextview360.dk). The first password goes in the welcome mail to their own e-mail and is shown once here - never
 * saved or logged - and Google
 * makes them choose their own at the first login.
 */
export async function createGoogleAccount(userId: string): Promise<{ ok: true; email: string; password: string; note: string } | { ok: false; error: string }> {
  try {
    const me = await requireAdmin();
    if (!workspaceReady()) return { ok: false, error: "Google Workspace er ikke sat op i Arpo endnu." };
    const u = await prisma.user.findUnique({ where: { id: String(userId) }, select: { email: true, name: true, lastName: true, disabledAt: true, role: true, extraRoles: true, employee: { select: { privateEmail: true } } } });
    if (!u) return { ok: false, error: "Brugeren findes ikke." };
    if (u.disabledAt) return { ok: false, error: "Brugeren er deaktiveret." };
    if (!onOurDomain(u.email)) return { ok: false, error: "Kun @nextview360.dk-adresser kan få en Google-konto herfra." };
    const state = await workspaceState(u.email);
    if (state.state !== "missing") return { ok: false, error: state.state === "outside" ? state.why : "Kontoen findes allerede i Google." };
    const { password } = await createWorkspaceUser({ email: u.email, givenName: u.name, familyName: u.lastName ?? "" });
    console.info(`[users] ${me.email} oprettede Google-kontoen ${u.email}`);
    // The welcome mail with the code to their own e-mail (HR card), as when made from HR.
    const { welcomeMailNote, isFilmer } = await import("@/lib/workspace-mail");
    const note = await welcomeMailNote(u.employee?.privateEmail ?? null, u.name, u.email, password, isFilmer(u));
    revalidatePath("/arpo/users");
    return { ok: true, email: u.email, password, note };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Google-kontoen kunne ikke oprettes." };
  }
}

/**
 * "Send velkomstmail igen" (admins): the first password is never kept, so a new one is made (the old stops working)
 * and the welcome mail goes again to their own e-mail. The new password is shown here once too.
 */
export async function resendWelcomeMail(userId: string): Promise<{ ok: true; email: string; password: string; note: string } | { ok: false; error: string }> {
  try {
    const me = await requireAdmin();
    if (userId === me.id) return { ok: false, error: "Din egen konto styrer du i Google." };
    if (!workspaceReady()) return { ok: false, error: "Google Workspace er ikke sat op i Arpo endnu." };
    const u = await prisma.user.findUnique({ where: { id: String(userId) }, select: { email: true, name: true, role: true, extraRoles: true, disabledAt: true, employee: { select: { privateEmail: true } } } });
    if (!u) return { ok: false, error: "Brugeren findes ikke." };
    if (u.disabledAt) return { ok: false, error: "Brugeren er deaktiveret." };
    const to = u.employee?.privateEmail ?? null;
    if (!to) return { ok: false, error: "Der er ingen privat e-mail på dem - skriv den på deres HR-kort først." };
    const { password } = await resetWorkspacePassword(u.email);
    const { welcomeMailNote, isFilmer } = await import("@/lib/workspace-mail");
    const note = await welcomeMailNote(to, u.name, u.email, password, isFilmer(u));
    console.info(`[users] ${me.email} sendte velkomstmailen igen til ${u.email}`);
    return { ok: true, email: u.email, password, note };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Velkomstmailen kunne ikke sendes." };
  }
}

/** Signs the person out of Google everywhere and ends their Arpo sessions (a lost phone or laptop). */
export async function signOutGoogle(userId: string) {
  const me = await requireAdmin();
  if (!workspaceReady()) throw new Error("Google Workspace er ikke sat op i Arpo endnu.");
  const u = await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } }, select: { email: true } });
  await signOutWorkspaceUser(u.email);
  console.info(`[users] ${me.email} loggede ${u.email} ud af Google`);
  revalidatePath("/arpo/users");
  redirect(`/arpo/users?saved=${encodeURIComponent(`${u.email} er logget ud af Google og Arpo overalt`)}`);
}

/** Ends every session of a user (e.g. a lost phone) - they log in again. */
export async function endUserSessions(userId: string) {
  await requireAdmin();
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  revalidatePath("/arpo/users");
  redirect(`/arpo/users?saved=${encodeURIComponent("Alle sessioner er afsluttet")}`);
}
