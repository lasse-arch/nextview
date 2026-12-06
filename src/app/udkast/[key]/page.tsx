import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { guardDesign, designOf } from "@/lib/sites/design-db";
import { designStatus } from "@/lib/sites/design";
import { DesignReview } from "./review";

export const dynamic = "force-dynamic";

/*
 * Designudkast for the customer: the design rounds of their new website - the
 * brief, the directions side by side on phones, each udkast - with notes on
 * the spot. /udkast/<secret link> is for anyone the link was given to (notes
 * only); /udkast/kunde-<siteId> is the customer's own login, where the one
 * who may approve answers. Closed to Google. See lib/sites/design-db.ts.
 */

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const access = await guardDesign((await params).key);
  return { title: access ? `Design: ${access.site.name}` : "Design", robots: { index: false, follow: false } };
}

export default async function DesignPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const access = await guardDesign(key);
  if (!access) {
    // Their own login's address without being logged in (or logged out since): log in, and back here.
    if (/^kunde-[a-z0-9]{20,40}$/.test(key)) redirect(`/login?next=${encodeURIComponent(`/udkast/${key}`)}`);
    notFound();
  }
  const { rounds, notes } = await designOf(access.site.id);
  return (
    <DesignReview
      k={key}
      site={{ id: access.site.id, name: access.site.name }}
      via={access.via}
      canApprove={access.canApprove}
      who={access.who}
      rounds={rounds}
      notes={notes}
      status={designStatus(rounds)}
    />
  );
}
