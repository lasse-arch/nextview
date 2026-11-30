"use client";

import { useState, useTransition } from "react";
import { resetGooglePassword } from "@/lib/actions/users";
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
