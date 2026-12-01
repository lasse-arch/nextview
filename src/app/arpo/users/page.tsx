import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { createUser, endUserSessions, setUserActive, signOutGoogle, updateUser } from "@/lib/actions/users";
import { ResetGooglePasswordButton, CreateGoogleAccountButton, ResendWelcomeButton } from "./reset-google-password-button";
import { ViewAsButton } from "./view-as-button";
import { onOurDomain, workspaceReady, workspaceState } from "@/lib/google-workspace";
import { commissionFrequencyLabels } from "@/lib/labels";
import { AvatarUploader } from "../avatar-uploader";
import { RequireGoogleLoginToggle } from "./require-google-login-toggle";
import { isGoogleLoginRequired, googleLoginRedirectUri } from "@/lib/google-login";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { formatDate } from "@/lib/labels";
import { TEAM_ROLES, TEAM_ROLE_NAMES, TEAM_ROLE_SCOPE } from "@/lib/team-roles";

/** Extra roles on top of the main one (never Admin). */
function ExtraRoles({ id, value }: { id: string; value: string[] }) {
  return (
    <div className="col-span-2 sm:col-span-4">
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Også</span>
      <div className="mt-1 flex flex-wrap gap-3">
        {TEAM_ROLES.filter((r) => r !== "ADMIN").map((r) => (
          <label key={r} className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" name="extraRoles" value={r} id={`${id}-${r}`} defaultChecked={value.includes(r)} />
            {TEAM_ROLE_NAMES[r]}
          </label>
        ))}
      </div>
    </div>
  );
}

export default async function UsersPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect("/api/auth/session-ended?next=/arpo");
  if (currentUser.role !== "ADMIN") redirect("/arpo");

  const users = await prisma.user.findMany({ orderBy: { name: "asc" } });
  const googleRequired = await isGoogleLoginRequired();
  const notYetGoogle = users.filter((u) => !u.lastGoogleLoginAt);
  // Secrets whose absence leaves a door open (the routes they guard accept
  // anyone without them) - checked here since they live in Vercel, not Arpo.
  // Each @nextview360.dk account's state in Google - only when Arpo is set up to manage them.
  const google = workspaceReady()
    ? new Map(await Promise.all(users.filter((u) => u.id !== currentUser.id && onOurDomain(u.email)).map(async (u) => [u.id, await workspaceState(u.email)] as const)))
    : null;
  const securityChecks = [
    {
      ok: Boolean(process.env.CRON_SECRET),
      label: "CRON_SECRET er sat",
      fix: "Uden den kan alle udefra starte de automatiske kørsler (fakturaer, Betalingsservice, rapporter). Sæt en lang tilfældig værdi i Vercel.",
    },
    {
      ok: !process.env.DOCUSEAL_API_KEY || Boolean(process.env.DOCUSEAL_WEBHOOK_SECRET),
      label: "DOCUSEAL_WEBHOOK_SECRET er sat",
      fix: "Uden den kan alle udefra melde en kontrakt underskrevet. Kopiér HMAC-nøglen fra DocuSeal → Webhooks til Vercel.",
    },
    {
      ok: (process.env.AUTH_SECRET?.length ?? 0) >= 32,
      label: "AUTH_SECRET er lang nok (mindst 32 tegn)",
      fix: "Den signerer login-sessioner - lav en ny med `openssl rand -base64 32` i Vercel (alle bliver logget ud).",
    },
    {
      ok: googleRequired,
      label: "Kræv Google-login er slået til",
      fix: "Adgangskoder virker stadig - slå det til nedenfor, når alle har logget ind med Google.",
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Brugere</h1>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Roller</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {TEAM_ROLES.map((r) => (
            <li key={r} className="text-slate-700">
              <span className="font-medium text-slate-900">{TEAM_ROLE_NAMES[r]}:</span> {TEAM_ROLE_SCOPE[r]}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">En person kan have flere roller (fx Filmer og Udvikler) - de får det hele samlet. Kun Admin kan ikke gives som ekstra rolle.</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Sikkerhedstjek</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {securityChecks.map((c) => (
            <li key={c.label} className="flex items-start gap-2">
              <span className={c.ok ? "text-emerald-600" : "text-red-600"}>{c.ok ? "✓" : "✗"}</span>
              <span className={c.ok ? "text-slate-700" : "text-slate-900"}>
                {c.label}
                {!c.ok && <span className="block text-xs text-red-600">{c.fix}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Login med Google</h2>
        <p className="mt-1 text-xs text-slate-500">
          Alle kan logge ind med deres Google-arbejdskonto (samme e-mail som her). Med &quot;Kræv Google-login&quot;
          virker adgangskoder ikke længere - så gælder Googles egen sikkerhed (2-trinsbekræftelse) for Arpo.
        </p>
        <div className="mt-3">
          <RequireGoogleLoginToggle enabled={googleRequired} />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {notYetGoogle.length === 0
            ? "Alle brugere har logget ind med Google mindst én gang."
            : `Har endnu ikke logget ind med Google: ${notYetGoogle.map((u) => u.name).join(", ")}.`}
          {currentUser.lastGoogleLoginAt && ` Du loggede sidst ind med Google ${formatDate(currentUser.lastGoogleLoginAt)}.`}
        </p>
        <p className="mt-2 text-[11px] text-slate-400">
          Google Cloud → OAuth-klienten → Authorized redirect URIs skal indeholde{" "}
          <span className="font-mono">{googleLoginRedirectUri(getAppBaseUrl())}</span>
        </p>
      </section>

      <div className="space-y-4">
        {users.map((u) => {
          const updateUserWithId = updateUser.bind(null, u.id);
          return (
            <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <AvatarUploader currentAvatarUrl={u.avatarUrl} targetUserId={u.id} size={48} />
              <form action={updateUserWithId} className="mt-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Navn</label>
                    {/* The name is given here, by an admin - the person can't change it on their profile. */}
                    <div className="mt-1 flex gap-2">
                      <input name="name" required defaultValue={u.name} placeholder="Fornavn" className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                      <input name="lastName" defaultValue={u.lastName ?? ""} placeholder="Efternavn" className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{u.email}</p>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Rolle</label>
                    <select name="role" defaultValue={u.role} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
                      {TEAM_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {TEAM_ROLE_NAMES[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end gap-2">
                    <input type="checkbox" name="isCommissionBased" id={`comm-${u.id}`} defaultChecked={u.isCommissionBased} />
                    <label htmlFor={`comm-${u.id}`} className="text-xs font-medium text-slate-600">
                      Provisionslønnet
                    </label>
                  </div>
                  <div className="flex items-end gap-2">
                    <input type="checkbox" name="canAccessBilling" id={`billing-${u.id}`} defaultChecked={u.canAccessBilling} />
                    <label htmlFor={`billing-${u.id}`} className="text-xs font-medium text-slate-600">
                      Kan se Stats/Faktura
                    </label>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Provisionssats (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="commissionRate"
                      defaultValue={u.commissionRate}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Udbetalingsfrekvens</label>
                    <select
                      name="payoutFrequency"
                      defaultValue={u.payoutFrequency}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      {Object.entries(commissionFrequencyLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ExtraRoles id={u.id} value={u.extraRoles} />
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ny adgangskode</label>
                    <input
                      type="password"
                      name="newPassword"
                      placeholder="Lad stå tom for at beholde"
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 rounded-md bg-amber-50 px-3 py-2">
                  <input type="checkbox" name="recalcExisting" id={`recalc-${u.id}`} />
                  <label htmlFor={`recalc-${u.id}`} className="text-xs text-amber-800">
                    Genberegn også provisionen på {u.name}s eksisterende deals med de nye indstillinger (ellers
                    påvirker ændringen kun deals fremover)
                  </label>
                </div>
                <button
                  type="submit"
                  className="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Gem
                </button>
              </form>
              {u.id !== currentUser.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {u.disabledAt && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Deaktiveret {formatDate(u.disabledAt)}</span>}
                  {!u.disabledAt && u.role !== "ADMIN" && (
                    <ViewAsButton userId={u.id} name={u.name} />
                  )}
                  <form action={endUserSessions.bind(null, u.id)}>
                    <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      Log ud overalt
                    </button>
                  </form>
                  {(() => {
                    const g = google?.get(u.id);
                    if (!g) return null;
                    if (g.state === "outside") return <span className="w-full text-[11px] text-slate-500">Google: {g.why}</span>;
                    if (g.state === "missing")
                      return (
                        <>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">Ingen Google-konto</span>
                          {!u.disabledAt && <CreateGoogleAccountButton userId={u.id} email={u.email} />}
                        </>
                      );
                    return (
                      <>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${g.state === "active" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{g.state === "active" ? "Google-konto åben" : "Google-konto lukket"}</span>
                        {g.state === "active" && u.id !== currentUser.id && <ResetGooglePasswordButton userId={u.id} email={u.email} />}
                        {g.state === "active" && u.id !== currentUser.id && !u.disabledAt && <ResendWelcomeButton userId={u.id} email={u.email} />}
                        {g.state === "active" && (
                          <form action={signOutGoogle.bind(null, u.id)}>
                            <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                              Log ud af Google
                            </button>
                          </form>
                        )}
                      </>
                    );
                  })()}
                  <form action={setUserActive.bind(null, u.id, Boolean(u.disabledAt))}>
                    <button type="submit" className={`rounded-lg px-3 py-1.5 text-xs font-medium ${u.disabledAt ? "border border-slate-300 text-slate-700 hover:bg-slate-50" : "bg-red-600 text-white hover:bg-red-700"}`}>
                      {u.disabledAt ? "Genaktivér" : "Deaktivér (stopper login med det samme)"}
                    </button>
                  </form>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-slate-500">
        {google
          ? `Google-konti styres herfra: Deaktivér lukker også Google-kontoen, Genaktivér åbner den igen, og "Nulstil adgangskode" viser en midlertidig kode, som de skal skifte ved første login. Administratorer i Google styres ikke fra Arpo.`
          : "Google Workspace er ikke koblet til Arpo endnu - så oprettes, lukkes og nulstilles Google-konti stadig i Google Admin (se docs/google-workspace.md)."}
      </p>

      <section className="rounded-lg border border-dashed border-slate-300 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Opret ny medarbejder</h2>
        <p className="mt-1 text-xs text-slate-500">Uden adgangskode logger de ind med Google på deres arbejdsmail (samme e-mail som her).</p>
        <form action={createUser} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <input name="name" placeholder="Navn" required className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <input name="email" type="email" placeholder="E-mail" required className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <input name="password" type="password" placeholder="Adgangskode (valgfri)" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <select name="role" defaultValue="SALES" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {TEAM_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {TEAM_ROLE_NAMES[r]}
                        </option>
                      ))}
          </select>
          <ExtraRoles id="new" value={[]} />
          <div className="flex items-center gap-2">
            <input type="checkbox" name="isCommissionBased" id="new-comm" defaultChecked />
            <label htmlFor="new-comm" className="text-xs font-medium text-slate-600">
              Provisionslønnet
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" name="canAccessBilling" id="new-billing" defaultChecked />
            <label htmlFor="new-billing" className="text-xs font-medium text-slate-600">
              Kan se Stats/Faktura
            </label>
          </div>
          <input
            type="number"
            step="0.1"
            name="commissionRate"
            placeholder="Provisionssats %"
            defaultValue={10}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
          <select name="payoutFrequency" defaultValue="MONTHLY" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {Object.entries(commissionFrequencyLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="col-span-2 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 sm:col-span-4"
          >
            Opret bruger
          </button>
        </form>
      </section>
    </div>
  );
}
