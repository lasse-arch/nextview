"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { activateAccess } from "@/lib/actions/hr";
import { TempPasswordPanel } from "@/components/temp-password-panel";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none";
const label = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const btn = "rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-40";

/** "Giv adgang til Arpo" - and the Google account made too: its temporary password is shown here once, to pass on. */
export function ActivateAccessForm({ employeeId, googleReady, hint }: { employeeId: string; googleReady: boolean; hint: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shown, setShown] = useState<{ email: string; password: string; note?: string } | null>(null);
  const router = useRouter();
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        start(async () => {
          setError(null);
          const r = await activateAccess(employeeId, f);
          if (!r.ok) return setError(r.error);
          setMessage(r.message);
          if (r.google) setShown(r.google);
          else router.refresh();
        });
      }}
      className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4"
    >
      <label className="min-w-[260px] flex-1">
        <span className={label}>Arbejds-mail (Google-kontoen)</span>
        <input name="workEmail" type="email" placeholder="fornavn@nextview360.dk" className={input} />
      </label>
      <button disabled={pending} className={btn}>
        {pending ? "Giver adgang …" : "Giv adgang til Arpo"}
      </button>
      {googleReady && (
        <label className="flex w-full items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="createGoogle" defaultChecked />
          Opret Google-kontoen også - velkomstmailen med koden sendes til deres private e-mail, og koden vises også her
        </label>
      )}
      <p className="w-full text-xs text-slate-500">{hint}</p>
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
      {message && <p className="w-full text-sm text-emerald-700">{message}</p>}
      {shown && (
        <TempPasswordPanel
          email={shown.email}
          password={shown.password}
          note={shown.note}
          onClose={() => {
            setShown(null);
            router.refresh();
          }}
        />
      )}
    </form>
  );
}
