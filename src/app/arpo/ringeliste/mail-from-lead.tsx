"use client";

import { useEffect, useState } from "react";
import { loadMailGenerator } from "@/lib/actions/mail-generator-load";
import type { MailGeneratorData } from "@/lib/mail-generator-data";
import { MailGenerator, type MailPreset } from "../mailgenerator/mail-generator";

/*
 * "Send mail" on a lead in the call list: the mail generator in a window over
 * the list, filled in with what the lead has (firm, person, e-mail, website,
 * the latest note from a call) - all of it can be changed before nextviewAI
 * writes, and the suggestion before it is sent. It goes from the seller's own
 * Gmail and is logged on the deal, as from Salg → Generator. What is being
 * written is kept in this browser per lead, so closing the window loses nothing.
 */

// Loaded once per visit to the list (the tours and signatures are the same for every lead).
let loading: Promise<MailGeneratorData> | null = null;

export function MailFromLead({ preset, onClose, onSent }: { preset: MailPreset; onClose: () => void; onSent: () => void }) {
  const [data, setData] = useState<MailGeneratorData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    loading ??= loadMailGenerator();
    loading.then(setData).catch(() => {
      loading = null;
      setFailed(true);
    });
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Mail til ${preset.company}`} className="w-full max-w-6xl rounded-2xl bg-slate-50 p-4 shadow-xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Mail til {preset.company}</h2>
            <p className="text-xs text-slate-500">Udfyldt fra ringelisten - ret det, du vil. Det, du skriver, bliver gemt, hvis du lukker.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Luk" className="rounded-full bg-white px-3 py-1 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200 hover:bg-slate-100">
            ✕
          </button>
        </div>
        {data ? (
          <MailGenerator {...data} preset={preset} embedded onSent={onSent} />
        ) : failed ? (
          <p className="text-sm text-red-600">Kunne ikke åbne mailgeneratoren. Prøv igen.</p>
        ) : (
          <div className="h-96 animate-pulse rounded-xl bg-white" />
        )}
      </div>
    </div>
  );
}
