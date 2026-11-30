"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reportCustomerStopped } from "@/lib/actions/deals";
import { useToast } from "@/components/toast";

/**
 * "Meld kunden stoppet": konkurs, lukket or something else, from a day. The sale is then counted only until that day,
 * and invoicing, Betalingsservice, reports and the tour stop. Admin only (checked on the server too).
 */
export function StopCustomerButton({ dealId, today }: { dealId: string; today: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const showToast = useToast();
  return (
    <div className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-md border border-rose-300 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50">
        Meld konkurs/stoppet
      </button>
      {open && (
        <form
          className="absolute right-0 top-full z-20 mt-2 w-80 space-y-3 rounded-lg border border-rose-200 bg-white p-4 text-left shadow-lg"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            startTransition(async () => {
              const r = await reportCustomerStopped(dealId, f);
              if (!r.ok) return showToast(r.error);
              showToast("Kunden er meldt stoppet - salget tæller nu kun til den dag.");
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hvorfor</label>
            <select name="reason" required defaultValue="Konkurs" className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
              <option>Konkurs</option>
              <option>Lukket/ophørt</option>
              <option>Andet</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Stoppet pr.</label>
            <input type="date" name="stoppedOn" required defaultValue={today} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Note (valgfri)</label>
            <textarea name="note" rows={2} maxLength={1000} placeholder="Fx kurator, sagsnummer" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <p className="text-xs text-slate-500">Fra den dag: ingen fakturaer eller Betalingsservice, touren lukkes, og salget tæller kun til den dag. Fakturaer, der allerede er sendt, håndteres i hånden.</p>
          <button disabled={pending} className="w-full rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
            {pending ? "Gemmer …" : "Meld kunden stoppet"}
          </button>
        </form>
      )}
    </div>
  );
}
