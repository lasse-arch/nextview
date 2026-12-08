import { parseContractProducts } from "@/lib/contract-template-data";

/*
 * Whether a deal has something to film: a Nextview360 Tour or a drone
 * filming in the signed contract. A deal with only a website (or SEO, or
 * visitkort) has nothing to film - so no mail asking for a filming date and
 * no "write the filming brief" to-do. Without a contract snapshot, the deal's
 * products decide; with neither, nothing is assumed to be filmed.
 */
export function needsFilming(contractProducts: unknown, items: { productType: string }[] = []): boolean {
  const p = parseContractProducts(contractProducts);
  if (p) return Boolean(p.nextviewTour?.selected || p.droneOptagelse?.selected);
  return items.some((i) => /tour|drone|matterport/i.test(i.productType));
}
