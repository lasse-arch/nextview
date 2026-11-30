"use client";

import { useState } from "react";

/**
 * A Google account's temporary password, shown once to the admin (the welcome mail to their own e-mail has it too) - never
 * saved. Google makes the person choose their own the first time they log in.
 */
export function TempPasswordPanel({ email, password, note, onClose }: { email: string; password: string; /** What happened to the welcome mail. */ note?: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-base font-semibold text-slate-900">Midlertidig adgangskode</h2>
        <p className="mt-1 text-sm text-slate-600">
          Til <b>{email}</b>. Send den videre på en sikker måde, fx sms. De skal vælge deres egen adgangskode, første gang de logger ind.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <code className="flex-1 select-all rounded-lg bg-slate-100 px-3 py-2 font-mono text-base tracking-wide text-slate-900">{password}</code>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(password).then(() => setCopied(true))}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
          >
            {copied ? "Kopieret" : "Kopiér"}
          </button>
        </div>
        {note && <p className="mt-2 text-sm text-slate-700">{note}</p>}
        <p className="mt-2 text-xs text-amber-700">Koden vises kun nu. Luk du vinduet, kan den ikke ses igen - så må du nulstille igen.</p>
        <p className="mt-1 text-xs text-slate-500">Log ind på https://mail.google.com med {email} og koden. Bagefter logger de ind i Arpo med &quot;Log ind med Google&quot;.</p>
        <button type="button" onClick={onClose} className="mt-4 w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white">
          Luk
        </button>
      </div>
    </div>
  );
}
