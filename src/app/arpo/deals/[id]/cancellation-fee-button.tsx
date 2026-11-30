"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { chargeCancellationFee } from "@/lib/actions/cancellation-fee";

/** "Kunden aflyste for sent": the fee from the contract (8 hours at 350 kr. excl. VAT) for a filming cancelled late. */
export function CancellationFeeButton({ dealId, defaultDay, problem, today }: { dealId: string; defaultDay: string; problem: string | null; today: string }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(defaultDay);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="mt-3">
      <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
        Kunden aflyste for sent
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="text-xs text-slate-600">Aflyst eller flyttet mindre end 12 timer før: én fuld arbejdsdag, 8 timer à 350 kr. = 2.800 kr. ekskl. moms, som det står i kontraktens afsnit 4. Fakturaen sendes fra Dinero med 8 dages betaling.</p>
          {problem ? (
            <p className="text-xs text-amber-700">{problem}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-600">Optagelsen var</label>
              <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-sm" />
              <button
                type="button"
                disabled={pending || !day}
                onClick={() =>
                  start(async () => {
                    const r = await chargeCancellationFee(dealId, day);
                    setMsg(r.ok ? r.text : r.error);
                    if (r.ok) router.refresh();
                  })
                }
                className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
              >
                {pending ? "Sender …" : "Send faktura på 2.800 kr."}
              </button>
            </div>
          )}
          {msg && <p className="text-xs text-slate-700">{msg}</p>}
        </div>
      )}
    </div>
  );
}
