"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkAddOnStatus, setAddOnEnd, setAddOnLive, withdrawAddOn } from "@/lib/actions/add-ons";
import { formatDKK } from "@/lib/labels";

type AddOn = {
  id: string;
  soldProduct: string;
  status: "NONE" | "SENT" | "VIEWED" | "SIGNED" | "DECLINED" | "VOIDED";
  saleAmount: number;
  /** The monthly price after its binding, when it has one of its own. */
  renewalAmount: number | null;
  establishmentFee: number;
  bindingMonths: number;
  autoRenew: boolean;
  establishmentOnApproval: boolean;
  sentAt: string;
  sentBy: string;
  sentById: string;
  viewedAt: string | null;
  signedAt: string | null;
  liveAt: string | null;
  endDate: string | null;
  periodsInvoiced: boolean;
};

const STATUS: Record<AddOn["status"], { text: string; cls: string }> = {
  NONE: { text: "Ikke sendt", cls: "bg-slate-100 text-slate-600" },
  SENT: { text: "Sendt", cls: "bg-amber-50 text-amber-700" },
  VIEWED: { text: "Åbnet", cls: "bg-amber-50 text-amber-700" },
  SIGNED: { text: "Underskrevet", cls: "bg-emerald-50 text-emerald-700" },
  DECLINED: { text: "Afvist", cls: "bg-red-50 text-red-700" },
  VOIDED: { text: "Udløbet", cls: "bg-slate-100 text-slate-600" },
};

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const plusMonths = (ymd: string, m: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
};

/**
 * "Tillægskontrakter" under the deal's contract: one more product for a customer who's already signed (e.g. a website
 * on top of the tour) - its own contract and binding, on the same customer. Each product gets its own live date: its
 * monthly price is billed from there for its binding, on the same invoices as the rest.
 */
export function AddOnsSection({
  dealId,
  addOns,
  canAdd,
  canEdit,
  isAdmin,
  currentUserId,
  mainLiveAt,
}: {
  dealId: string;
  addOns: AddOn[];
  canAdd: boolean;
  canEdit: boolean;
  isAdmin: boolean;
  currentUserId: string | null;
  mainLiveAt: string | null;
}) {
  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
      <h3 className="text-sm font-semibold text-slate-900">Tilføjede produkter</h3>
      <p className="mt-1 text-xs text-slate-500">
        {mainLiveAt ? `Første kontrakt faktureres fra ${day(mainLiveAt)}.` : "Første kontrakt faktureres fra den dag, dealen sættes Live."} Et nyt produkt får sin egen kontrakt og binding og faktureres fra sin egen live-dato, på samme faktura som resten.
      </p>
      <div className="mt-3 space-y-3">
        {addOns.map((a) => (
          <AddOnCard key={a.id} dealId={dealId} addOn={a} canEdit={canEdit || a.sentById === currentUserId} isAdmin={isAdmin} />
        ))}
      </div>
      {canAdd && (
        <Link href={`/arpo/deals/${dealId}/contract/tillaeg`} className="mt-3 block w-full rounded-md border border-slate-300 px-3 py-2 text-center text-sm font-medium hover:bg-slate-50">
          + Tilføj produkt (ny kontrakt)
        </Link>
      )}
    </div>
  );
}

function AddOnCard({ dealId, addOn: a, canEdit, isAdmin }: { dealId: string; addOn: AddOn; canEdit: boolean; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [live, setLive] = useState(a.liveAt ?? "");
  const [end, setEnd] = useState(a.endDate ?? "");
  const run = (fn: () => Promise<{ ok: true; text?: string } | { ok: false; error: string }>) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? (r.text ?? null) : r.error);
      if (r.ok) router.refresh();
    });
  const waiting = a.status === "SENT" || a.status === "VIEWED";
  const s = STATUS[a.status];

  return (
    <div className="rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium text-slate-900">{a.soldProduct}</p>
          <p className="text-xs text-slate-500">
            {formatDKK(a.saleAmount)} pr. md., {a.bindingMonths} mdr. binding{a.renewalAmount != null ? `, derefter ${formatDKK(a.renewalAmount)} pr. md.` : ""}{a.establishmentFee > 0 ? `, etablering ${formatDKK(a.establishmentFee)}` : ""}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.text}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Sendt {day(a.sentAt)} af {a.sentBy}
        {a.viewedAt && !a.signedAt ? `, åbnet ${day(a.viewedAt)}` : ""}
        {a.signedAt ? `, underskrevet ${day(a.signedAt)}` : ""}
      </p>

      {a.status === "SIGNED" && (
        <div className="mt-2 space-y-2">
          {a.liveAt ? (
            <p className="rounded-md bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">
              Live fra {day(a.liveAt)}. Faktureres derfra{a.endDate ? ` til og med ${day(a.endDate)}` : a.autoRenew ? ` (binding til ${day(plusMonths(a.liveAt, a.bindingMonths))}, fortsætter til den opsiges)` : ` til ${day(plusMonths(a.liveAt, a.bindingMonths))}`}.
            </p>
          ) : (
            <p className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
              Ikke live endnu. Månedsprisen faktureres først, når produktet sættes live.
              {a.establishmentFee > 0 ? (a.establishmentOnApproval ? " Etableringen venter også, som aftalt i kontrakten." : " Etableringen faktureres efter underskriften.") : ""}
            </p>
          )}
          {canEdit && !a.periodsInvoiced && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-600">Live fra</label>
              <input type="date" value={live} onChange={(e) => setLive(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-sm" />
              <button type="button" disabled={pending || !live || live === a.liveAt} onClick={() => run(() => setAddOnLive(a.id, live))} className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-40">
                {a.liveAt ? "Flyt" : "Sæt live"}
              </button>
              {a.liveAt && (
                <button type="button" disabled={pending} onClick={() => run(() => setAddOnLive(a.id, null))} className="text-xs text-slate-500 hover:underline">
                  Ikke live alligevel
                </button>
              )}
            </div>
          )}
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-600">Stopper</label>
              <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-sm" />
              <button type="button" disabled={pending || end === (a.endDate ?? "")} onClick={() => run(() => setAddOnEnd(a.id, end || null))} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium disabled:opacity-40">
                Gem
              </button>
            </div>
          )}
          <a href={`/api/deals/${dealId}/contract/download?tillaeg=${a.id}`} className="inline-block text-xs font-medium text-[#0071e3] hover:underline">
            Hent den underskrevne tillægskontrakt
          </a>
        </div>
      )}

      {waiting && canEdit && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Link href={`/arpo/deals/${dealId}/contract/tillaeg?ret=${a.id}`} className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800">
            Ret og send igen
          </Link>
          <button type="button" disabled={pending} onClick={() => run(() => checkAddOnStatus(a.id))} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-40">
            Tjek status hos DocuSeal
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const typed = window.prompt('Træk tillægskontrakten tilbage? Kundens link holder op med at virke. Skriv "slet" for at bekræfte.');
              if (typed !== null) run(() => withdrawAddOn(a.id, typed));
            }}
            className="rounded-md border border-red-200 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
          >
            Træk tilbage
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-xs text-slate-600">{msg}</p>}
    </div>
  );
}
