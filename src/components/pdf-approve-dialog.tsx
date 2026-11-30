"use client";

import { useEffect } from "react";

/**
 * "Se og godkend kontrakten": the contract as it will be sent, full size, with "Godkend og send" - nothing is sent before
 * it's approved here.
 */
export function PdfApproveDialog({ src, title, onClose, onApprove, approveLabel, pending, error }: { src: string; title: string; onClose: () => void; onApprove: () => void; approveLabel: string; pending?: boolean; error?: string | null }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, pending]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/50 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          <a href={src} target="_blank" rel="noopener" className="ml-auto text-sm font-medium text-[#0071e3] hover:underline">
            Åbn i nyt vindue
          </a>
          <button type="button" onClick={onClose} disabled={pending} className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">
            Luk
          </button>
        </div>
        <iframe src={src} title={title} className="min-h-0 flex-1 bg-slate-100" />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3">
          {error && <p className="mr-auto text-sm text-red-600">{error}</p>}
          <button type="button" onClick={onClose} disabled={pending} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Ret noget først
          </button>
          <button type="button" onClick={onApprove} disabled={pending} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
            {pending ? "Sender …" : approveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
