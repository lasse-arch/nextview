"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buildAndSendContract } from "@/lib/actions/docuseal";
import { buildAndSendAddOn } from "@/lib/actions/add-ons";
import { formatDKK } from "@/lib/labels";
import { computeSetupTotal, computeMonthlyTotal, type ContractProducts } from "@/lib/contract-template-data";
import { TourPriceFields } from "./tour-price-fields";

function NumberField({
  label,
  value,
  onChange,
  min = 0,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
}) {
  // A plain controlled `value={value}` re-fills the field with "0" on every
  // keystroke that empties it (onChange(0) fires immediately), making it
  // impossible to actually clear the number to type a new one. Tracking the
  // raw text separately lets the field sit empty while typing; it only
  // resyncs from the numeric value when that value changed for some other
  // reason (e.g. a reset elsewhere), not from this field's own edits.
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (parseFloat(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div>
      <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</label>
      <input
        type="number"
        min={min}
        step="1"
        value={text}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          if (raw === "") return;
          const parsed = Math.round(parseFloat(raw));
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        onBlur={() => {
          const parsed = Math.round(parseFloat(text));
          const clamped = Number.isFinite(parsed) ? Math.max(min, parsed) : min;
          setText(String(clamped));
          onChange(clamped);
        }}
        onWheel={(e) => e.currentTarget.blur()}
        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      />
    </div>
  );
}

function ProductCard({
  title,
  selected,
  onToggle,
  children,
}: {
  title: string;
  selected: boolean;
  onToggle: (selected: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-4 ${selected ? "border-slate-300 bg-white" : "border-slate-200 bg-slate-50"}`}>
      <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input
          type="checkbox"
          checked={selected}
          onChange={(e) => onToggle(e.target.checked)}
          className="shrink-0"
        />
        <span>{title}</span>
      </div>
      {selected && <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>}
    </div>
  );
}

export function ContractBuilderForm({
  dealId,
  initialProducts,
  addOn = false,
  replaces,
}: {
  dealId: string;
  initialProducts: ContractProducts;
  /** A tillægskontrakt: one more product on a customer whose contract is signed (actions/add-ons.ts). */
  addOn?: boolean;
  /** "Ret og send igen": the unsigned tillægskontrakt this one corrects (withdrawn when this is sent). */
  replaces?: string;
}) {
  const router = useRouter();
  const [products, setProducts] = useState<ContractProducts>(initialProducts);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const monthlyTotal = useMemo(() => computeMonthlyTotal(products), [products]);
  const setupTotal = useMemo(() => computeSetupTotal(products), [products]);

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = addOn ? await buildAndSendAddOn(dealId, products, replaces) : await buildAndSendContract(dealId, products);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if ("warning" in result && result.warning) alert(result.warning);
        router.push(`/arpo/deals/${dealId}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Der opstod en fejl.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <ProductCard
          title="Nextview360 Tour (360° virtuel rundvisning)"
          selected={products.nextviewTour.selected}
          onToggle={(selected) => setProducts((p) => ({ ...p, nextviewTour: { ...p.nextviewTour, selected } }))}
        >
          <TourPriceFields tour={products.nextviewTour} onChange={(nextviewTour) => setProducts((p) => ({ ...p, nextviewTour }))} />
        </ProductCard>

        <ProductCard
          title="Hjemmeside"
          selected={products.hjemmeside.selected}
          onToggle={(selected) => setProducts((p) => ({ ...p, hjemmeside: { ...p.hjemmeside, selected } }))}
        >
          <NumberField
            label="Etableringspris (engangs, DKK)"
            value={products.hjemmeside.setupFee}
            onChange={(setupFee) => setProducts((p) => ({ ...p, hjemmeside: { ...p.hjemmeside, setupFee } }))}
          />
          <NumberField
            label="Pris pr. måned (DKK)"
            value={products.hjemmeside.price}
            onChange={(price) => setProducts((p) => ({ ...p, hjemmeside: { ...p.hjemmeside, price } }))}
          />
        </ProductCard>

        <ProductCard
          title="Drone-optagelse"
          selected={products.droneOptagelse.selected}
          onToggle={(selected) => setProducts((p) => ({ ...p, droneOptagelse: { ...p.droneOptagelse, selected } }))}
        >
          <NumberField
            label="Etableringspris (engangs, DKK)"
            value={products.droneOptagelse.setupFee}
            onChange={(setupFee) => setProducts((p) => ({ ...p, droneOptagelse: { ...p.droneOptagelse, setupFee } }))}
          />
        </ProductCard>

        <ProductCard
          title="Visitkort med QR-kode"
          selected={products.visitkort.selected}
          onToggle={(selected) => setProducts((p) => ({ ...p, visitkort: { ...p.visitkort, selected } }))}
        >
          <NumberField
            label="Antal"
            value={products.visitkort.quantity}
            onChange={(quantity) => setProducts((p) => ({ ...p, visitkort: { ...p.visitkort, quantity } }))}
            min={1}
          />
          <NumberField
            label="Etableringspris (engangs, DKK)"
            value={products.visitkort.setupFee}
            onChange={(setupFee) => setProducts((p) => ({ ...p, visitkort: { ...p.visitkort, setupFee } }))}
          />
        </ProductCard>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-lg border border-slate-200 bg-white p-4">
        <NumberField
          label="Binding (måneder)"
          value={products.bindingMonths}
          onChange={(bindingMonths) => setProducts((p) => ({ ...p, bindingMonths }))}
          min={1}
        />
        {/* Not renewed automatically: the contract has no notice period - so neither has the form. */}
        {products.autoRenew !== false ? (
          <NumberField
            label="Opsigelsesvarsel (måneder)"
            value={products.noticeMonths}
            onChange={(noticeMonths) => setProducts((p) => ({ ...p, noticeMonths }))}
            min={1}
          />
        ) : (
          <p className="self-end pb-2 text-xs text-slate-500">Intet opsigelsesvarsel - aftalen ophører ved bindingsperiodens udløb.</p>
        )}
        {/* How long each automatic renewal is - as long as the binding unless changed (e.g. 36 months, then 12 at a time). */}
        {products.autoRenew !== false && (
          <div>
            <NumberField
              label="Forlængelse (måneder)"
              value={products.renewalMonths ?? products.bindingMonths}
              onChange={(renewalMonths) => setProducts((p) => ({ ...p, renewalMonths }))}
              min={1}
            />
            <p className="mt-1 text-xs text-slate-500">
              {(products.renewalMonths ?? products.bindingMonths) === products.bindingMonths
                ? "Forlænges med samme periode som bindingen."
                : `Efter de ${products.bindingMonths} måneder forlænges aftalen med ${products.renewalMonths} måneder ad gangen.`}
            </p>
          </div>
        )}
        {/* The monthly price once the binding is over - the same as now unless changed (e.g. 1.200 kr., then 900 kr.). */}
        {products.autoRenew !== false && monthlyTotal > 0 && (
          <div>
            <NumberField
              label="Månedlig pris ved forlængelse (DKK)"
              value={products.renewalPrice ?? monthlyTotal}
              onChange={(renewalPrice) => setProducts((p) => ({ ...p, renewalPrice }))}
            />
            <p className="mt-1 text-xs text-slate-500">
              {(products.renewalPrice ?? monthlyTotal) === monthlyTotal ? (
                "Samme månedlige pris som i bindingsperioden."
              ) : (
                <>
                  {`${formatDKK(monthlyTotal)} om måneden i bindingen, derefter ${formatDKK(products.renewalPrice ?? 0)} om måneden. `}
                  <button type="button" className="font-medium text-blue-600 hover:underline" onClick={() => setProducts((p) => ({ ...p, renewalPrice: undefined }))}>
                    Brug samme pris
                  </button>
                </>
              )}
            </p>
          </div>
        )}
        <div className="col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Yderligere betingelser (fritekst, valgfri)</label>
          <textarea
            value={products.additionalTerms}
            onChange={(e) => setProducts((p) => ({ ...p, additionalTerms: e.target.value }))}
            rows={6}
            placeholder="Fritekst - kan sagtens være 100-250 ord, boksen på selve kontrakten vokser automatisk med teksten."
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <label className="col-span-2 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={!products.establishmentOnApproval}
            onChange={(e) => setProducts((p) => ({ ...p, establishmentOnApproval: !e.target.checked }))}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            <span className="font-medium text-slate-800">Etablering faktureres ved underskrift</span>
            <span className="block text-xs text-slate-500">
              {addOn
                ? "Slå fra, hvis kunden er lovet, at etableringen først faktureres, når produktet er leveret - så står det i kontrakten, og Arpo venter med at fakturere den, til produktet sættes live på dealen."
                : <>Slå fra, hvis kunden er lovet, at etableringen først faktureres, når produktet er leveret, og de er
              tilfredse - så står det i kontrakten, og Arpo venter med at fakturere den, til I trykker &quot;Kunden er
              tilfreds&quot; på dealen.</>}
            </span>
          </span>
        </label>
        <label className="col-span-2 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={products.autoRenew !== false}
            onChange={(e) => setProducts((p) => ({ ...p, autoRenew: e.target.checked }))}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            <span className="font-medium text-slate-800">Forlænges automatisk</span>
            <span className="block text-xs text-slate-500">
              {addOn
                ? "Aftalen fortsætter med en ny periode, til den bliver opsagt. Slå fra, hvis den skal ophøre, når bindingsperioden er slut - så står det i kontrakten (uden opsigelsesvarsel), og Arpo stopper faktureringen af produktet ved udløb."
                : <>Aftalen fortsætter med en ny periode, til den bliver opsagt. Slå fra, hvis aftalen skal ophøre, når
              bindingsperioden er slut - så står det i kontrakten (uden opsigelsesvarsel), Arpo stopper faktureringen ved
              udløb, og sælgeren får en opgave 3 måneder før om at tale med kunden om at forlænge.</>}
            </span>
          </span>
        </label>
        {!addOn && (
        <div className="col-span-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={Boolean(products.reviewer)}
              onChange={(e) => setProducts((p) => ({ ...p, reviewer: e.target.checked ? { name: "", email: "" } : null }))}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <span className="font-medium text-slate-800">Send også til gennemsyn</span>
              <span className="block text-xs text-slate-500">
                En person mere får kontrakten som PDF i en mail fra din Gmail til gennemlæsning - med besked om, at
                kontrakten til underskrift er sendt til kontaktpersonen. Kun kontaktpersonen skriver under.
              </span>
            </span>
          </label>
          {products.reviewer && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                value={products.reviewer.name}
                onChange={(e) => setProducts((p) => ({ ...p, reviewer: { name: e.target.value, email: p.reviewer?.email ?? "" } }))}
                placeholder="Navn"
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                value={products.reviewer.email}
                onChange={(e) => setProducts((p) => ({ ...p, reviewer: { name: p.reviewer?.name ?? "", email: e.target.value } }))}
                placeholder="E-mail"
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}
        </div>
        )}
        <label className="col-span-2 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={products.referenceUse !== false}
            onChange={(e) => setProducts((p) => ({ ...p, referenceUse: e.target.checked }))}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            <span className="font-medium text-slate-800">Må bruges som reference (afsnit 7)</span>
            <span className="block text-xs text-slate-500">
              Vi må vise kundens tour, billeder, video, navn og logo i vores markedsføring og på vores hjemmeside. Slå
              fra, hvis kunden ikke vil bruges som reference - så kommer afsnittet ikke med i kontrakten.
            </span>
          </span>
        </label>
        <div className="col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Kontraktsprog</label>
          <div className="mt-1 flex rounded-md border border-slate-300 text-sm">
            <button
              type="button"
              onClick={() => setProducts((p) => ({ ...p, language: "da" }))}
              className={`flex-1 rounded-l-md px-3 py-2 ${
                products.language === "da" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Dansk
            </button>
            <button
              type="button"
              onClick={() => setProducts((p) => ({ ...p, language: "en" }))}
              className={`flex-1 rounded-r-md px-3 py-2 ${
                products.language === "en" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              English
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-300 bg-slate-50 p-4">
        <h2 className="text-sm font-semibold text-slate-900">Overblik</h2>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">Samlet etableringspris (engangs)</dt>
            <dd className="money font-medium text-slate-900">{formatDKK(setupTotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Samlet månedlig pris</dt>
            <dd className="money font-medium text-slate-900">{formatDKK(monthlyTotal)}</dd>
          </div>
          {products.autoRenew !== false && monthlyTotal > 0 && products.renewalPrice != null && products.renewalPrice !== monthlyTotal && (
            <div className="flex justify-between">
              <dt className="text-slate-600">Månedlig pris ved forlængelse</dt>
              <dd className="money font-medium text-slate-900">{formatDKK(products.renewalPrice)}</dd>
            </div>
          )}
        </dl>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={handleSubmit}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {pending ? "Sender…" : replaces ? "Send den rettede tillægskontrakt" : addOn ? "Send tillægskontrakt til underskrift" : "Send kontrakt til underskrift"}
        </button>
      </div>
    </div>
  );
}
