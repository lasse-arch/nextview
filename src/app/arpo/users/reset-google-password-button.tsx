"use client";

import { useState, useTransition } from "react";
import { createGoogleAccount, resendWelcomeMail, resetGooglePassword } from "@/lib/actions/users";
import { TempPasswordPanel } from "@/components/temp-password-panel";

/** "Nulstil adgangskode" (admins): a new temporary password, shown on the screen once. */
export function ResetGooglePasswordButton({ userId, email }: { userId: string; email: string }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Nulstil adgangskoden til ${email}? Den nuværende holder op med at virke med det samme.`)) return;
          start(async () => {
            setError(null);
            const r = await resetGooglePassword(userId);
            if (r.ok) setShown({ email: r.email, password: r.password });
            else setError(r.error);
          });
        }}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {pending ? "Nulstiller …" : "Nulstil adgangskode"}
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
      {shown && <TempPasswordPanel email={shown.email} password={shown.password} onClose={() => setShown(null)} />}
    </>
  );
}

/** "Opret Google-konto" (admins): an account on their Arpo e-mail, with a first password shown on the screen once. */
export function CreateGoogleAccountButton({ userId, email }: { userId: string; email: string }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useState<{ email: string; password: string; note?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Opret Google-kontoen ${email}?`)) return;
          start(async () => {
            setError(null);
            const r = await createGoogleAccount(userId);
            if (r.ok) setShown({ email: r.email, password: r.password, note: r.note });
            else setError(r.error);
          });
        }}
        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
      >
        {pending ? "Opretter …" : "Opret Google-konto"}
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
      {shown && <TempPasswordPanel email={shown.email} password={shown.password} note={shown.note} onClose={() => setShown(null)} />}
    </>
  );
}

/** "Send velkomstmail igen" (admins): a new first password, in the welcome mail to their own e-mail - and shown here once. */
export function ResendWelcomeButton({ userId, email }: { userId: string; email: string }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useState<{ email: string; password: string; note?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Send velkomstmailen igen til ${email}? Der laves en ny midlertidig adgangskode, og den gamle holder op med at virke.`)) return;
          start(async () => {
            setError(null);
            const r = await resendWelcomeMail(userId);
            if (r.ok) setShown({ email: r.email, password: r.password, note: r.note });
            else setError(r.error);
          });
        }}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {pending ? "Sender …" : "Send velkomstmail igen"}
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
      {shown && <TempPasswordPanel email={shown.email} password={shown.password} note={shown.note} onClose={() => setShown(null)} />}
    </>
  );
}
