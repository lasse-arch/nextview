import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentCustomer, getTeamUser, teamSeesTour } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";
import { logout } from "@/lib/actions/auth";
import { prisma } from "@/lib/db";
import { dealName, needsDeliveryLink } from "@/lib/labels";
import { tourUrl } from "@/lib/public-urls";
import { addDays, isYmd, todayDK, tourStats, type TourStats } from "@/lib/tour-stats";
import { shareOf, shown } from "@/lib/tour-share";
import { mergeShare, mergeStats } from "@/lib/merge-stats";
import { parseContractProducts } from "@/lib/contract-template-data";
import { CustomerReport, type ReportLook } from "@/app/arpo/tour-lab/[slug]/rediger/customer-report";
import { tourLooks } from "@/lib/tour-looks";
import { tourHeat, type HeatData } from "@/lib/tour-heat";
import type { TourConfig } from "@/app/arpo/tour-lab/tours/types";
import { startTargets } from "@/app/arpo/tour-lab/tours/places";
import { contestChests, deleteOldContestEntries } from "@/lib/tour-contest";
import { ContestPanel } from "./contest-panel";
import { PortalEmbeds } from "@/app/r/[token]/embeds";
import { PHONE, WELCOME_MAIL_SENDER } from "@/lib/welcome-mail";
import { LangToggle, LocationSwitcher, ReviewLauncher, TourThumb, ApproveTour, ReportMailChoice, PortalPeriod } from "./portal-ui";
import { periodText, type Period } from "@/lib/periods";
import { TourShare } from "./tour-share";
import { SitePlacement } from "./site-placement";
import { tourEmbeds, withSpacing } from "@/lib/tour-embeds";
import { EMBED_WORDS, TourEmbedList } from "@/components/tour-embed-list";
import { TEXT, type Lang } from "./text";
import { roleCan, type CustomerPerm, type DealAccess } from "@/lib/customer-roles";
import { EXAMPLE_ID, exampleDeals, exampleStats, exampleTour } from "@/lib/portal-example";
import { PortalUsers } from "./portal-users";
import { customerSeoOf } from "@/lib/sites/seo-customer";
import { googleDashboard, siteDashboard, type Range } from "@/lib/sites/customer-stats";
import { SiteDashboard } from "./site-dashboard";
import { SiteGoals } from "./site-goals";
import { SiteEditor, type EditorSite } from "./site-editor";
import { editableOf } from "@/lib/sites/site-edit";
import { editsOf } from "@/lib/sites/site-edit-db";
import { goalsOf } from "@/lib/sites/goals";
import { SiteReports } from "./site-reports";
import { SiteBackup } from "./site-backup";
import { backups, offsiteStatus } from "@/lib/backup";
import { textOf, type LaunchNumbers, type ReportNumbers } from "@/lib/sites/report-shared";
import { designStatus } from "@/lib/sites/design";
import type { SiteContent } from "@/lib/sites/content";
import { leadsOfSites } from "@/lib/sites/leads-db";
import { hasFeature } from "@/lib/sites/features";
import { policyUrlForSite, senderForSite } from "@/lib/sites/family-mail";
import { settingsOf, textsOf } from "@/lib/sites/family-mail-text";
import { FamilyMailEditor } from "@/components/family-mail-editor";
import { LeadBoard } from "@/components/lead-board";
import { portalUsers } from "@/lib/portal-users";
import { openLeadText } from "@/lib/sites/lead-crypt";
import { BusyProgress } from "@/components/busy-progress";

/*
 * The customer's own page, nextview360.dk/kunde - after logging in with the
 * link from their e-mail. Built like a merchant portal: a location picker at
 * the top (all locations together first, then each one), a menu (home,
 * statistics, the codes for their website, the contract, help), in Danish or
 * English. Only the deals the login was given access to in Arpo; invoices are
 * not here on purpose - they're e-mailed to the customer.
 * Everything is looked up from the login's own deals - the location in the
 * address is only ever picked from among those - so one customer can never
 * see another's.
 */

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Jeres side - Nextview360", robots: { index: false, follow: false } };

const PAGES = ["hjem", "tal", "henvendelser", "mails", "hjemmeside", "tips", "rettelser", "siden", "kontrakt", "brugere", "lodtraekning", "hjaelp"] as const;
type Page = (typeof PAGES)[number];

/**
 * Who the page is for: the logged-in customer - or, for an admin, "Se som
 * kunde" from a deal in Arpo (?som=<dealId>): exactly what that customer
 * sees (the deal and its locations, as access is given), with a bar saying so.
 */
async function viewer(som: string | undefined): Promise<{ dealIds: string[]; access: DealAccess[]; name: string | null; accountId: string | null; preview: { dealId: string } | null; example?: true; /** An admin on "Se som kunde": may do everything the owner may (lib/portal-admin.ts). */ admin?: boolean } | null> {
  // "Eksempel på kundeportalen" (Generator): the team only - a showcase tour with made-up numbers, nobody's real data.
  if (som === EXAMPLE_ID) {
    const user = await getTeamUser();
    if (!user || !(teamCan(user, "sales") || teamCan(user, "admin"))) redirect("/arpo");
    return { dealIds: [], access: [{ dealId: EXAMPLE_ID, role: "STAFF", canApprove: false }], name: "Mette", accountId: null, preview: { dealId: EXAMPLE_ID }, example: true };
  }
  const account = await getCurrentCustomer();
  if (account) {
    // "Sidst set" in Arpo's customer overview - at most one write every 10 minutes.
    if (!account.lastSeenAt || Date.now() - account.lastSeenAt.getTime() > 10 * 60_000) await prisma.customerAccount.update({ where: { id: account.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
    return { dealIds: account.deals.map((d) => d.dealId), access: account.deals, name: account.name, accountId: account.id, preview: null };
  }
  const user = await getTeamUser();
  if (!user) redirect("/api/auth/session-ended");
  // Admins see it as the owner; developers (tours) as staff - the tours, numbers and codes, never the contract, users or approving.
  const asOwner = teamCan(user, "admin");
  // Developers: only customers with a tour given to them.
  if (!som || (!asOwner && !(await teamSeesTour(null, som)))) redirect("/arpo");
  const deal = await prisma.deal.findUnique({ where: { id: som }, select: { id: true, contactName: true, branches: { select: { id: true } }, customerAccounts: { take: 1, orderBy: { createdAt: "asc" }, select: { account: { select: { name: true } } } } } });
  if (!deal) redirect("/arpo");
  // As the customer's owner sees it (the team's own look at everything).
  const dealIds = [deal.id, ...deal.branches.map((b) => b.id)];
  return { dealIds, access: dealIds.map((dealId) => ({ dealId, role: asOwner ? ("OWNER" as const) : ("STAFF" as const), canApprove: asOwner })), name: deal.customerAccounts[0]?.account.name ?? deal.contactName, accountId: null, preview: { dealId: deal.id }, admin: asOwner };
}

/**
 * A customer's published sites (on the deals given) with the last 30 days' numbers - and, for the deals in `withMessages`
 * only, the latest messages from the sites' forms - and their visibility in Google and AI answers from the SEO watch
 * (lib/sites/seo-customer.ts: their own numbers, never the team's notes). Never anything from another customer's deals: the ids come from the login.
 */
async function customerSites(dealIds: string[], withMessages: Set<string>, range: Range, lang: Lang) {
  if (!dealIds.length) return [];
  const rows = await prisma.site.findMany({ where: { dealId: { in: dealIds }, liveVersion: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, dealId: true, liveVersion: true, features: true } });
  return Promise.all(
    rows.map(async (s) => {
      const live = await prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: s.id, number: s.liveVersion! } }, select: { content: true } });
      const content = (live?.content ?? null) as unknown as SiteContent | null;
      const w = TEXT[lang].dash;
      const [dash, google, messages, seo, reports, goals] = await Promise.all([
        siteDashboard(s.id, content, range, { front: TEXT[lang].site.front, phone: w.phone, mail: w.mail, form: w.form }),
        googleDashboard(s.id, range).catch(() => null),
        s.dealId && withMessages.has(s.dealId)
          ? hasFeature(s, "crm")
            ? prisma.siteLead.count({ where: { siteId: s.id, status: "NEW" } }).then((n) => ({ crm: n, list: null }))
            : prisma.siteLead
                .findMany({ where: { siteId: s.id, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, name: true, email: true, phone: true, company: true, interest: true, message: true, page: true, createdAt: true } })
                .then((list) => ({ crm: null, list }))
          : Promise.resolve(null),
        customerSeoOf(s.id, content).catch(() => null),
        // Månedsrapporten: only what the team has read and approved.
        prisma.siteReport.findMany({ where: { siteId: s.id, status: "godkendt" }, orderBy: { month: "desc" }, take: 12, select: { id: true, month: true, text: true, numbers: true } }),
        // Mål: the active ones and those reached lately, with the team's line about them.
        goalsOf(s.id, content, true).catch(() => []),
      ]);
      return { id: s.id, name: s.name, domain: content?.domain ?? "", dash, google, messages, seo, goals, reports: reports.map((r) => ({ id: r.id, month: r.month, text: textOf(r.text), numbers: r.numbers as unknown as ReportNumbers | LaunchNumbers })) };
    })
  );
}

/** Whether the last copy of the backup to the other provider went well within the last two days. */
async function offsiteFresh() {
  const o = await offsiteStatus().catch(() => null);
  return Boolean(o?.ok && Date.now() - new Date(o.at).getTime() < 48 * 3_600_000);
}

const fmtDate = (d: Date, lang: Lang) => d.toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "short", year: "numeric" });

export default async function CustomerPage({ searchParams }: { searchParams: Promise<{ som?: string; sted?: string; side?: string; fra?: string; til?: string; periode?: string; tour?: string }> }) {
  const sp = await searchParams;
  const who = await viewer(sp.som);
  if (!who) redirect("/arpo");
  const example = who.example ? await exampleTour(sp.tour) : null;
  // An admin on "Se som kunde" acts as the owner: invites, the statistics mail, approving - the actions check it again on the server.
  const adminActs = Boolean(who.preview && who.admin && !example);
  const som = adminActs ? who.preview!.dealId : undefined;
  const readOnly = Boolean(who.preview) && !adminActs;
  if (who.example && !example) redirect("/arpo/generator?fane=kundeportal");

  const dealsQuery = () => prisma.deal.findMany({
    where: { id: { in: who.dealIds } },
    orderBy: { companyName: "asc" },
    select: {
      id: true,
      companyName: true,
      displayName: true,
      address: true,
      parentDealId: true,
      contractSignedAt: true,
      docusealSubmissionId: true,
      contractProducts: true,
      // Tillægskontrakter (one more product on the same agreement), once signed.
      addOns: { where: { contractStatus: "SIGNED", signedAt: { not: null } }, orderBy: { signedAt: "asc" }, select: { id: true, soldProduct: true, signedAt: true } },
      reportInterval: true,
      nextReportDueAt: true,
      invoiceEmail: true,
      contactEmail: true,
      websiteUrl: true,
      items: { where: { url: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, productType: true, location: true, url: true } },
      // Published tours - and one sent to them for review before it's published (only on Rettelser).
      tours: {
        where: { OR: [{ published: true }, { reviewSentAt: { not: null } }] },
        orderBy: { createdAt: "asc" },
        select: { slug: true, name: true, config: true, share: true, reviewToken: true, liveVersion: true, published: true, reviewSentAt: true, reviewApprovedAt: true },
      },
    },
  });
  type PortalDeals = Awaited<ReturnType<typeof dealsQuery>>;
  // The example: one made-up customer with the showcase tour - no real deal is read.
  const deals: PortalDeals = example ? (exampleDeals(example) as unknown as PortalDeals) : await dealsQuery();

  // Language: what they picked (a cookie), else the language of their contract.
  const picked = (await cookies()).get("nv360_lang")?.value;
  const lang: Lang = picked === "en" || picked === "da" ? picked : deals.some((d) => parseContractProducts(d.contractProducts)?.language === "en") ? "en" : "da";
  const t = TEXT[lang];

  // The locations, and which one is chosen (only ever one of their own).
  const many = deals.length > 1;
  const sted = many && deals.some((d) => d.id === sp.sted) ? sp.sted! : null;
  // What this login may do, per deal (src/lib/customer-roles.ts) - each page only shows the deals its role covers.
  const accessOf = new Map(who.access.map((a) => [a.dealId, a]));
  const canOn = (dealId: string, perm: CustomerPerm) => {
    const a = accessOf.get(dealId);
    return Boolean(a && roleCan(a, perm));
  };
  const PAGE_PERM: Partial<Record<Page, CustomerPerm>> = { tal: "stats", hjemmeside: "embed", tips: "embed", rettelser: "review", siden: "edit", kontrakt: "contract", brugere: "users" };
  // "Lodtrækning": only when one of their tours has a treasure chest with a draw (set below, once the tours are known).
  let hasContest = false;
  // "Henvendelser" (Mini-CRM, a tilvalg the team switches on per site): the messages from their published website's forms - visitors' personal data, so only
  // for a role that may see lists of people ("entries"), and only sites on their own deals.
  const leadSites = example
    ? []
    : await prisma.site.findMany({ where: { dealId: { in: deals.filter((d) => canOn(d.id, "entries")).map((d) => d.id) }, liveVersion: { not: null }, features: { has: "crm" } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, dealId: true, features: true, visitSettings: true } });
  // "Ret hjemmesiden": their published websites on deals where their role may send corrections ("edit").
  const editSiteRows = example
    ? []
    : await prisma.site.findMany({ where: { dealId: { in: deals.filter((d) => canOn(d.id, "edit")).map((d) => d.id) }, liveVersion: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, dealId: true, liveVersion: true } });
  // The example shows what's the same for every customer - never corrections, contract, users or draws (they'd be someone's).
  const EXAMPLE_PAGES: Page[] = ["hjem", "tal", "hjemmeside", "tips", "hjaelp"];
  const pageOk = (p: Page) => (example && !EXAMPLE_PAGES.includes(p) ? false : p === "lodtraekning" ? hasContest : p === "henvendelser" ? leadSites.length > 0 : p === "siden" ? editSiteRows.length > 0 : p === "mails" ? leadSites.some((x) => x.features.includes("besoeg")) : !PAGE_PERM[p] || deals.some((d) => canOn(d.id, PAGE_PERM[p]!)));
  const scope = sted ? deals.filter((d) => d.id === sted) : deals;
  const root = deals.find((d) => !d.parentDealId || !deals.some((x) => x.id === d.parentDealId)) ?? deals[0];
  // Several locations: the part of the name they all share ("Fitness United" for "Fitness United Grønlandstorvet",
  // "Fitness United Risskov" ...) - else the main deal's name, as before.
  const company = (deals.length > 1 && sharedName(deals.map(dealName))) || (root ? dealName(root) : (who.name ?? "Nextview360"));
  const href = (o: { side?: Page; sted?: string | null }) => {
    const q = new URLSearchParams();
    if (who.preview) q.set("som", who.preview.dealId);
    if (example) q.set("tour", example.slug);
    const s = o.sted === undefined ? sted : o.sted;
    if (s) q.set("sted", s);
    const p = o.side ?? page;
    if (p !== "hjem") q.set("side", p);
    const str = q.toString();
    return `/kunde${str ? `?${str}` : ""}`;
  };

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  // Their tours: ours (with numbers), and older ones still on explore (a link only).
  const allTours = scope.flatMap((d) =>
    d.tours.map((x) => ({ ...x, dealId: d.id, location: many ? dealName(d) : null, config: x.config as unknown as TourConfig, share: shareOf(x.share), url: tourUrl(x.slug, origin, x.liveVersion != null) }))
  );
  const reviewTours = example ? [] : allTours.filter((x) => canOn(x.dealId, "review"));
  // The treasure chests' draws they may see: the list (owners, staff) - or the number only (numbers only).
  const contestTours = example ? [] : allTours.flatMap((x) => (canOn(x.dealId, "entries") || canOn(x.dealId, "stats") ? contestChests(x.config).map((c) => ({ tour: x, chest: c, list: canOn(x.dealId, "entries") })) : []));
  hasContest = contestTours.length > 0;
  const asked: Page = (PAGES as readonly string[]).includes(sp.side ?? "") ? (sp.side as Page) : "hjem";
  const page: Page = pageOk(asked) ? asked : "hjem";
  // Out: the ones they may see (numbers or the website codes), and those split by what they may do with them.
  const tours = allTours.filter((x) => x.published && (canOn(x.dealId, "stats") || canOn(x.dealId, "embed")));
  const statTours = tours.filter((x) => canOn(x.dealId, "stats"));
  const embedTours = tours.filter((x) => canOn(x.dealId, "embed"));
  // Sent for review, not out yet: "not out yet" says where to look instead.
  const notLive = allTours.some((x) => x.reviewSentAt && !x.published) ? t.review.waiting : t.notLive;
  const older = scope.flatMap((d) =>
    d.tours.length
      ? []
      : d.items
          .filter((i) => needsDeliveryLink(i.productType) && !/hjemmeside/i.test(i.productType))
          .map((i) => ({ id: i.id, dealId: d.id, name: i.location ? `${dealName(d)} - ${i.location}` : dealName(d), url: /^https?:\/\//i.test(i.url!) ? i.url! : `https://${i.url}` }))
  );
  const statOlder = older.filter((x) => canOn(x.dealId, "stats"));
  const embedOlder = older.filter((x) => canOn(x.dealId, "embed"));
  const reviewOlder = older.filter((x) => canOn(x.dealId, "review"));
  const seesOlder = older.filter((x) => canOn(x.dealId, "stats") || canOn(x.dealId, "embed"));
  const seesStats = scope.some((d) => canOn(d.id, "stats"));
  const needStats = seesStats && (page === "hjem" || page === "tal");
  // SEO- og AI-analyser the team has shared or sent (only on their own deals, a role that sees the numbers).
  const seoAudits =
    page === "tal" && !example
      ? await prisma.seoAudit.findMany({ where: { dealId: { in: scope.filter((d) => canOn(d.id, "stats")).map((d) => d.id) }, sharedAt: { not: null }, status: "DONE" }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, host: true, createdAt: true, scores: true } })
      : [];
  // Designudkast: their new website's design while it is being agreed (only sites on their own deals, a role that may
  // write corrections or approve) - until the customer has approved it.
  const designs =
    page === "hjem" && !example
      ? (
          await prisma.site.findMany({
            where: { dealId: { in: scope.filter((d) => canOn(d.id, "review") || canOn(d.id, "approve")).map((d) => d.id) }, designRounds: { some: {} } },
            select: { id: true, name: true, designToken: true, designRounds: { select: { number: true, kind: true, answer: true } } },
          })
        )
          .map((s) => ({ id: s.id, name: s.name, token: s.designToken, status: designStatus(s.designRounds), round: Math.max(...s.designRounds.map((r) => r.number)) }))
          .filter((s) => s.status.label !== "Godkendt")
      : [];
  // Kundens gennemsyn: their new website to go through before launch (only sites on their own deals, a role that may
  // write corrections or approve) - until they have approved the whole site.
  const reviews =
    page === "hjem" && !example
      ? (
          await prisma.siteReview.findMany({
            where: { approvedAt: null, site: { dealId: { in: scope.filter((d) => canOn(d.id, "review") || canOn(d.id, "approve")).map((d) => d.id) } } },
            orderBy: { createdAt: "desc" },
            select: { siteId: true, version: true, pages: true, site: { select: { name: true, reviewToken: true, reviews: { orderBy: { createdAt: "desc" }, take: 1, select: { version: true } } } } },
          })
        )
          // Only each site's newest review.
          .filter((r) => r.site.reviews[0]?.version === r.version)
          .map((r) => ({ id: r.siteId, version: r.version, name: r.site.name, token: r.site.reviewToken, approved: Object.keys((r.pages as Record<string, unknown> | null) ?? {}).length }))
      : [];
  // How many pages the version they review has (for "3 af 7 sider er godkendt").
  const reviewTotals = new Map(
    reviews.length
      ? (await prisma.siteVersion.findMany({ where: { OR: reviews.map((r) => ({ siteId: r.id, number: r.version })) }, select: { siteId: true, content: true } })).map((v) => [v.siteId, ((v.content as { pages?: unknown[] } | null)?.pages ?? []).length] as const)
      : []
  );
  // "Her er touren vist": the pages showing their tours (only their own tours - the list above is theirs).
  const embeds = page === "hjemmeside" && !example ? await withSpacing(await tourEmbeds(embedTours.map((x) => x.slug))) : [];
  const feedback =
    page === "rettelser" && reviewTours.length
      ? await prisma.tourFeedback.findMany({ where: { tourSlug: { in: reviewTours.map((x) => x.slug) } }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, tourSlug: true, kind: true, text: true, room: true, author: true, status: true, createdAt: true } })
      : [];
  // The period: the last 7 days (today included), unless they picked another (at most a little over a year).
  const today = todayDK();
  const ownPeriod = isYmd(sp.fra) && isYmd(sp.til) && sp.fra <= sp.til && sp.til <= addDays(today, 366) && (Date.parse(sp.til) - Date.parse(sp.fra)) / 86_400_000 <= 400;
  const period: Period = ownPeriod
    ? { preset: (["idag", "igaar", "7", "30", "uge", "maaned", "aar"].includes(sp.periode ?? "") ? sp.periode : "egen") as Period["preset"], from: sp.fra!, to: sp.til! }
    : { preset: "7", from: addDays(today, -6), to: today };
  // Their website on our engine (Website-builder), once published: the numbers for a role that sees statistics, and the
  // messages from its forms (visitors' personal data) only for a role that may see lists of people - like a draw's entries.
  // "Mails" (Ønsk et besøg): the school words its own mails to the families - their first site with the tilvalg.
  const mailSite = page === "mails" ? await prisma.site.findFirst({ where: { id: { in: leadSites.filter((x) => x.features.includes("besoeg")).map((x) => x.id) } }, orderBy: { createdAt: "asc" }, select: { id: true, familyMails: true, mailTexts: true, visitSettings: true } }) : null;
  const mailSender = mailSite ? await senderForSite(mailSite.id) : null;
  const mailPolicy = mailSite ? await policyUrlForSite(mailSite.id) : null;
  const leads = page === "henvendelser" ? await leadsOfSites(leadSites.filter((x) => !sted || x.dealId === sted).map((x) => x.id)) : [];
  const sites =
    page === "tal" && !example
      ? await customerSites(
          scope.filter((d) => canOn(d.id, "stats")).map((d) => d.id),
          new Set(scope.filter((d) => canOn(d.id, "entries")).map((d) => d.id)),
          { from: period.from, to: period.to },
          lang
        )
      : [];
  // Backup: when the nightly one last ran (lib/backup.ts) and whether the copy to the other provider is fresh. Never
  // holds the page up: a slow or failing lookup just leaves the time out.
  const [lastBackup, offsiteOk] = sites.length
    ? await Promise.all([
        Promise.race([backups().then((b) => b[0]?.uploadedAt ?? null), new Promise<null>((r) => setTimeout(() => r(null), 3000))]).catch(() => null),
        offsiteFresh(),
      ])
    : [null, false];
  const stats: TourStats[] = !needStats ? [] : example ? statTours.map((x) => exampleStats(x.slug, x.config, period.from, period.to)) : await Promise.all(statTours.map((x) => tourStats(x.slug, { from: period.from, to: period.to })));
  const together = needStats ? mergeStats(stats) : null;
  // "Hvor de kigger længst rundt": per tour (if its report shows it), the places with the room's picture - only on Statistik.
  const looks: ReportLook[][] =
    page === "tal" && !example
      ? await Promise.all(
          statTours.map(async (x) =>
            x.share.looks ? (await tourLooks(x.slug, { from: period.from, to: period.to }).catch(() => [])).filter((l) => l.room).map((l) => ({ room: l.room!, ss: l.ss, seconds: l.seconds, visits: l.visits, image: l.image })) : []
          )
        )
      : statTours.map(() => []);
  // The heatmap: per tour (if its report shows it) - one tour's at a time, never several together.
  const heats: (HeatData | null)[] =
    page === "tal" && !example ? await Promise.all(statTours.map((x) => (x.share.heatmap ? tourHeat(x.slug, x.config, { from: period.from, to: period.to }).catch(() => null) : Promise.resolve(null)))) : statTours.map(() => null);
  // All tours together: the same room in two tours counts as two places (named with the tour when there are several).
  const lookTogether = looks
    .flatMap((list, i) => list.map((l) => (statTours.length > 1 ? { ...l, room: `${l.room} (${statTours[i].config.title || statTours[i].name})` } : l)))
    .sort((a, b) => b.seconds - a.seconds);
  const togetherShare = mergeShare(statTours.map((x) => x.share));
  // "Lodtrækning": each chest's entries (the list only for those who may see it - else the number).
  if (page === "lodtraekning") await deleteOldContestEntries().catch(() => 0);
  const contests =
    page === "lodtraekning"
      ? await Promise.all(
          contestTours.map(async ({ tour: x, chest, list }) => {
            const where = { tourSlug: x.slug, itemId: chest.id };
            const rows = list ? await prisma.tourContestEntry.findMany({ where, orderBy: { createdAt: "desc" }, take: 5000 }) : null;
            const count = rows ? rows.filter((r) => !r.test).length : await prisma.tourContestEntry.count({ where: { ...where, test: false } });
            return {
              key: `${x.slug}:${chest.id}`,
              slug: x.slug,
              itemId: chest.id,
              tour: x.config.title || x.name,
              prize: chest.contest.prize,
              ends: chest.contest.ends,
              keepDays: chest.contest.keepDays ?? 30,
              count,
              entries: rows ? rows.map((r) => ({ id: r.id, name: r.name, email: r.email, phone: r.phone, grade: r.grade, infoOk: r.infoOk, test: r.test, winner: Boolean(r.winnerAt), at: r.createdAt.toISOString() })) : null,
            };
          })
        )
      : [];
  // "Ret hjemmesiden": each published site's texts, pictures and contact details, and what they have sent (lib/sites/site-edit.ts).
  const editSites: EditorSite[] =
    page === "siden"
      ? await Promise.all(
          editSiteRows
            .filter((x) => !sted || x.dealId === sted)
            .map(async (x) => {
              const [live, edits] = await Promise.all([prisma.siteVersion.findUnique({ where: { siteId_number: { siteId: x.id, number: x.liveVersion! } }, select: { content: true } }), editsOf(x.id, 10)]);
              const content = live?.content as unknown as SiteContent;
              return { id: x.id, name: x.name, domain: content?.domain ?? "", editable: editableOf(content), edits: edits.map((e) => ({ id: e.id, at: e.at, status: e.status, answer: e.answer, count: e.changes.length, note: e.note })) };
            })
        )
      : [];
  const users = page === "brugere" ? await portalUsers(deals.filter((d) => canOn(d.id, "users")).map((d) => d.id)) : null;
  const first = who.name?.split(" ")[0];

  const nav: [Page, string, React.ReactNode][] = [
    ["hjem", t.nav.hjem, <path key="i" d="M3 10.5 10 4l7 6.5V17a1 1 0 0 1-1 1h-3.5v-4.5h-5V18H4a1 1 0 0 1-1-1v-6.5Z" />],
    ["tal", t.nav.tal, <path key="i" d="M4 17V9m6 8V4m6 13v-6" strokeLinecap="round" />],
    ["henvendelser", t.nav.henvendelser, <path key="i" d="M3 6.5 10 11l7-4.5M4.5 4.5h11a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14V6a1.5 1.5 0 0 1 1.5-1.5Z" strokeLinejoin="round" />],
    ["mails", t.nav.mails, <path key="i" d="M3.5 5.5h13v9h-13v-9Zm0 0L10 10.5l6.5-5M7 17.5h6" strokeLinejoin="round" strokeLinecap="round" />],
    ["hjemmeside", t.nav.hjemmeside, <path key="i" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h11A1.5 1.5 0 0 1 17 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9ZM3 8h14M8 11l-2 1.5L8 14m4-3 2 1.5-2 1.5" strokeLinejoin="round" />],
    ["tips", t.nav.tips, <path key="i" d="M10 2.5v2M4.7 4.7l1.4 1.4M2.5 10h2m11 0h2m-3.2-5.3-1.4 1.4M7.5 14.5h5M8 17.5h4M10 6.5a3.5 3.5 0 0 0-2 6.4v1.6h4v-1.6a3.5 3.5 0 0 0-2-6.4Z" strokeLinecap="round" strokeLinejoin="round" />],
    ["rettelser", t.nav.rettelser, <path key="i" d="M4 14.5V16h1.5l8.6-8.6-1.5-1.5L4 14.5Zm10.2-10.2 1.5 1.5M4 3.5h6m-6 3h3" strokeLinecap="round" strokeLinejoin="round" />],
    ["siden", t.nav.siden, <path key="i" d="M3 5.5A1.5 1.5 0 0 1 4.5 4h11A1.5 1.5 0 0 1 17 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9ZM3 8h14M7 13.5l4.8-4.8 1.5 1.5-4.8 4.8H7v-1.5Z" strokeLinejoin="round" />],
    ["kontrakt", t.nav.kontrakt, <path key="i" d="M6 3h6l4 4v10H6V3Zm6 0v4h4M8.5 11h5m-5 3h5" strokeLinejoin="round" />],
    ["brugere", t.nav.brugere, <path key="i" d="M7.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 7.5c.4-2.9 2.5-4.5 5-4.5s4.6 1.6 5 4.5M13 3.7a3 3 0 0 1 0 5.6m1.8 3.4c1.5.6 2.5 2 2.7 4.3" strokeLinecap="round" />],
    ["lodtraekning", t.nav.lodtraekning, <path key="i" d="M3.5 8.5h13v8a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-8Zm0 0 1.5-4h10l1.5 4M3.5 11.5h13M9 10v3h2v-3" strokeLinejoin="round" />],
    ["hjaelp", t.nav.hjaelp, <path key="i" d="M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm-2.2-9.6a2.3 2.3 0 0 1 4.4 1c0 1.5-2.2 1.9-2.2 3.3m0 2.3h.01" strokeLinecap="round" />],
  ];
  const shownNav = nav.filter(([p]) => pageOk(p));
  const card = "rounded-3xl bg-white p-5 sm:p-6";

  return (
    <div lang={lang} className="min-h-screen bg-[#f3f3f5] text-[#1d1d1f]" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif' }}>
      <BusyProgress />
      {who.preview && (
        <div className="sticky top-0 z-30 flex items-center justify-center gap-3 bg-[#1d1d1f] px-4 py-2.5 text-[13px] text-white">
          <span>{example ? (lang === "en" ? "Example of the customer portal - the numbers are made up." : "Eksempel på kundeportalen - tallene er opdigtede.") : adminActs ? (lang === "en" ? "You're seeing the page as the customer - as admin you can do everything the owner can." : "Du ser siden som kunden - som admin kan du gøre alt, ejeren kan.") : t.preview}</span>
          <a href={example ? "/arpo/generator?fane=kundeportal" : `/arpo/kunder/${who.preview.dealId}`} className="rounded-full bg-white/15 px-3 py-1 font-semibold hover:bg-white/25">
            {t.backToArpo}
          </a>
        </div>
      )}

      <header className="flex items-center gap-2 px-4 py-3 sm:gap-4 sm:px-6">
        <a href={href({ side: "hjem" })} className="shrink-0 sm:w-[196px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Nextview360" className="h-6 w-auto sm:h-7" />
        </a>
        <div className="min-w-0 flex-1">
          {many ? (
            <LocationSwitcher
              company={company}
              locations={deals.map((d) => ({ id: d.id, name: dealName(d), address: d.address }))}
              current={sted}
              hrefFor={Object.fromEntries([["all", href({ sted: null })], ...deals.map((d) => [d.id, href({ sted: d.id })])])}
              words={{ all: t.allLocations, search: t.searchLocations, none: t.noLocations }}
            />
          ) : (
            <p className="truncate px-2.5 text-[15px] font-semibold">{company}</p>
          )}
        </div>
        <LangToggle lang={lang} />
        <form action={logout} className={who.preview ? "hidden" : ""}>
          <button type="submit" className="rounded-full px-3 py-1.5 text-[13px] font-medium text-[#6e6e73] hover:bg-black/5 hover:text-[#1d1d1f]">
            {t.logout}
          </button>
        </form>
      </header>

      <div className="mx-auto flex max-w-[1240px] gap-6 px-4 pb-14 sm:px-6">
        {/* The menu: down the side on a computer, a row of tabs on a phone. */}
        <nav className="sticky top-4 hidden h-fit w-[196px] shrink-0 space-y-1 pt-2 md:block">
          {shownNav.map(([p, label, icon]) => (
            <a key={p} href={href({ side: p })} className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] font-semibold ${page === p ? "bg-white shadow-sm" : "text-[#3a3a3c] hover:bg-white/60"}`}>
              <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                {icon}
              </svg>
              {label}
            </a>
          ))}
        </nav>

        <main className="min-w-0 flex-1 space-y-5">
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 md:hidden">
            {shownNav.map(([p, label]) => (
              <a key={p} href={href({ side: p })} className={`shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-semibold ${page === p ? "bg-[#1d1d1f] text-white" : "bg-white text-[#3a3a3c]"}`}>
                {label}
              </a>
            ))}
          </div>

          {page === "hjem" && (
            <>
              <h1 className="pt-1 text-[30px] font-bold tracking-tight">{first ? t.hello(first) : t.welcome}</h1>
              {/* Sent for review (not out yet): the one thing to do now, up top - see it, write changes, approve. */}
              {reviewTours
                .filter((x) => x.reviewSentAt && !x.published)
                .map((x) => (
                  <section key={x.slug} className="overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0071e3] to-[#0a3d91] p-6 text-white shadow-[0_18px_40px_rgba(0,80,200,.25)] sm:p-8">
                    <p className="text-[12px] font-bold uppercase tracking-[.14em] text-white/70">{x.reviewApprovedAt ? "✓" : t.review.kicker} · {x.config.title || x.name}</p>
                    <h2 className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">{x.reviewApprovedAt ? t.review.approvedTitle : t.review.title}</h2>
                    <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-white/85">{x.reviewApprovedAt ? t.review.approvedText : t.review.text}</p>
                    {!x.reviewApprovedAt && (
                      <div className="mt-5 flex flex-wrap items-center gap-3 [&_button]:!rounded-full">
                        <ReviewLauncher slug={x.slug} title={x.config.title || x.name} words={{ open: t.fix.open, opening: t.fix.opening, hint: t.fix.windowHint, close: t.fix.close }} />
                        {canOn(x.dealId, "approve") && <ApproveTour slug={x.slug} approved={null} preview={readOnly} som={som} words={{ approve: t.fix.approve, confirm: t.fix.approveConfirm, confirmTitle: t.fix.approveTitle, yes: t.fix.approveYes, no: t.fix.approveNo, approved: t.fix.approved, previewOnly: t.fix.previewOnly }} />}
                        <a href={href({ side: "rettelser" })} className="text-[14px] font-semibold text-white/85 underline-offset-4 hover:underline">
                          {t.review.fixes} →
                        </a>
                      </div>
                    )}
                  </section>
                ))}
              {reviews.map((r) => (
                <section key={r.id} className="overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0071e3] to-[#0a3d91] p-6 text-white shadow-[0_18px_40px_rgba(0,80,200,.25)] sm:p-8">
                  <p className="text-[12px] font-bold uppercase tracking-[.14em] text-white/70">{t.siteReview.kicker}: {r.name}</p>
                  <h2 className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">{t.siteReview.title}</h2>
                  <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-white/85">{t.siteReview.text}</p>
                  {reviewTotals.get(r.id) ? <p className="mt-2 text-[14px] font-semibold text-white/85">{t.siteReview.approved(r.approved, reviewTotals.get(r.id) ?? 0)}</p> : null}
                  {/* Their own login approves; an admin looking as the customer gets the secret link (feedback only). */}
                  {(!readOnly || r.token) && (
                    <a href={readOnly ? `/gennemsyn/${r.token}` : `/gennemsyn/kunde-${r.id}`} className="mt-5 inline-block rounded-full bg-white px-5 py-2.5 text-[15px] font-semibold text-[#0a3d91] hover:bg-white/90">
                      {t.siteReview.open}
                    </a>
                  )}
                </section>
              ))}
              {designs.map((d) => (
                <section key={d.id} className="overflow-hidden rounded-[28px] bg-gradient-to-br from-[#1d1d1f] to-[#3a3a3c] p-6 text-white shadow-[0_18px_40px_rgba(0,0,0,.18)] sm:p-8">
                  <p className="text-[12px] font-bold uppercase tracking-[.14em] text-white/70">{t.design.kicker}: {d.name}</p>
                  <h2 className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">{d.status.waiting ? t.design.waiting(d.round) : t.design.status(d.status.label)}</h2>
                  <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-white/85">{t.design.text}</p>
                  {/* Their own login answers; an admin looking as the customer gets the secret link (notes only). */}
                  {(!readOnly || d.token) && (
                    <a href={readOnly ? `/udkast/${d.token}` : `/udkast/kunde-${d.id}`} className="mt-5 inline-block rounded-full bg-white px-5 py-2.5 text-[15px] font-semibold text-[#1d1d1f] hover:bg-white/90">
                      {t.design.open}
                    </a>
                  )}
                </section>
              ))}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-5">
                  {seesStats && (
                  <section className={card}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-[18px] font-bold tracking-tight">{t.overview}</h2>
                        <p className="text-[13px] text-[#6e6e73]">
                          {sted ? dealName(scope[0]) : many ? t.allTogether(deals.length) : company}
                        </p>
                      </div>
                      {together && (
                        <a href={href({ side: "tal" })} aria-label={t.seeAll} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f3f3f5] text-[#1d1d1f] hover:bg-[#e8e8ed]">
                          ↗
                        </a>
                      )}
                    </div>
                    {together && (
                      <div className="mt-3 max-w-xs">
                        <PortalPeriod value={period} lang={lang} />
                      </div>
                    )}
                    {!together ? (
                      <p className="mt-4 rounded-2xl bg-[#f7f7f9] p-4 text-[15px] text-[#3a3a3c]">{tours.length || seesOlder.length ? t.noStatsYet : notLive}</p>
                    ) : together.visits === 0 ? (
                      <p className="mt-4 rounded-2xl bg-[#f7f7f9] p-4 text-[15px] text-[#3a3a3c]">{t.noVisits}</p>
                    ) : (
                      <>
                        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          {(
                            [
                              [String(together.visits), t.visits, true],
                              [`${Math.round((together.engaged / together.visits) * 100)} %`, t.explored, togetherShare?.engaged],
                              [together.medianSeconds >= 60 ? `${Math.round(together.medianSeconds / 60)} min` : `${together.medianSeconds} s`, t.typical, togetherShare?.duration && together.medianSeconds >= 5],
                              [String(together.leads), t.leads, togetherShare && shown(togetherShare.leads, together.leads)],
                            ] as [string, string, boolean | undefined][]
                          )
                            .filter(([, , ok]) => ok)
                            .map(([v, l]) => (
                              <div key={l} className="rounded-2xl bg-[#f7f7f9] px-3.5 py-3">
                                <p className="text-[24px] font-bold tabular-nums tracking-tight">{v}</p>
                                <p className="text-[12px] leading-snug text-[#6e6e73]">{l}</p>
                              </div>
                            ))}
                        </div>
                        {togetherShare?.perDay && <Bars days={together.perDay} label={t.visits} lang={lang} />}
                      </>
                    )}
                  </section>
                  )}

                  <section className={card}>
                    <div className="flex items-baseline justify-between">
                      <h2 className="text-[18px] font-bold tracking-tight">{t.yourTours}</h2>
                      <span className="text-[13px] text-[#6e6e73]">{t.tourCount(tours.length + seesOlder.length)}</span>
                    </div>
                    {tours.length + seesOlder.length === 0 ? (
                      <p className="mt-3 text-[15px] text-[#3a3a3c]">{notLive}</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-black/[.06]">
                        {tours.map((x) => (
                          <li key={x.slug} className="flex items-center gap-3 py-3">
                            <TourThumb src={`/api/tour-thumb?tour=${encodeURIComponent(x.slug)}`} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[15px] font-semibold">{x.config.title || x.name}</p>
                              {x.location && <p className="truncate text-[13px] text-[#6e6e73]">{x.location}</p>}
                            </div>
                            <a href={x.url} target="_blank" rel="noopener" className="rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-[13px] font-semibold text-white">
                              {t.open} ↗
                            </a>
                          </li>
                        ))}
                        {seesOlder.map((x) => (
                          <li key={x.id} className="flex items-center gap-3 py-3">
                            <TourThumb src={`/api/tour-thumb?item=${x.id}`} />
                            <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{x.name}</p>
                            <a href={x.url} target="_blank" rel="noopener" className="rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-[13px] font-semibold text-white">
                              {t.open} ↗
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                <div className="min-w-0 space-y-5">
                  <section className={card}>
                    <h2 className="text-[18px] font-bold tracking-tight">{t.getStarted}</h2>
                    <ul className="mt-3 space-y-2.5">
                      {t.tips.filter(([, , to]) => !to || pageOk(to as Page)).map(([title, text, to], i) => {
                        const body = (
                          <>
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eef3ff] text-[14px] font-bold text-[#0071e3]">{i + 1}</span>
                            <span className="min-w-0">
                              <span className="block text-[15px] font-semibold">{title}</span>
                              <span className="block text-[13px] leading-snug text-[#6e6e73]">{text}</span>
                            </span>
                          </>
                        );
                        return (
                          <li key={title}>
                            {to ? (
                              <a href={href({ side: to as Page })} className="flex gap-3 rounded-2xl bg-[#f7f7f9] p-3.5 hover:bg-[#efeff3]">
                                {body}
                              </a>
                            ) : (
                              <div className="flex gap-3 rounded-2xl bg-[#f7f7f9] p-3.5">{body}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                  <Contact t={t} card={card} />
                </div>
              </div>
            </>
          )}

          {page === "mails" && mailSite && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.mails.title}</h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#6e6e73]">{mailSite.familyMails ? t.mails.lead : t.mails.leadOff}</p>
              </div>
              <section className={card}>
                <FamilyMailEditor siteId={mailSite.id} texts={textsOf(mailSite.mailTexts)} settings={settingsOf(mailSite.visitSettings)} as={adminActs ? "team" : readOnly ? "view" : "customer"} sender={mailSender ? { name: mailSender.fromName, address: mailSender.fromAddress, own: mailSender.own } : null} policyUrl={mailPolicy} />
              </section>
            </>
          )}

          {page === "henvendelser" && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.crm.title}</h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#6e6e73]">{t.crm.lead}</p>
              </div>
              <section className={card}>
                <LeadBoard leads={leads} lang={lang} as={adminActs ? "team" : readOnly ? "view" : "customer"} sites={Object.fromEntries(leadSites.map((x) => [x.id, x.name]))} flow={leadSites.some((x) => x.features.includes("efterskole")) ? "efterskole" : "standard"} visits={leadSites.some((x) => x.features.includes("besoeg")) ? { host: settingsOf(leadSites.find((x) => x.features.includes("besoeg"))!.visitSettings).host } : undefined} />
              </section>
            </>
          )}

          {page === "tal" && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.statsTitle}</h1>
                <p className="mt-1 text-[15px] text-[#6e6e73]">{t.statsLead}</p>
              </div>
              {seoAudits.length > 0 && (
                <section className={card}>
                  <h2 className="text-[18px] font-bold tracking-tight">{t.seo.title}</h2>
                  <p className="mb-2 mt-0.5 text-[14px] text-[#6e6e73]">{t.seo.lead}</p>
                  <ul className="divide-y divide-black/[.06]">
                    {seoAudits.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 py-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f3f3f5] text-[15px] font-bold tabular-nums">{(a.scores as { total?: number } | null)?.total ?? "-"}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">{a.host}</p>
                          <p className="text-[13px] text-[#6e6e73]">{fmtDate(a.createdAt, lang)}</p>
                        </div>
                        <a href={who.preview ? `/api/seo-audit/${a.id}/pdf` : `/api/kunde/seo/${a.id}/pdf`} className="shrink-0 rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-[14px] font-semibold text-white">{t.seo.download}</a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {sites.map((site) => (
                <SiteDashboard key={site.id} title={many || sites.length > 1 ? `${t.site.title}: ${site.domain || site.name}` : t.site.title} lang={lang} period={period} site={site.dash} google={site.google} seo={site.seo}>
                  {site.messages?.crm != null && (
                    <a href={href({ side: "henvendelser" })} className={`${card} flex items-center gap-3 hover:bg-[#fafafc]`}>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15px] font-semibold">{t.crm.title}</h3>
                        <p className="text-[14px] text-[#6e6e73]">{site.messages.crm ? t.crm.newOnes(site.messages.crm) : t.crm.noneNew}</p>
                      </div>
                      {site.messages.crm > 0 && <span className="rounded-full bg-[#0071e3] px-2 py-0.5 text-[13px] font-semibold text-white">{site.messages.crm}</span>}
                      <span className="text-[#aeaeb2]" aria-hidden>›</span>
                    </a>
                  )}
                  {site.messages?.list && (
                    <section className={card}>
                      <>
                        <h3 className="text-[15px] font-semibold">{t.site.inbox}</h3>
                        {site.messages.list.length === 0 ? (
                          <p className="mt-1 text-[14px] text-[#6e6e73]">{t.site.none}</p>
                        ) : (
                          <ul className="mt-1 divide-y divide-black/[.06]">
                            {site.messages.list.map((m) => (
                              <li key={m.id} className="py-2.5 text-[14px]">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="truncate font-semibold">{m.company ? `${m.name}, ${m.company}` : m.name}</span>
                                  <span className="shrink-0 text-[12px] text-[#6e6e73]">{fmtDate(m.createdAt, lang)}</span>
                                </div>
                                <p className="truncate text-[#6e6e73]">
                                  <a href={`mailto:${m.email}`} className="text-[#0071e3]">{m.email}</a>
                                  {m.phone && <>, <a href={`tel:${m.phone.replace(/\s+/g, "")}`} className="text-[#0071e3]">{m.phone}</a></>}
                                </p>
                                {m.interest && <p className="text-[13px] text-[#6e6e73]">{m.interest}</p>}
                                {m.message && <p className="mt-1 line-clamp-4 whitespace-pre-line">{openLeadText(m.message)}</p>}
                                {m.page && <p className="mt-0.5 text-[12px] text-[#aeaeb2]">{t.site.from(m.page)}</p>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    </section>
                  )}
                </SiteDashboard>
              ))}
              {sites.map((site) => (
                <SiteGoals key={`g-${site.id}`} goals={site.goals} lang={lang} />
              ))}
              {sites.map((site) => (
                <SiteReports key={`r-${site.id}`} reports={site.reports} lang={lang} />
              ))}
              {sites.map((site) => (
                <SiteBackup
                  key={`b-${site.id}`}
                  name={sites.length > 1 ? site.domain || site.name : null}
                  href={who.preview ? `/api/sites/${site.id}/udtraek` : `/api/kunde/hjemmeside/${site.id}/kopi`}
                  last={lastBackup}
                  offsite={offsiteOk}
                  lang={lang}
                />
              ))}
              {root && (accessOf.get(root.id)?.role === "OWNER" || accessOf.get(root.id)?.role === "STAFF") && (statTours.length > 0 || statOlder.length > 0) && (
                <section className={card}>
                  <h2 className="text-[18px] font-bold tracking-tight">{t.reportMail.title}</h2>
                  <p className="mb-3 mt-0.5 text-[14px] text-[#6e6e73]">{t.reportMail.lead}</p>
                  <ReportMailChoice current={root.reportInterval ?? "OFF"} disabled={readOnly} som={som} words={{ options: t.reportMail.options, saved: t.reportMail.saved }} />
                  <p className="text-[13px] text-[#6e6e73]">
                    {[
                      root.reportInterval && (root.invoiceEmail || root.contactEmail) && t.reportMail.to(root.invoiceEmail || root.contactEmail!),
                      root.reportInterval && root.nextReportDueAt && t.reportMail.next(fmtDate(root.nextReportDueAt, lang)),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </section>
              )}
              {!together || !togetherShare ? (
                <section className={card}>
                  <p className="text-[15px] text-[#3a3a3c]">{statTours.length || statOlder.length ? t.noStatsYet : notLive}</p>
                </section>
              ) : (
                <>
                  <div className="max-w-xs">
                    <PortalPeriod value={period} lang={lang} />
                  </div>
                  <section className={card}>
                    <CustomerReport looks={lookTogether} heat={statTours.length === 1 ? heats[0] : undefined} stats={together} share={togetherShare} brand={sted ? dealName(scope[0]) : company} lang={lang} title={`${statTours.length > 1 ? t.allTogether(statTours.length).replace(/afdelinger|locations/, lang === "en" ? "tours" : "tours") : t.overview} · ${periodText(period, lang)}`} />
                  </section>
                  {statTours.length > 1 && (
                    <>
                      <h2 className="px-1 pt-2 text-[18px] font-bold tracking-tight">{t.perTour}</h2>
                      {statTours.map((x, i) => (
                        <details key={x.slug} className={`${card} group`}>
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                            <span className="min-w-0">
                              <span className="block truncate text-[16px] font-semibold">{x.config.title || x.name}</span>
                              {x.location && <span className="block truncate text-[13px] text-[#6e6e73]">{x.location}</span>}
                            </span>
                            <span className="text-[13px] tabular-nums text-[#6e6e73]">
                              {stats[i].visits} {t.visits.toLowerCase()} <span className="inline-block transition group-open:rotate-90">›</span>
                            </span>
                          </summary>
                          <div className="mt-4" style={{ ["--report-accent" as string]: x.config.colors.accent }}>
                            <CustomerReport stats={stats[i]} share={x.share} brand={x.config.title} lang={lang} looks={looks[i]} heat={heats[i]} />
                          </div>
                        </details>
                      ))}
                    </>
                  )}
                </>
              )}
            </>
          )}

          {page === "hjemmeside" && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.websiteTitle}</h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#6e6e73]">{t.websiteLead}</p>
              </div>
              {embedTours.length + embedOlder.length === 0 && (
                <section className={card}>
                  <p className="text-[15px]">{notLive}</p>
                </section>
              )}
              {embedTours.length > 0 && (
                <SitePlacement
                  tours={embedTours.map((x) => ({ slug: x.slug, title: x.config.title || x.name, url: x.url, places: startTargets(x.config).map((p) => ({ key: p.key, name: p.name })) }))}
                  site={scope.find((d) => d.websiteUrl)?.websiteUrl ?? ""}
                  lang={lang}
                />
              )}
              {embedTours.map((x) => (
                <section key={x.slug} className="space-y-3">
                  {embedTours.length + embedOlder.length > 1 && <h2 className="px-1 text-[18px] font-bold tracking-tight">{x.config.title || x.name}</h2>}
                  <PortalEmbeds
                    url={x.url}
                    title={x.config.title}
                    size={x.config.embeds?.size}
                    whole={x.config.embeds?.pages?._hele ?? null}
                    places={startTargets(x.config).map((p) => ({ key: p.key, name: p.name, group: p.group, page: x.config.embeds?.pages?.[p.key] ?? null }))}
                    lang={lang}
                    heading={false}
                  />
                </section>
              ))}
              {embedOlder.map((x) => (
                <section key={x.id} className="space-y-3">
                  {embedTours.length + embedOlder.length > 1 && <h2 className="px-1 text-[18px] font-bold tracking-tight">{x.name}</h2>}
                  <PortalEmbeds url={x.url} title={x.name} places={[]} whole={null} lang={lang} heading={false} />
                </section>
              ))}
              {embedTours.length > 0 && (
                <section className={card}>
                  <h2 className="text-[18px] font-bold tracking-tight">{t.use.shownTitle}</h2>
                  <p className="mb-3 mt-1 text-[14px] leading-snug text-[#6e6e73]">{t.use.shownLead}</p>
                  <TourEmbedList embeds={embeds} words={EMBED_WORDS[lang]} />
                </section>
              )}
            </>
          )}

          {page === "siden" && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.editor.title}</h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#6e6e73]">{t.editor.lead}</p>
              </div>
              {editSites.map((x) => (
                <div key={x.id} className="space-y-4">
                  {editSites.length > 1 && <h2 className="pt-2 text-[20px] font-bold tracking-tight">{x.domain || x.name}</h2>}
                  <SiteEditor site={x} lang={lang} readOnly={Boolean(who.preview)} />
                </div>
              ))}
            </>
          )}
          {page === "rettelser" && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.fix.title}</h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#6e6e73]">{t.fix.lead}</p>
              </div>
              <section className={card}>
                {reviewTours.length + reviewOlder.length === 0 ? (
                  <p className="text-[15px]">{notLive}</p>
                ) : (
                  <ul className="divide-y divide-black/[.06]">
                    {reviewTours.map((x) => (
                      <li key={x.slug} className="flex flex-wrap items-center gap-3 py-3">
                        <TourThumb src={`/api/tour-thumb?tour=${encodeURIComponent(x.slug)}`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">{x.config.title || x.name}</p>
                          {x.location && <p className="truncate text-[13px] text-[#6e6e73]">{x.location}</p>}
                          {x.reviewSentAt && !x.reviewApprovedAt && <p className="text-[13px] font-medium text-[#a05a00]">{t.fix.waiting}</p>}
                        </div>
                        <ReviewLauncher slug={x.slug} title={x.config.title || x.name} words={{ open: t.fix.open, opening: t.fix.opening, hint: t.fix.windowHint, close: t.fix.close }} />
                        {(x.reviewSentAt || x.reviewApprovedAt) && canOn(x.dealId, "approve") && (
                          <ApproveTour
                            slug={x.slug}
                            approved={x.reviewApprovedAt ? fmtDate(x.reviewApprovedAt, lang) : null}
                            preview={readOnly}
                            som={som}
                            words={{ approve: t.fix.approve, confirm: t.fix.approveConfirm, confirmTitle: t.fix.approveTitle, yes: t.fix.approveYes, no: t.fix.approveNo, approved: t.fix.approved, previewOnly: t.fix.previewOnly }}
                          />
                        )}
                      </li>
                    ))}
                    {reviewOlder.map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center gap-3 py-3">
                        <TourThumb src={`/api/tour-thumb?item=${x.id}`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">{x.name}</p>
                          <p className="text-[13px] text-[#6e6e73]">{t.fix.older}</p>
                        </div>
                        <a href={`mailto:${WELCOME_MAIL_SENDER}?subject=${encodeURIComponent(x.name)}`} className="rounded-full bg-[#f3f3f5] px-4 py-2 text-[14px] font-semibold">
                          {WELCOME_MAIL_SENDER}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {reviewTours.length > 0 && (
                <section className={card}>
                  <h2 className="text-[18px] font-bold tracking-tight">{t.fix.sent}</h2>
                  {feedback.length === 0 ? (
                    <p className="mt-2 text-[15px] text-[#6e6e73]">{t.fix.none}</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-black/[.06]">
                      {feedback.map((f) => (
                        <li key={f.id} className="flex gap-3 py-3">
                          <span className={`mt-0.5 h-fit shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${f.status === "done" ? "bg-[#34c759]/15 text-[#1d7a33]" : "bg-[#f3f3f5] text-[#6e6e73]"}`}>{t.fix.status[f.status] ?? f.status}</span>
                          <div className="min-w-0 flex-1">
                            <p className="whitespace-pre-line text-[15px] leading-snug">{f.text}</p>
                            <p className="mt-0.5 text-[12px] text-[#8e8e93]">
                              {[t.fix.kinds[f.kind] ?? f.kind, f.room, reviewTours.length > 1 ? (reviewTours.find((x) => x.slug === f.tourSlug)?.config.title ?? null) : null, f.author, fmtDate(f.createdAt, lang)].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </>
          )}

          {page === "tips" && (
            <>
              <div className="pt-1">
                <h1 className="text-[30px] font-bold tracking-tight">{t.use.title}</h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#6e6e73]">{t.use.lead}</p>
              </div>
              {embedTours.length + embedOlder.length === 0 ? (
                <section className={card}>
                  <p className="text-[15px]">{notLive}</p>
                </section>
              ) : (
                <section className={card}>
                  <h2 className="text-[18px] font-bold tracking-tight">{t.use.links}</h2>
                  <p className="mb-4 mt-1 text-[14px] leading-snug text-[#6e6e73]">{t.use.linksLead}</p>
                  <TourShare
                    tours={[
                      ...embedTours.map((x) => ({ key: x.slug, title: x.config.title || x.name, url: x.url, size: x.config.embeds?.size, places: startTargets(x.config).map((p) => ({ key: p.key, name: p.name, group: p.group })) })),
                      ...embedOlder.map((x) => ({ key: x.id, title: x.name, url: x.url, places: [] })),
                    ]}
                    words={t.use.builder}
                  />
                </section>
              )}
              <section className={card}>
                <h2 className="text-[18px] font-bold tracking-tight">{t.use.ideasTitle}</h2>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {t.use.ideas.map(([title, text]) => (
                    <div key={title} className="rounded-2xl bg-[#f7f7f9] p-4">
                      <p className="text-[15px] font-semibold">{title}</p>
                      <p className="mt-0.5 text-[13px] leading-snug text-[#6e6e73]">{text}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {page === "kontrakt" && (
            <>
              <h1 className="pt-1 text-[30px] font-bold tracking-tight">{t.contractTitle}</h1>
              <section className={card}>
                {scope.filter((d) => d.contractSignedAt).length === 0 ? (
                  <p className="text-[15px] text-[#3a3a3c]">{t.noContract}</p>
                ) : (
                  <ul className="divide-y divide-black/[.06]">
                    {scope
                      .filter((d) => d.contractSignedAt)
                      .map((d) => (
                        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <span className="min-w-0">
                            <span className="block text-[15px] font-semibold">{dealName(d)}</span>
                            <span className="block text-[13px] text-[#6e6e73]">{t.signed(fmtDate(d.contractSignedAt!, lang))}</span>
                          </span>
                          {d.docusealSubmissionId ? (
                            <a href={`/kunde/kontrakt/${d.id}`} className="rounded-full bg-[#1d1d1f] px-4 py-2 text-[14px] font-semibold text-white">
                              {t.download}
                            </a>
                          ) : (
                            <span className="max-w-sm text-[13px] text-[#6e6e73]">{t.oldContract}</span>
                          )}
                          {(d.addOns ?? []).map((a) => (
                            <span key={a.id} className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-black/[.04] pt-3">
                              <span className="min-w-0">
                                <span className="block text-[15px] font-semibold">{a.soldProduct}</span>
                                <span className="block text-[13px] text-[#6e6e73]">{t.signed(fmtDate(a.signedAt!, lang))}</span>
                              </span>
                              <a href={`/kunde/kontrakt/${d.id}?tillaeg=${a.id}`} className="rounded-full bg-[#1d1d1f] px-4 py-2 text-[14px] font-semibold text-white">
                                {t.download}
                              </a>
                            </span>
                          ))}
                        </li>
                      ))}
                  </ul>
                )}
                <p className="mt-3 text-[13px] text-[#8e8e93]">{t.invoicesNote}</p>
              </section>
            </>
          )}

          {page === "lodtraekning" &&
            contests.map((c) => (
              <ContestPanel key={c.key} slug={c.slug} itemId={c.itemId} tour={c.tour} prize={c.prize} ends={c.ends} keepDays={c.keepDays} count={c.count} entries={c.entries} lang={lang} />
            ))}
          {page === "brugere" && users && (
            <PortalUsers
              users={users.users.map((u) => ({
                id: u.id,
                email: u.email,
                name: u.name,
                role: u.role,
                canApprove: u.canApprove,
                seen: u.lastLoginAt ? t.seen(fmtDate(u.lastLoginAt, lang)) : t.notSeen,
                expires: u.expiresAt ? t.stops(fmtDate(u.expiresAt, lang)) : null,
                invitedBy: u.invitedByName,
                fromNextview: u.fromNextview,
                deals: u.deals,
              }))}
              deals={users.deals}
              meId={who.accountId}
              mayInvite={users.mayInvite || adminActs}
              preview={readOnly}
              som={som}
              admin={adminActs}
              lang={lang}
            />
          )}

          {page === "hjaelp" && (
            <>
              <h1 className="pt-1 text-[30px] font-bold tracking-tight">{t.nav.hjaelp}</h1>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <section className={card}>
                  <h2 className="text-[18px] font-bold tracking-tight">{t.faqTitle}</h2>
                  <ul className="mt-2 divide-y divide-black/[.06]">
                    {t.faq.map(([q, a]) => (
                      <li key={q} className="py-3">
                        <p className="text-[15px] font-semibold">{q}</p>
                        <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">{a}</p>
                      </li>
                    ))}
                  </ul>
                </section>
                <Contact t={t} card={card} />
              </div>
            </>
          )}

          <p className="pt-2 text-center text-[12px] text-[#8e8e93]">{t.footer}</p>
        </main>
      </div>
    </div>
  );
}

function Contact({ t, card }: { t: (typeof TEXT)[Lang]; card: string }) {
  return (
    <section className={card}>
      <h2 className="text-[18px] font-bold tracking-tight">{t.help}</h2>
      <p className="mt-1 text-[14px] leading-snug text-[#6e6e73]">{t.helpText}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`mailto:${WELCOME_MAIL_SENDER}`} className="rounded-full bg-[#0071e3] px-4 py-2 text-[14px] font-semibold text-white">
          {WELCOME_MAIL_SENDER}
        </a>
        <a href={`tel:+45${PHONE.replace(/\s/g, "")}`} className="rounded-full bg-[#f3f3f5] px-4 py-2 text-[14px] font-semibold text-[#1d1d1f]">
          {PHONE}
        </a>
      </div>
    </section>
  );
}

/** Visits per day: the number over each day's bar, and the dates under them (every one for a week, fewer for longer periods). */
function Bars({ days, label, lang }: { days: { day: string; visits: number }[]; label: string; lang: Lang }) {
  const max = Math.max(1, ...days.map((d) => d.visits));
  const every = days.length <= 10 ? 1 : days.length <= 31 ? Math.ceil(days.length / 8) : Math.ceil(days.length / 6);
  const numbers = days.length <= 31;
  const fmt = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    return days.length <= 10
      ? `${d.toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { weekday: "short", timeZone: "UTC" }).replace(".", "")} ${d.getUTCDate()}`
      : d.toLocaleDateString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "short", timeZone: "UTC" });
  };
  return (
    <div className="mt-5">
      <div className="flex h-28 items-end gap-[3px]">
        {days.map((d) => (
          <div key={d.day} title={`${fmt(d.day)}: ${d.visits} ${label.toLowerCase()}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
            {numbers && d.visits > 0 && <span className="mb-1 text-[11px] font-semibold tabular-nums text-[#3a3a3c]">{d.visits}</span>}
            <div className="w-full rounded-t-[5px] bg-[#0071e3]" style={{ height: d.visits ? `${Math.max(5, (d.visits / max) * 78)}%` : 2, opacity: d.visits ? 1 : 0.15 }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px] border-t border-black/[.06] pt-1.5">
        {days.map((d, i) => (
          <span key={d.day} className={`min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[10.5px] text-[#8e8e93] ${days.length <= 10 ? "capitalize" : ""}`}>
            {/* Every so many days - and the last one, unless the one before it is labelled so close it would run into it. */}
            {i % every === 0 || (i === days.length - 1 && i % every >= Math.ceil(every / 2) + 1) ? fmt(d.day) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The words every name starts with (without a trailing dash or comma) - null when they share none. */
function sharedName(names: string[]): string | null {
  const split = names.map((n) => n.trim().split(/\s+/));
  const out: string[] = [];
  for (let i = 0; i < split[0].length; i++) {
    const w = split[0][i];
    if (!split.every((x) => x[i] !== undefined && x[i].toLowerCase() === w.toLowerCase())) break;
    out.push(w);
  }
  const name = out.join(" ").replace(/[\s,.:;\-–|]+$/, "").trim();
  return name.length >= 2 ? name : null;
}
