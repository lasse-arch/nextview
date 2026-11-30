import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dealName, formatDKK } from "@/lib/labels";
import { ContractBuilderForm } from "../new/contract-builder-form";
import type { ContractProducts } from "@/lib/contract-template-data";

export const metadata = { title: "Tilføj produkt" };

/**
 * "Tilføj produkt": a tillægskontrakt for a customer whose contract is already signed - the same contract builder, with
 * only the product(s) being added. Its own binding; billed on the same customer from the day it goes live.
 */
export default async function AddOnContractPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const deal = await prisma.deal.findUnique({ where: { id }, include: { addOns: { where: { contractStatus: "SIGNED" }, select: { soldProduct: true, saleAmount: true } } } });
  if (!deal) notFound();
  if (deal.contractStatus !== "SIGNED") redirect(`/arpo/deals/${deal.id}`);

  const has = deal.contractProducts as unknown as Partial<ContractProducts> | null;
  const initialProducts: ContractProducts = {
    nextviewTour: { selected: false, setupFee: 0, price: 0 },
    hjemmeside: { selected: false, setupFee: 0, price: 0 },
    droneOptagelse: { selected: false, setupFee: 0 },
    visitkort: { selected: false, setupFee: 0, quantity: 1 },
    bindingMonths: 36,
    noticeMonths: deal.noticePeriodMonths ?? 6,
    additionalTerms: "",
    language: has?.language ?? "da",
    referenceUse: has?.referenceUse,
  };

  return (
    <div>
      <p className="text-sm text-slate-500">
        <Link href={`/arpo/deals/${deal.id}`} className="hover:underline">
          ← Tilbage til {dealName(deal)}
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">Tilføj produkt til {dealName(deal)}</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-500">
        En ny kontrakt med kun det, der tilføjes, og sin egen binding. Kunden har allerede {deal.soldProduct ?? "en aftale"}
        {deal.saleAmount ? ` (${formatDKK(deal.saleAmount)} pr. md.)` : ""}
        {deal.addOns.length ? ` og ${deal.addOns.map((a) => a.soldProduct).join(", ")}` : ""} - det fortsætter uændret. Det nye produkt faktureres fra den dag, det sættes live på dealen, på samme faktura som resten. Kontrakten sendes til <span className="font-medium">{deal.contactEmail}</span>.
      </p>
      <div className="mt-6 max-w-3xl">
        <ContractBuilderForm dealId={deal.id} initialProducts={initialProducts} addOn />
      </div>
    </div>
  );
}
