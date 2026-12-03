import { hasSigned } from "@/lib/deal-archive";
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
export default async function AddOnContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ret?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const { ret } = await searchParams;
  const deal = await prisma.deal.findUnique({ where: { id }, include: { addOns: { where: { contractStatus: "SIGNED" }, select: { soldProduct: true, saleAmount: true } } } });
  if (!deal) notFound();
  if (!hasSigned(deal)) redirect(`/arpo/deals/${deal.id}`);

  // "Ret og send igen": a tillægskontrakt sent but not signed yet - its terms to start from. Only the deal's seller, the
  // one who sent it, or an admin (as for withdrawing it); sending the corrected one withdraws it (actions/add-ons.ts).
  const editing = ret
    ? await prisma.contractAddOn.findFirst({ where: { id: String(ret), dealId: deal.id, contractStatus: { in: ["SENT", "VIEWED"] } }, select: { id: true, products: true, soldProduct: true, sentById: true, viewedAt: true } })
    : null;
  if (ret && (!editing || (user.role !== "ADMIN" && user.id !== deal.ownerId && user.id !== editing.sentById))) redirect(`/arpo/deals/${deal.id}`);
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

  const startFrom = editing ? (editing.products as unknown as ContractProducts) : initialProducts;
  return (
    <div>
      <p className="text-sm text-slate-500">
        <Link href={`/arpo/deals/${deal.id}`} className="hover:underline">
          ← Tilbage til {dealName(deal)}
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">{editing ? `Ret tillægskontrakten til ${dealName(deal)}` : `Tilføj produkt til ${dealName(deal)}`}</h1>
      {editing && (
        <p className="mt-2 max-w-3xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Du retter tillægskontrakten ({editing.soldProduct}), som blev sendt{editing.viewedAt ? " og er åbnet af kunden" : ""}. Når du sender den rettede, trækkes den gamle tilbage - kundens gamle link holder op med at virke, og de får en ny mail med den rettede kontrakt.
        </p>
      )}
      <p className="mt-1 max-w-3xl text-sm text-slate-500">
        En ny kontrakt med kun det, der tilføjes, og sin egen binding. Kunden har allerede {deal.soldProduct ?? "en aftale"}
        {deal.saleAmount ? ` (${formatDKK(deal.saleAmount)} pr. md.)` : ""}
        {deal.addOns.length ? ` og ${deal.addOns.map((a) => a.soldProduct).join(", ")}` : ""} - det fortsætter uændret. Det nye produkt faktureres fra den dag, det sættes live på dealen, på samme faktura som resten. Kontrakten sendes til <span className="font-medium">{deal.contactEmail}</span>.
      </p>
      <div className="mt-6 max-w-3xl">
        <ContractBuilderForm dealId={deal.id} initialProducts={startFrom} addOn replaces={editing?.id} />
      </div>
    </div>
  );
}
