"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewFinalSettlement, reportCustomerStopped } from "@/lib/actions/deals";
import { useToast } from "@/components/toast";
import { formatDKK } from "@/lib/labels";

const NON_PAYMENT = "Misligholdt / inkasso";
type Preview = Extract<Awaited<ReturnType<typeof previewFinalSettlement>>, { ok: true }>;

/**
 * "Meld kunden stoppet": konkurs, lukket, misligholdt or something else, from a day. The sale is then counted only until
 * that day, and invoicing, Betalingsservice, reports and the tour stop. "Misligholdt / inkasso" can also send one final
 * invoice with the rest of the binding and mark the unpaid invoices as handed to debt collection - and that part can be
 * done later on a customer already stopped for it (settleOnly). Admin only (checked on the server too).
 */
export function StopCustomerButton({ dealId, today, settleOnly = false }: { dealId: string; today: string; settleOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(settleOnly ? NON_PAYMENT : "Konkurs");
  const [day, setDay] = useState(today);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const showToast = useToast();
  const nonPayment = reason === NON_PAYMENT;

  useEffect(() => {
    if (!open || !nonPayment) return;
    let live = true;
    previewFinalSettlement(dealId, day).then((r) => {
      if (!live) return;
      setPreview(r.ok ? r : null);
      setPreviewError(r.ok ? null : r.error);
    });
    return () => {
      live = false;
    };
  }, [open, nonPayment, dealId, day]);

  const canInvoice = Boolean(preview && preview.approved && preview.total > 0);
  return (
    <div className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-md border border-rose-300 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50">
        {settleOnly ? "Slutfaktura / inkasso" : "Meld konkurs/stoppet"}
      </button>
      {open && (
        <form
          className="absolute right-0 top-full z-20 mt-2 w-96 space-y-3 rounded-lg border border-rose-200 bg-white p-4 text-left shadow-lg"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            startTransition(async () => {
              const r = await reportCustomerStopped(dealId, f);
              if (!r.ok) {
                showToast(r.error);
                router.refresh();
                return;
              }
              showToast(r.message ?? "Kunden er meldt stoppet - salget tæller nu kun til den dag.");
              setOpen(false);
              router.refresh();
            });
          }}
        >
          {settleOnly ? (
            <input type="hidden" name="reason" value={NON_PAYMENT} />
          ) : (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hvorfor</label>
              <select name="reason" required value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                <option>Konkurs</option>
                <option>Lukket/ophørt</option>
                <option>{NON_PAYMENT}</option>
                <option>Andet</option>
              </select>
            </div>
          )}
          {settleOnly ? (
            <input type="hidden" name="stoppedOn" value={day} />
          ) : (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{nonPayment ? "Aftalen ophæves pr." : "Stoppet pr."}</label>
              <input type="date" name="stoppedOn" required value={day} onChange={(e) => setDay(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
          )}

          {nonPayment && (
            <div className="space-y-2 rounded-md bg-rose-50/60 p-3 text-sm">
              {previewError && <p className="text-xs text-red-700">{previewError}</p>}
              {preview && (
                <>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="finalInvoice" defaultChecked={canInvoice} disabled={!canInvoice} className="mt-0.5 h-4 w-4" />
                    <span>
                      <span className="font-medium text-slate-900">Hæv aftalen og fakturér resten</span>
                      <span className="block text-xs text-slate-600">Én slutfaktura i Dinero, dateret i dag med 8 dages betaling:</span>
                    </span>
                  </label>
                  {preview.lines.length ? (
                    <ul className="ml-6 space-y-0.5 text-xs text-slate-700">
                      {preview.lines.map((l) => (
                        <li key={l.description} className="flex justify-between gap-2">
                          <span>{l.description}</span>
                          <span className="money shrink-0">{formatDKK(l.amount)}</span>
                        </li>
                      ))}
                      <li className="flex justify-between gap-2 border-t border-rose-200 pt-0.5 font-semibold">
                        <span>I alt ekskl. moms</span>
                        <span className="money">{formatDKK(preview.total)}</span>
                      </li>
                    </ul>
                  ) : (
                    <p className="ml-6 text-xs text-slate-600">Der er ikke mere at fakturere.</p>
                  )}
                  {!preview.approved && <p className="ml-6 text-xs text-amber-700">Teksten på slutfakturaen er ikke godkendt endnu, så den kan ikke sendes.</p>}
                  {preview.oldTerms && (
                    <p className="ml-6 text-xs text-amber-700">
                      Kunden skrev under før de nye betalingsvilkår. Deres kontrakt siger kun &quot;det resterende beløb for den løbende periode&quot;. Overvej at få en advokat til at se på kravet om hele restbindingen.
                    </p>
                  )}
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="debtCollection" defaultChecked className="mt-0.5 h-4 w-4" />
                    <span>
                      <span className="font-medium text-slate-900">Marker ubetalte fakturaer som sendt til inkasso</span>
                      <span className="block text-xs text-slate-600">{preview.unpaid} ubetalte nu, plus slutfakturaen. Selve inkassosagen sendes som I plejer.</span>
                    </span>
                  </label>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Note (valgfri)</label>
            <textarea name="note" rows={2} maxLength={1000} placeholder={nonPayment ? "Fx inkassobureau, sagsnummer" : "Fx kurator, sagsnummer"} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          </div>
          {!settleOnly && <p className="text-xs text-slate-500">Fra den dag: ingen fakturaer eller Betalingsservice, touren lukkes, og salget tæller kun til den dag.{nonPayment ? "" : " Fakturaer, der allerede er sendt, håndteres i hånden."}</p>}
          <button disabled={pending} className="w-full rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
            {pending ? "Gemmer …" : settleOnly ? "Udfør" : "Meld kunden stoppet"}
          </button>
        </form>
      )}
    </div>
  );
}
