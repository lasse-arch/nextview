"use client";

import { useRef, useState, useTransition } from "react";
import { PdfApproveDialog } from "@/components/pdf-approve-dialog";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none";
const label = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const btn = "rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-40";

/** "Se og godkend kontrakten": the employment contract opens as it will be sent; it goes out only when approved. */
export function EmploymentContractSend({ employeeId, defaultSickTo, sent, send }: { employeeId: string; defaultSickTo: string; sent: boolean; send: (f: FormData) => Promise<void> }) {
  const [sickTo, setSickTo] = useState(defaultSickTo);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={send} className="flex flex-wrap items-end gap-3">
      <label className="min-w-[220px] flex-1">
        <span className={label}>Sygemelding til</span>
        <input name="sickTo" value={sickTo} onChange={(e) => setSickTo(e.target.value)} maxLength={80} className={input} />
      </label>
      <button type="button" onClick={() => setOpen(true)} className={btn}>
        {sent ? "Se og send igen" : "Se og godkend kontrakten"}
      </button>
      {open && (
        <PdfApproveDialog
          src={`/api/hr/kontrakt?medarbejder=${encodeURIComponent(employeeId)}&syg=${encodeURIComponent(sickTo)}`}
          title="Ansættelseskontrakten, som den bliver sendt"
          approveLabel="Godkend og send til underskrift"
          pending={pending}
          onClose={() => setOpen(false)}
          onApprove={() => start(() => send(new FormData(form.current!)))}
        />
      )}
    </form>
  );
}
