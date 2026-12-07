import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { guardReview, reviewOf } from "@/lib/sites/review-db";
import { pageTexts } from "@/lib/sites/review";
import { pageLabel, type SiteContent } from "@/lib/sites/content";
import { SiteReviewPage } from "./review";

export const dynamic = "force-dynamic";

/*
 * Kundens gennemsyn før lancering: the customer goes through the version of
 * their new website we sent, page by page, on a phone and a computer - points
 * at what should change and writes, corrects texts on the page itself or in
 * the list of all texts, sees what happened to each thing they wrote, and
 * approves page by page and at last the whole site. /gennemsyn/<secret link>
 * is for anyone it was given to (feedback only); /gennemsyn/kunde-<siteId> is
 * the customer's own login, where the one who may approve approves. Closed to
 * Google. See lib/sites/review-db.ts.
 */

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const access = await guardReview((await params).key);
  return { title: access ? `Gennemsyn: ${access.site.name}` : "Gennemsyn", robots: { index: false, follow: false } };
}

export default async function ReviewPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const access = await guardReview(key);
  if (!access) {
    // Their own login's address without being logged in (or logged out since): log in, and back here.
    if (/^kunde-[a-z0-9]{20,40}$/.test(key)) redirect(`/login?next=${encodeURIComponent(`/gennemsyn/${key}`)}`);
    notFound();
  }
  const { review, feedback } = await reviewOf(access.site.id);
  const v = review ? await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: access.site.id, number: review.version } }, select: { content: true } }) : null;
  const content = v?.content as unknown as SiteContent | undefined;
  const pages = (content?.pages ?? []).map((p) => ({ slug: p.slug, label: pageLabel(p), texts: pageTexts(content!, p.slug) }));
  return (
    <SiteReviewPage
      k={key}
      site={{ id: access.site.id, name: access.site.name }}
      via={access.via}
      canApprove={access.canApprove}
      who={access.who}
      review={review}
      pages={pages}
      // What the customer sees of each: never the picture, which is for the team.
      feedback={feedback.map((f) => ({ ...f, hasImage: false }))}
    />
  );
}
