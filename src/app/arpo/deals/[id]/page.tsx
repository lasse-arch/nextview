import { notFound } from "next/navigation";
import { hasSigned } from "@/lib/deal-archive";
import { prisma } from "@/lib/db";

// "Send stats" (see CustomerReportSection) schedules its actual scraping/PDF/
// email work via next/server's `after()`, which keeps running past this
// page's own response but is still bounded by its maxDuration.
export const maxDuration = 300;
import { getCurrentUser } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";
import { bsPayerOf } from "@/lib/betalingsservice/service";
import Link from "next/link";
import { findPossibleDuplicates } from "@/lib/duplicates";
import { MoveToDealsButton } from "./move-to-deals-button";
import {
  importTypeLabels,
  stageLabels,
  noteKindLabels,
  contractStatusLabels,
  invoiceStatusLabel,
  formatDKK,
  formatDate,
  dealName,
  invoicePeriodLabel,
  invoiceQuarterShortLabel,
  telHref,
  personName,
} from "@/lib/labels";
import { parseContractProducts, establishmentLineItems, recurringLineItems } from "@/lib/contract-template-data";
import { isDocuSealConfigured } from "@/lib/docuseal";
import { CommissionSection } from "./commission-section";
import { EstablishmentApprovalControl } from "./establishment-approval-control";
import { lookupEanRecipient } from "@/lib/ean";
import { CommissionExcludedToggle } from "./commission-excluded-toggle";
import { SendContractButton } from "./send-contract-button";
import { DownloadContractButton } from "./download-contract-button";
import { SigningLinkButtons } from "./signing-link-buttons";
import { PreviewContractButton } from "./preview-contract-button";
import { ArchiveContractButton } from "./archive-contract-button";
import { ArchiveToDriveButton } from "./archive-to-drive-button";
import { StageFields } from "./stage-fields";
import { InactiveToggleButton } from "./inactive-toggle-button";
import { PaymentMethodControl } from "./payment-method-control";
import { BookMeetingButton, type MeetingRow } from "./book-meeting-button";
import { StopCustomerButton } from "./stop-customer-button";
import { syncDealMeetings } from "@/lib/calendar-page-data";
import { BookFilmingButton, type FilmingRow } from "./book-filming-button";
import { advanceFilmedDeals } from "@/lib/filming-stage";
import { todayDk } from "@/lib/hr";

/** Now as Danish wall-clock digits stored as UTC - how meeting times are kept. */
function danishNow(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")));
}
import { canCancelMeeting } from "@/lib/meeting-cancel";
import { FilmingBrief } from "./filming-brief";
import { RefilmingCard } from "./refilming-card";
import { annualRefilming } from "@/lib/refilming";
import { FilmingTimeButton } from "./filming-time-button";
import { WelcomeMailControl } from "./welcome-mail-control";
import { TerminationSection } from "./termination-section";
import { DealItemsSection } from "./deal-items-section";
import { DealDangerActions } from "./danger-actions";
import { CustomerLinkSection } from "./customer-link-section";
import { CustomerAccessSection } from "./customer-access-section";
import { AddressAutocomplete } from "../../address-autocomplete";
import { CvrLookupField } from "./cvr-lookup-field";
import { DisplayNameInput } from "../../display-name-input";
import { LockedContractFields } from "./locked-contract-fields";
import { ContractStatusRow } from "./contract-status-row";
import { AddOnsSection } from "./add-ons-section";
import { CancellationFeeButton } from "./cancellation-fee-button";
import { DunningPauseToggle } from "./dunning-pause-toggle";
import { dunningLabel } from "@/lib/dunning";
import { cancellationFeeProblem, isFeeRow } from "@/lib/cancellation-fee";
import { parseContractProducts as parseProducts } from "@/lib/contract-template-data";
import { DealInfoForm } from "./deal-info-form";
import { NoteForm } from "./note-form";
import { NoteBody } from "./note-body";
import { CreateTaskFromNoteButton } from "./create-task-from-note-button";
import { DeleteNoteButton } from "./delete-note-button";
import { EmailList } from "./email-list";
import { SendEmailSection } from "./send-email-section";
import { DealTasksSection } from "./deal-tasks-section";
import { CreateInvoiceButton } from "./create-invoice-button";
import { SendCalendarInviteButton } from "./send-calendar-invite-button";
import { InvoiceLabelTooltip } from "./invoice-label-tooltip";
import { MarkSentManuallyButton } from "./mark-sent-manually-button";
import { MarkPeriodSentManuallyButton } from "./mark-period-sent-manually-button";
import { CheckPaymentButton } from "./check-payment-button";
import { ResendEInvoiceButton } from "./resend-einvoice-button";
import { CreditInvoiceButton } from "./credit-invoice-button";
import { MarkInvoicePaidButton } from "./mark-invoice-paid-button";
import { CustomerReportSection } from "./customer-report-section";
import { SeoSection } from "./seo-section";
import { DeleteInvoiceButton } from "@/components/delete-invoice-button";
import { TimeTrackingSection } from "./time-tracking-section";

/** Hover-tooltip content for an invoice's short label: the precise period
 * (since the visible label is now just "Q3 Kvartal") plus, where the deal's
 * contractProducts snapshot allows it, a per-product breakdown - reconstructed
 * on the fly since it isn't persisted on the Invoice row itself. */
function invoiceTooltip(
  deal: { contractProducts: unknown },
  quarterIndex: number,
  amount: number,
  scheduledDate: Date
): { heading: string; rows: { label: string; value: string }[] } {
  const heading = quarterIndex === 0 ? "Etableringspris" : invoicePeriodLabel(scheduledDate);
  const products = parseContractProducts(deal.contractProducts);
  if (!products) return { heading, rows: [] };
  const lines = quarterIndex === 0 ? establishmentLineItems(products, amount) : recurringLineItems(products, amount);
  if (lines.length <= 1) return { heading, rows: [] };
  return { heading, rows: lines.map((l) => ({ label: l.description, value: formatDKK(l.amount) })) };
}

function authorInitials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Where a Betalingsservice invoice is in the collection flow. */
const BS_PILL_LABEL: Record<string, string> = {
  NONE: "Betalingsservice: venter på fil",
  IN_FILE: "Betalingsservice: sendt til opkrævning",
  PAID: "Betalingsservice: betalt",
  REJECTED: "Betalingsservice: afvist",
  CANCELLED: "Betalingsservice: annulleret",
  CHARGED_BACK: "Betalingsservice: tilbageført",
};

export default async function DealDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dup?: string }>;
}) {
  const { id } = await params;
  const { dup } = await searchParams;
  // The filming is over: "Booket filmning dag" moves on to "Filmet" before the page is read (lib/filming-stage.ts).
  await advanceFilmedDeals(id).catch(() => 0);

  const [deal, users, currentUser, docuSealEnabled, emailTemplates, bsSettings] = await Promise.all([
    prisma.deal.findUnique({
      where: { id },
      include: {
        owner: true,
        importBatch: true,
        commissions: { include: { seller: true, addOn: { select: { soldProduct: true } } }, orderBy: { createdAt: "asc" } },
        addOns: { include: { sentBy: { select: { name: true } }, invoices: { select: { status: true, quarterIndex: true } } }, orderBy: { createdAt: "asc" } },
        notes: { include: { author: true }, orderBy: { createdAt: "desc" } },
        emails: { orderBy: { sentAt: "desc" } },
        invoices: { orderBy: { quarterIndex: "asc" }, include: { bsCollection: { select: { status: true } } } },
        items: { orderBy: { createdAt: "asc" } },
        parent: true,
        branches: true,
        contractEvents: { orderBy: { occurredAt: "desc" }, take: 5 },
        tasks: { orderBy: { createdAt: "asc" } },
        reports: { orderBy: { sentAt: "desc" }, take: 1 },
        seoAudits: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, host: true, status: true, createdAt: true, scores: true, sharedAt: true, sentAt: true } },
        timeEntries: { include: { user: true }, orderBy: { date: "desc" } },
        refilmings: { where: { cancelledAt: null }, orderBy: { at: "desc" } },
        filmingBookings: { orderBy: [{ at: "asc" }, { createdAt: "asc" }] },
        customerInviteLinks: { where: { revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, role: true, canApprove: true, uses: true, maxUses: true, expiresAt: true } },
        customerAccounts: { orderBy: { createdAt: "asc" }, include: { account: { select: { id: true, email: true, name: true, lastLoginAt: true, invitedByName: true } } } },
      },
    }),
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    getCurrentUser(),
    isDocuSealConfigured(),
    prisma.emailTemplate.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, subject: true, bodyHtml: true } }),
    prisma.bsSettings.findUnique({ where: { id: "default" }, select: { pbsNumber: true, debtorGroupNumber: true } }),
  ]);

  // Every meeting with the customer and its status - checked against Google Calendar first (deleted there = aflyst,
  // moved there = the new time). The first meeting comes from the deal; a cancelled first one is kept in the history.
  await syncDealMeetings(id).catch((err) => console.error("Kunne ikke tjekke møderne mod Google", err));
  const [meetingDeal, meetingRows] = await Promise.all([
    prisma.deal.findUnique({ where: { id }, select: { meetingDate: true, meetingDurationMinutes: true } }),
    prisma.followUpMeeting.findMany({ where: { dealId: id }, orderBy: { at: "asc" } }),
  ]);
  const wallNow = danishNow();
  const statusOf = (at: Date, minutes: number, cancelled: boolean): MeetingRow["status"] => (cancelled ? "aflyst" : at.getTime() + minutes * 60_000 <= wallNow.getTime() ? "afholdt" : "kommende");
  const meetingHistory: MeetingRow[] = (() => {
    const all = [
      ...(meetingDeal?.meetingDate ? [(() => {
            const status = statusOf(meetingDeal.meetingDate, meetingDeal.meetingDurationMinutes, false);
            return { key: "first", atIso: meetingDeal.meetingDate.toISOString(), status, via: null, cancelId: canCancelMeeting(meetingDeal.meetingDate, currentUser?.role, wallNow) ? "first" : undefined };
          })()] : []),
      ...meetingRows.map((f) => {
        const status = statusOf(f.at, f.durationMinutes, Boolean(f.cancelledAt));
        return { key: f.id, atIso: f.at.toISOString(), status, via: (f.cancelledVia as "google" | "arpo" | null) ?? null, cancelId: !f.cancelledAt && (!f.wasFirst || status === "afholdt") && canCancelMeeting(f.at, currentUser?.role, wallNow) ? f.id : undefined };
      }),
    ].sort((x, y) => x.atIso.localeCompare(y.atIso));
    // Numbered in order - a cancelled meeting gets no number.
    let n = 0;
    return all.map((m) => ({ ...m, n: m.status === "aflyst" ? 0 : ++n }));
  })();
  // Every filming day booked, also moved and called-off ones, numbered like the meetings (a cancelled or moved one gets no number).
  const filmingHistory: FilmingRow[] = (() => {
    let n = 0;
    return (deal?.filmingBookings ?? []).map((b) => {
      const status: FilmingRow["status"] = b.outcome === "aflyst" ? "aflyst" : b.outcome === "flyttet" ? "flyttet" : b.at.getTime() + b.durationMinutes * 60_000 <= wallNow.getTime() ? "filmet" : "kommende";
      return { key: b.id, atIso: b.at.toISOString(), status, n: status === "aflyst" || status === "flyttet" ? 0 : ++n, crew: b.crewIds.split(",").map((cid) => users.find((u) => u.id === cid)?.name).filter(Boolean).join(" og ") };
    });
  })();
  // A coming follow-up meeting: "Book møde" moves it instead of booking one more beside it.
  const upcomingFollowUp = (() => {
    const f = meetingRows.find((r) => !r.cancelledAt && !r.wasFirst && statusOf(r.at, r.durationMinutes, false) === "kommende");
    return f ? { id: f.id, n: meetingHistory.find((m) => m.key === f.id)?.n ?? 0, atIso: f.at.toISOString(), minutes: f.durationMinutes, online: f.online } : null;
  })();
  // A new meeting is a follow-up (the first one stays) when the first meeting's day is over and the customer's latest
  // meeting was within the last 2 months; longer ago, it starts over as a new first meeting.
  const lastHeld = [...meetingHistory].reverse().find((m) => m.status !== "aflyst" && m.atIso.slice(0, 10) < todayDk());
  const twoMonthsAgo = new Date(`${todayDk()}T00:00:00Z`);
  twoMonthsAgo.setUTCMonth(twoMonthsAgo.getUTCMonth() - 2);
  const nextIsFollowUp = Boolean(meetingDeal?.meetingDate && meetingDeal.meetingDate.toISOString().slice(0, 10) < todayDk() && lastHeld && new Date(lastHeld.atIso) >= twoMonthsAgo);
  const currentUserGoogleAccount = currentUser
    ? await prisma.emailAccount.findFirst({ where: { userId: currentUser.id, provider: "GOOGLE" } })
    : null;

  const linkableDeals = (
    await prisma.deal.findMany({
      where: { id: { not: id }, parentDealId: null },
      select: { id: true, companyName: true, displayName: true },
    })
  ).sort((a, b) => dealName(a).localeCompare(dealName(b), "da"));

  if (!deal) notFound();
  // Signed in Arpo, or moved past "Kontrakt sendt" by hand (signed on paper): new products go as a tillægskontrakt, never a new main contract.
  const signedDeal = hasSigned(deal);
  // The deal's own commission, and one per signed tillægskontrakt (a new sale).
  const ownCommission = deal.commissions.find((c) => !c.addOnId) ?? null;
  const addOnCommissions = deal.commissions.filter((c) => c.addOnId);
  const addOnById = new Map(deal.addOns.map((a) => [a.id, a]));
  // Filming time: registered as "Filming" in the time registration first, else the hand-typed one (see lib/filming-time).
  const filmingRegistered = deal.timeEntries.filter((e) => e.category === "FILMING").reduce((n, e) => n + e.minutes, 0);
  const filming = filmingRegistered > 0 ? { minutes: filmingRegistered, registered: true } : { minutes: deal.filmingActualMinutes, registered: false };
  // Can this EAN actually receive e-invoices? A warning on the deal, never a block.
  const eanRecipient = deal.eanNumber ? await lookupEanRecipient(deal.eanNumber) : null;
  // A branch billed together with its parent pays through the parent's
  // Betalingsservice customer number (see bsPayerOf).
  const bsPayer = bsPayerOf(deal);
  // Set right after creating a deal that may already exist (see
  // findPossibleDuplicates) - matched on CVR, name/kaldenavn or address,
  // including leads lying as Tabt in Leadindbakken.
  const possibleDuplicates = dup ? await findPossibleDuplicates(deal) : [];
  // Sorted by whatever's actually shown (kaldenavn when set, else the CVR
  // name) - sorting by companyName alone left the list looking scrambled
  // whenever a branch's displayed name differs from its legal name.
  deal.branches.sort((a, b) => dealName(a).localeCompare(dealName(b), "da"));

  return (
    <div>
      {/* The name gets the whole width; the actions sit in one bar under it - the day's steps on the left, the rarer ones on the right. */}
      <div className="space-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words text-2xl font-semibold text-slate-900">{dealName(deal)}</h1>
            {deal.churnedAt && (
              <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">
                Inaktiv siden {formatDate(deal.churnedAt)}
              </span>
            )}
          </div>
          {deal.churnedAt && (
            <p className="mt-2 inline-flex rounded-full bg-rose-50 px-3 py-1 text-[13px] font-semibold text-rose-700">
              {deal.stopReason ?? "Stoppet"} pr. {formatDate(deal.churnedAt)} - salget tæller kun til den dag
            </p>
          )}
          <p className="mt-1 text-sm text-slate-500">
            {deal.displayName && <span>CVR-navn: {deal.companyName} · </span>}
            Oprettet {formatDate(deal.createdAt)}
            <span className="text-slate-400" title={deal.importBatch?.fileName ?? undefined}>
              {" "}
              · {importTypeLabels[deal.importType]}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-200 py-3">
          <div className="flex flex-wrap items-center gap-2">
          <BookMeetingButton
            dealId={deal.id}
            currentMeetingDateIso={deal.meetingDate ? deal.meetingDate.toISOString() : null}
            colleagues={users.filter((u) => u.id !== deal.ownerId && !u.disabledAt).map((u) => ({ id: u.id, name: u.name }))}
            history={meetingHistory}
            nextIsNew={nextIsFollowUp}
            nextNumber={meetingHistory.filter((m) => m.status !== "aflyst").length + 1}
            upcoming={upcomingFollowUp}
            firstHasInvite={Boolean(deal.googleCalendarEventId) && !nextIsFollowUp}
          />
          <BookFilmingButton
            dealId={deal.id}
            currentFilmingAtIso={deal.filmingAt ? deal.filmingAt.toISOString() : null}
            currentHours={deal.filmingDurationMinutes ? deal.filmingDurationMinutes / 60 : null}
            currentCrewIds={deal.filmingCrewIds ? deal.filmingCrewIds.split(",") : []}
            contactEmail={deal.contactEmail}
            crewOptions={users.filter((u) => !u.disabledAt).map((u) => ({ id: u.id, name: u.name }))}
            defaultCrewIds={users.filter((u) => u.email === "lasse@nextview360.dk").map((u) => u.id)}
            history={filmingHistory}
          />
          {["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"].includes(deal.stage) || deal.filmingAt ? (
            <FilmingTimeButton dealId={deal.id} minutes={filming.minutes} registered={filming.registered} plannedMinutes={deal.filmingDurationMinutes} />
          ) : null}
          {["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"].includes(deal.stage) && (
            <Link href={`/arpo/kunder/${deal.id}`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-[13px] font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
              Kundeoverblik
            </Link>
          )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {currentUser?.role === "ADMIN" && !deal.churnedAt && (["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"].includes(deal.stage) || deal.soldAt) && <StopCustomerButton dealId={deal.id} today={todayDk()} />}
          {currentUser?.role === "ADMIN" && deal.churnedAt && deal.stopReason === "Misligholdt / inkasso" && <StopCustomerButton dealId={deal.id} today={todayDk()} settleOnly />}
          <InactiveToggleButton dealId={deal.id} isChurned={Boolean(deal.churnedAt)} />
          <DealDangerActions
            dealName={dealName(deal)}
            dealId={deal.id}
            stage={deal.stage}
            canDelete={currentUser?.role === "ADMIN" || currentUser?.id === deal.ownerId}
            admin={currentUser?.role === "ADMIN"}
            signed={hasSigned(deal)}
          />
          </div>
        </div>
      </div>

      {(deal.contractSignedAt || deal.filmingAt || deal.filmingBrief) && (
        <div className="mt-4">
          <FilmingBrief
            dealId={deal.id}
            drone={deal.filmingDrone}
            brief={deal.filmingBrief}
            savedAt={deal.filmingBriefAt ? formatDate(deal.filmingBriefAt) : null}
            savedBy={users.find((u) => u.id === deal.filmingBriefById)?.name ?? null}
            required={Boolean(deal.contractSignedAt)}
          />
        </div>
      )}
      {deal.stage === "LIVE" && (
        <div className="mt-4">
          <RefilmingCard
            dealId={deal.id}
            rows={deal.refilmings.map((r) => ({
              id: r.id,
              when: new Intl.DateTimeFormat("da-DK", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(r.at),
              hours: `${String(r.durationMinutes / 60).replace(".", ",")} t`,
              crew: r.crewIds.split(",").map((cid) => users.find((u) => u.id === cid)?.name).filter(Boolean).join(" og "),
              drone: r.drone,
              brief: r.brief,
              annual: r.annual,
              past: r.at.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10),
            }))}
            annual={(() => {
              const a = annualRefilming(deal, deal.refilmings);
              return a ? { included: a.included, used: a.used, left: a.left, period: `${formatDate(a.from)} - ${formatDate(new Date(a.to.getTime() - 86_400_000))}` } : null;
            })()}
            contactEmail={deal.contactEmail}
            crewOptions={users.filter((u) => !u.disabledAt).map((u) => ({ id: u.id, name: u.name }))}
            defaultCrewIds={users.filter((u) => u.email === "lasse@nextview360.dk").map((u) => u.id)}
          />
        </div>
      )}

      {possibleDuplicates.length > 0 && (
        <div className="mt-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="font-medium">Bemærk: Denne kan være en dublet af:</p>
          <ul className="mt-1 space-y-0.5">
            {possibleDuplicates.map((d) => (
              <li key={d.id}>
                <Link href={`/arpo/deals/${d.id}`} className="font-medium underline">
                  {d.name}
                </Link>{" "}
                ({d.reasons.join(", ")}) -{" "}
                {d.inLeadInbox
                  ? `ligger som ${d.stage === "LOST" ? "Tabt" : (stageLabels[d.stage] ?? d.stage)} i leadindbakken${d.callListName ? ` (${d.callListName})` : ""}`
                  : `${stageLabels[d.stage] ?? d.stage} på Deals`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {deal.inLeadInbox && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-100 px-4 py-2.5 text-sm text-slate-700">
          <span>
            Ligger i <Link href="/arpo/leadindbakke" className="font-medium underline">leadindbakken</Link> - rykker selv
            over på Deals, når der bookes et møde.
          </span>
          <MoveToDealsButton dealId={deal.id} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Deal-information</h2>
            <DealInfoForm dealId={deal.id}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Firmanavn (CVR)</label>
                  <input
                    name="companyName"
                    defaultValue={deal.companyName}
                    required
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Markedsføringsnavn (valgfri)</label>
                  <DisplayNameInput defaultValue={deal.displayName ?? ""} />
                </div>
                <CvrLookupField defaultValue={deal.cvrNumber ?? ""} />
                {deal.pNumber && (
                  <p className="col-span-2 -mt-1 text-xs text-slate-500">
                    Afdeling med P-nr.{" "}
                    <a href={`https://datacvr.virk.dk/enhed/produktionsenhed/${deal.pNumber}`} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-700 underline decoration-dotted">
                      {deal.pNumber}
                    </a>{" "}
                    - CVR-nummeret er firmaets.
                  </p>
                )}
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Adresse</label>
                  <AddressAutocomplete defaultValue={deal.address ?? ""} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Kontaktperson</label>
                  <input
                    name="contactName"
                    defaultValue={deal.contactName ?? ""}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">E-mail</label>
                  <input
                    name="contactEmail"
                    type="email"
                    defaultValue={deal.contactEmail ?? ""}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Telefon</label>
                    {deal.contactPhone && (
                      <a
                        href={telHref(deal.contactPhone)}
                        title="Ring op fra din egen telefon"
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        📞 Ring op
                      </a>
                    )}
                  </div>
                  <input
                    name="contactPhone"
                    defaultValue={deal.contactPhone ?? ""}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Faktura-e-mail (valgfri)</label>
                  <input
                    name="invoiceEmail"
                    type="email"
                    placeholder="Hvis fakturaer skal et andet sted hen end kontaktpersonen"
                    defaultValue={deal.invoiceEmail ?? ""}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    EAN-nummer (offentlige institutioner)
                  </label>
                  <input
                    name="eanNumber"
                    inputMode="numeric"
                    placeholder="13 cifre - fakturaer sendes så som e-faktura"
                    defaultValue={deal.eanNumber ?? ""}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  {eanRecipient &&
                    (eanRecipient.found ? (
                      <p className="mt-1 text-xs text-emerald-700">
                        ✓ Kan modtage e-faktura{eanRecipient.name ? `: ${eanRecipient.name}` : ""}
                      </p>
                    ) : (
                      // Not in the public Peppol directory - but many public institutions are only in NemHandel's own register,
                      // which Dinero sends to and Arpo can't look into. So not a warning: a failed e-invoice says so on the invoice.
                      <p className="mt-1 text-xs text-slate-500">
                        Står ikke i det offentlige Peppol-katalog. Mange offentlige institutioner står kun i NemHandel - det kan Dinero godt sende til, Arpo kan bare ikke slå det op. Kan e-fakturaen ikke sendes, står det ved fakturaen.
                      </p>
                    ))}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ejer af deal</label>
                  <select
                    name="ownerId"
                    defaultValue={deal.ownerId}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  >
                    {users
                      .filter((u) => !u.disabledAt || u.id === deal.ownerId)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {personName(u)}
                        </option>
                      ))}
                  </select>
                </div>
                <StageFields
                  initialStage={deal.stage}
                  meetingDateIso={deal.meetingDate ? deal.meetingDate.toISOString() : null}
                  latestMeetingIso={(meetingHistory.find((m) => m.status === "kommende") ?? [...meetingHistory].reverse().find((m) => m.status === "afholdt"))?.atIso ?? null}
                />
                {deal.meetingDate && (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Kalenderinvitation
                    </label>
                    <div className="mt-1">
                      <SendCalendarInviteButton
                        dealId={deal.id}
                        colleagues={users.filter((u) => u.id !== deal.ownerId && !u.disabledAt).map((u) => ({ id: u.id, name: u.name }))}
                        defaultDurationMinutes={deal.meetingDurationMinutes}
                        defaultOnline={deal.meetingOnline}
                      />
                    </div>
                  </div>
                )}
              </div>

              <hr className="border-slate-100" />

              <LockedContractFields
                isAdmin={currentUser?.role === "ADMIN"}
                soldProduct={deal.soldProduct}
                bindingMonths={deal.bindingMonths}
                saleAmount={deal.saleAmount}
                renewalAmount={deal.renewalAmount}
                soldAt={deal.soldAt}
                establishmentFee={deal.establishmentFee}
                liveAt={deal.liveAt}
              />

              <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                <span>Møde: {formatDate(deal.meetingDate)}</span>
                <span>Kontrakt sendt: {formatDate(deal.contractSentAt)}</span>
                <span>Underskrevet: {formatDate(deal.contractSignedAt)}</span>
                <span>Filmet: {formatDate(deal.filmedAt)}</span>
                <span>Fakturering starter: {formatDate(deal.billingStartDate)}</span>
                {deal.contractEndDate && (
                  <span className="font-medium text-amber-700">Ophører: {formatDate(deal.contractEndDate)}</span>
                )}
              </div>

              {/* Each tillægskontrakt for itself, under the main agreement - its own price, setup fee, binding and dates. */}
              {deal.addOns.filter((a) => a.contractStatus !== "VOIDED" && a.contractStatus !== "DECLINED").map((a, i, list) => (
                <div key={a.id} className="space-y-4 border-t border-slate-100 pt-4">
                  <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                    Tillægskontrakt{list.length > 1 ? ` ${i + 1}` : ""}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${a.contractStatus === "SIGNED" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                      {a.contractStatus === "SIGNED" ? "Underskrevet" : a.contractStatus === "VIEWED" ? "Åbnet, ikke underskrevet" : "Sendt, ikke underskrevet"}
                    </span>
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {[
                      ["Solgt til (produkt/ydelse)", a.soldProduct || "–", false],
                      ["Binding (måneder)", String(a.bindingMonths), false],
                      ["Månedspris (DKK)", a.renewalAmount != null ? `${formatDKK(a.saleAmount)}, ved forlængelse ${formatDKK(a.renewalAmount)}` : formatDKK(a.saleAmount), true],
                      ["Underskrevet", formatDate(a.signedAt), false],
                      ["Etableringspris (DKK)", `${formatDKK(a.establishmentFee)}${a.establishmentFee > 0 && a.establishmentOnApproval ? " (faktureres ved levering)" : ""}`, true],
                      ["Live dato (afleveret)", formatDate(a.liveAt), false],
                    ].map(([label, value, money]) => (
                      <div key={String(label)}>
                        <p className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                        <p className={`mt-1 text-sm text-slate-700 ${money ? "money" : ""}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Gem ændringer
              </button>
            </DealInfoForm>
          </section>

          <DealItemsSection
            dealId={deal.id}
            items={deal.items}
            isAdmin={currentUser?.role === "ADMIN"}
            footer={
              <WelcomeMailControl
                dealId={deal.id}
                sentAtLabel={deal.welcomeMailSentAt ? formatDate(deal.welcomeMailSentAt) : null}
              />
            }
          />

          <DealTasksSection
            dealId={deal.id}
            initialTasks={deal.tasks.map((t) => ({
              id: t.id,
              title: t.title,
              description: t.description,
              done: t.done,
              dueDate: t.dueDate,
              assigneeId: t.assigneeId,
              recurringWeekday: t.recurringWeekday,
            }))}
            users={users.map((u) => ({ id: u.id, name: personName(u) }))}
            deals={[{ id: deal.id, name: dealName(deal) }, ...linkableDeals.map((d) => ({ id: d.id, name: dealName(d) }))]}
          />

          {deal.contractSignedAt && (
            <TimeTrackingSection
              dealId={deal.id}
              entries={deal.timeEntries.map((t) => ({
                id: t.id,
                date: t.date.toISOString().slice(0, 10),
                minutes: t.minutes,
                source: t.source,
                category: t.category,
                userId: t.userId,
                userName: t.user.name,
                canDelete: currentUser?.role === "ADMIN" || t.createdById === currentUser?.id,
              }))}
              users={users.map((u) => ({ id: u.id, name: personName(u) }))}
              currentUserId={currentUser?.id ?? null}
            />
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Noter</h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <NoteForm
                dealId={deal.id}
                kind="MANUAL"
                label="Ny note"
                placeholder="Skriv en note om dealen…"
                className="rounded-md border border-slate-200 p-3"
                buttonClassName="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                buttonLabel="Tilføj note"
                savedMessage="Note tilføjet"
              />

              <NoteForm
                dealId={deal.id}
                kind="AI_MEETING"
                label="AI-mødenote (indsæt fra AI Pocket)"
                placeholder="Indsæt mødenoten/transskriptionen her…"
                className="rounded-md border border-slate-200 bg-indigo-50/40 p-3"
                buttonClassName="mt-2 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                buttonLabel="Gem mødenote"
                savedMessage="Mødenote gemt"
              />
            </div>

            <ul className="mt-6 space-y-3">
              {deal.notes.map((note) => (
                <li key={note.id} className="rounded-md border border-slate-100 p-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      {note.author.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={note.author.avatarUrl}
                          alt={personName(note.author)}
                          className="h-5 w-5 flex-shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-slate-300 text-[9px] font-semibold text-white">
                          {authorInitials(note.author.name)}
                        </span>
                      )}
                      {personName(note.author)}
                    </span>
                    <span className="flex items-center gap-2">
                      {noteKindLabels[note.kind]} · {formatDate(note.createdAt)}
                      <CreateTaskFromNoteButton noteId={note.id} />
                      {(currentUser?.role === "ADMIN" || currentUser?.id === note.authorId) && (
                        <DeleteNoteButton noteId={note.id} />
                      )}
                    </span>
                  </div>
                  <NoteBody body={note.body} />
                </li>
              ))}
              {deal.notes.length === 0 && <p className="text-sm text-slate-400">Ingen noter endnu.</p>}
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">E-mail på dealen</h2>
            <p className="mt-1 text-xs text-slate-500">
              Mails der sendes til og modtages fra <span className="font-medium">{deal.contactEmail || "kontaktpersonens e-mail"}</span>{" "}
              i en forbundet Gmail-konto vises automatisk her for hele teamet - ingen CC eller andet nødvendigt.
            </p>
            <SendEmailSection
              dealId={deal.id}
              hasGoogleAccount={Boolean(currentUserGoogleAccount)}
              templates={emailTemplates}
              teamMembers={users.filter((u) => u.id !== currentUser?.id && !u.disabledAt).map((u) => ({ id: u.id, name: u.name }))}
              sellerName={[currentUser?.name, currentUser?.lastName].filter(Boolean).join(" ")}
              sellerPhone={currentUser?.phone ?? null}
            />
            <EmailList dealId={deal.id} emails={deal.emails} />
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Kontrakt</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <ContractStatusRow label={contractStatusLabels[deal.contractStatus]} events={deal.contractEvents} />
            </dl>

            <div className="mt-4 space-y-2">
              {deal.contractStatus === "SIGNED" && (
                <DownloadContractButton
                  dealId={deal.id}
                  fileName={`kontrakt-${deal.companyName.replace(/[^a-z0-9]+/gi, "-")}.pdf`}
                />
              )}
              {deal.contractStatus === "SIGNED" && <ArchiveToDriveButton dealId={deal.id} />}
              {deal.contractStatus === "SIGNED" && currentUser?.role === "ADMIN" && (
                <ArchiveContractButton dealId={deal.id} />
              )}
              {(deal.contractStatus === "SENT" || deal.contractStatus === "VIEWED") && (
                <PreviewContractButton dealId={deal.id} />
              )}
              {(deal.contractStatus === "SENT" || deal.contractStatus === "VIEWED") && deal.docusealSubmissionId && (currentUser?.role === "ADMIN" || currentUser?.id === deal.ownerId) && (
                <SigningLinkButtons dealId={deal.id} />
              )}
              {!signedDeal && (
                <SendContractButton
                  dealId={deal.id}
                  isEdit={deal.contractStatus === "SENT" || deal.contractStatus === "VIEWED"}
                />
              )}
              {/* Only a sent, not yet signed contract - never a signed one. */}
              {(deal.contractStatus === "SENT" || deal.contractStatus === "VIEWED") && (
                <ArchiveContractButton dealId={deal.id} signed={false} />
              )}
              {!docuSealEnabled && (
                <p className="text-xs text-amber-600">
                  DocuSeal er ikke konfigureret eller er slået fra under Indstillinger → Kontrakter.
                </p>
              )}
            </div>
            {(signedDeal || deal.addOns.length > 0) && (
              <AddOnsSection
                dealId={deal.id}
                canAdd={signedDeal && !deal.churnedAt}
                isAdmin={currentUser?.role === "ADMIN"}
                canEdit={currentUser?.role === "ADMIN" || currentUser?.id === deal.ownerId}
                currentUserId={currentUser?.id ?? null}
                mainLiveAt={deal.billingStartDate ? deal.billingStartDate.toISOString().slice(0, 10) : null}
                addOns={deal.addOns.map((a) => ({
                  id: a.id,
                  soldProduct: a.soldProduct,
                  status: a.contractStatus,
                  saleAmount: a.saleAmount,
                  renewalAmount: a.renewalAmount,
                  establishmentFee: a.establishmentFee,
                  bindingMonths: a.bindingMonths,
                  autoRenew: a.autoRenew,
                  establishmentOnApproval: a.establishmentOnApproval,
                  sentAt: a.sentAt.toISOString(),
                  sentBy: a.sentBy.name,
                  sentById: a.sentById,
                  viewedAt: a.viewedAt?.toISOString() ?? null,
                  signedAt: a.signedAt?.toISOString() ?? null,
                  liveAt: a.liveAt ? a.liveAt.toISOString().slice(0, 10) : null,
                  endDate: a.endDate ? a.endDate.toISOString().slice(0, 10) : null,
                  periodsInvoiced: a.invoices.some((i) => i.quarterIndex >= 1 && i.status !== "PENDING" && i.status !== "FAILED"),
                }))}
              />
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Provision</h2>
              <CommissionExcludedToggle dealId={deal.id} excluded={deal.commissionExcluded} />
            </div>
            {deal.commissionExcluded ? (
              <p className="mt-3 text-sm text-slate-400">
                Denne deal er undtaget fra provisionsordningen — ejeren får ikke provision af den.
              </p>
            ) : ownCommission ? (
              <CommissionSection
                dealId={deal.id}
                commission={ownCommission}
                isAdmin={currentUser?.role === "ADMIN"}
                rateIsOverride={deal.commissionRateOverride !== null}
              />
            ) : (
              <p className="mt-3 text-sm text-slate-400">
                Ingen provision beregnet endnu. Udfyld salgsbeløb og solgt dato, og sørg for at ejeren er
                provisionslønnet.
              </p>
            )}
            {!deal.commissionExcluded &&
              addOnCommissions.map((c) => (
                <div key={c.id} className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tillæg: {c.addOn?.soldProduct}</p>
                  <CommissionSection dealId={deal.id} commission={c} isAdmin={currentUser?.role === "ADMIN"} rateIsOverride={false} />
                </div>
              ))}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Fakturaer (Dinero)</h2>
            {(deal.establishmentFee ?? 0) > 0 &&
              deal.stage !== "LIVE" &&
              !deal.invoices.some(
                (i) => !i.addOnId && i.quarterIndex === 0 && i.termNumber === deal.currentTermNumber && i.status !== "PENDING" && i.status !== "FAILED"
              ) && (
                <EstablishmentApprovalControl
                  dealId={deal.id}
                  fee={deal.establishmentFee ?? 0}
                  awaiting={deal.establishmentAwaitingApproval}
                />
              )}
            {currentUser?.canAccessBilling && (
              <PaymentMethodControl
                dealId={deal.id}
                method={deal.paymentMethod}
                customerNumber={bsPayer.bsCustomerNumber}
                mandateActive={bsPayer.bsMandateStatus === "ACTIVE"}
                paysViaName={bsPayer.id !== deal.id ? dealName(bsPayer) : null}
                eanNumber={deal.eanNumber}
                pbsNumber={bsSettings?.pbsNumber ?? null}
                debtorGroupNumber={bsSettings?.debtorGroupNumber ?? null}
              />
            )}
            {currentUser?.role === "ADMIN" && (
              <div className="mt-3 flex flex-wrap items-stretch gap-2">
                {(deal.establishmentFee ?? 0) > 0 &&
                  deal.invoices.find((i) => !i.addOnId && i.quarterIndex === 0)?.status !== "SENT_MANUALLY" && (
                    <MarkSentManuallyButton dealId={deal.id} />
                  )}
                <MarkPeriodSentManuallyButton dealId={deal.id} />
                <CreateInvoiceButton dealId={deal.id} />
              </div>
            )}
            {(currentUser?.role === "ADMIN" || currentUser?.id === deal.ownerId) && deal.contractStatus === "SIGNED" && (
              <DunningPauseToggle dealId={deal.id} paused={deal.dunningPaused} />
            )}
            {(currentUser?.role === "ADMIN" || currentUser?.id === deal.ownerId) &&
              deal.contractStatus === "SIGNED" &&
              (() => {
                const p = parseProducts(deal.contractProducts);
                return p && (p.nextviewTour.selected || p.droneOptagelse.selected);
              })() && (
                <CancellationFeeButton
                  dealId={deal.id}
                  defaultDay={(deal.filmingAt ?? new Date()).toISOString().slice(0, 10) > todayDk() ? todayDk() : (deal.filmingAt ?? new Date()).toISOString().slice(0, 10)}
                  problem={cancellationFeeProblem(deal)}
                  today={todayDk()}
                />
              )}
            {deal.invoices.length > 0 ? (
              <ul className="mt-3 space-y-2 text-sm">
                {deal.invoices.map((inv) => {
                  // A tillægskontrakt's own rows say which product they're for.
                  const addOn = inv.addOnId ? addOnById.get(inv.addOnId) : undefined;
                  const { heading, rows } = isFeeRow(inv)
                    ? { heading: "Aflysning af optagelse", rows: [] }
                    : invoiceTooltip(addOn ? { contractProducts: addOn.products } : deal, inv.quarterIndex, inv.amount, inv.scheduledDate);
                  const label =
                    (addOn ? `${addOn.soldProduct}: ` : "") +
                    (isFeeRow(inv) ? `Aflysningsgebyr ${formatDate(inv.scheduledDate)}` : inv.quarterIndex === 0 ? "Etableringspris" : invoiceQuarterShortLabel(inv.scheduledDate)) +
                    (!addOn && !isFeeRow(inv) && inv.termNumber > 1 ? ` (kontraktperiode ${inv.termNumber})` : "");
                  return (
                  <li key={inv.id} className="flex flex-col gap-1.5 border-b border-slate-100 pb-2 last:border-0">
                    <div className="flex items-center justify-between gap-2">
                      <InvoiceLabelTooltip label={label} heading={heading} rows={rows} />
                      <span className="money font-medium text-slate-800">{formatDKK(inv.amount)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(() => {
                        const pillClass =
                          inv.status === "DRAFT_CREATED"
                            ? "shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"
                            : inv.status === "FAILED"
                            ? "shrink-0 whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"
                            : inv.status === "IMPORTED"
                            ? "shrink-0 whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
                            : inv.status === "SENT_MANUALLY"
                            ? "shrink-0 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700"
                            : "shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600";
                        // Sent through Dinero: hover shows when it went out and when it falls due.
                        const sentRows = [
                          ...(inv.sentAt ? [{ label: "Sendt", value: formatDate(inv.sentAt) }] : []),
                          ...(inv.dueDate ? [{ label: "Forfalder", value: formatDate(inv.dueDate) }] : []),
                        ];
                        return inv.status === "DRAFT_CREATED" && sentRows.length > 0 ? (
                          <InvoiceLabelTooltip
                            label={invoiceStatusLabel(inv)}
                            heading={inv.dineroInvoiceNumber ? `Faktura nr. ${inv.dineroInvoiceNumber}` : "Faktura i Dinero"}
                            rows={sentRows}
                            className={pillClass}
                          />
                        ) : (
                          <span className={pillClass} title={inv.failureReason ?? undefined}>
                            {invoiceStatusLabel(inv)}
                          </span>
                        );
                      })()}
                      {inv.collectViaBs && (
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${
                            !inv.bsCollection
                              ? "bg-sky-50 text-sky-700"
                              : inv.bsCollection.status === "PAID"
                              ? "bg-emerald-50 text-emerald-700"
                              : inv.bsCollection.status === "IN_FILE"
                              ? "bg-sky-50 text-sky-700"
                              : "bg-red-50 text-red-700"
                          }`}
                          title={inv.bsPaymentError ?? undefined}
                        >
                          {BS_PILL_LABEL[inv.bsCollection?.status ?? "NONE"]}
                        </span>
                      )}
                      {inv.creditedAt && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700" title={inv.creditReason ?? undefined}>
                          {inv.creditedFull ? "Krediteret" : `Krediteret ${formatDKK(inv.creditedAmount ?? 0)}`}
                          {inv.creditNoteNumber ? ` · kreditnota ${inv.creditNoteNumber}` : ""}
                        </span>
                      )}
                      {!inv.paidAt && dunningLabel(inv.dunningStep) && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800" title={inv.dunningAt ? formatDate(inv.dunningAt) : undefined}>
                          {dunningLabel(inv.dunningStep)}
                        </span>
                      )}
                      {[
                        { id: inv.dunningFirstMailId, name: "Påmindelse" },
                        { id: inv.dunningLastMailId, name: "Sidste påmindelse" },
                      ].map((m) => {
                        const mail = m.id ? deal.emails.find((e) => e.trackingId === m.id) : undefined;
                        if (!mail) return null;
                        return (
                          <span
                            key={m.name}
                            className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${mail.openedAt ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                            title={`Sendt ${formatDate(mail.sentAt)}${mail.openTimestamps.length ? ` - åbnet ${mail.openTimestamps.map((t) => formatDate(t)).join(", ")}` : ""}`}
                          >
                            {m.name}: {mail.openedAt ? `åbnet ${formatDate(mail.openedAt)}${mail.openCount > 1 ? ` (${mail.openCount} gange)` : ""}` : "ikke åbnet"}
                          </span>
                        );
                      })}
                      {inv.finalSettlement && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">Slutfaktura</span>
                      )}
                      {inv.debtCollectionAt && !inv.paidAt && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800" title={`Sendt til inkasso ${formatDate(inv.debtCollectionAt)}`}>
                          Inkasso
                        </span>
                      )}
                      {inv.paidAt && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                          Betalt {formatDate(inv.paidAt)}
                        </span>
                      )}
                      {!inv.paidAt && !inv.creditedFull && inv.status === "DRAFT_CREATED" && inv.quarterIndex >= 1 && (
                        // Netto+8 is set so it lands on the period's start date (see
                        // draftInvoiceLine in invoice-service.ts) - dueDate is stored
                        // since that change, scheduledDate covers older rows.
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Forfalder {formatDate(inv.dueDate ?? inv.scheduledDate)}
                        </span>
                      )}
                      {currentUser?.role === "ADMIN" && !inv.paidAt && inv.dineroInvoiceGuid && !inv.dineroInvoiceGuid.startsWith("TEST-") && (
                        <CheckPaymentButton invoiceId={inv.id} />
                      )}
                      {currentUser?.role === "ADMIN" && deal.eanNumber && !inv.sentAt && inv.failureReason?.startsWith("Oprettet, men ikke sendt") && inv.dineroInvoiceGuid && !inv.dineroInvoiceGuid.startsWith("TEST-") && (
                        <ResendEInvoiceButton invoiceId={inv.id} />
                      )}
                      {currentUser?.role === "ADMIN" && <MarkInvoicePaidButton invoiceId={inv.id} paid={Boolean(inv.paidAt)} />}
                      {currentUser?.role === "ADMIN" && <DeleteInvoiceButton invoiceId={inv.id} />}
                      {currentUser?.role === "ADMIN" && inv.sentAt && inv.dineroInvoiceGuid && !inv.dineroInvoiceGuid.startsWith("TEST-") && !inv.creditNoteGuid && (
                        <CreditInvoiceButton invoiceId={inv.id} amount={inv.amount} number={inv.dineroInvoiceNumber} />
                      )}
                    </div>
                    {inv.dunningError && !inv.paidAt && <p className="text-xs text-red-600">{inv.dunningError}</p>}
                    {inv.failureReason && (
                      <p className={inv.status === "FAILED" ? "text-xs text-red-600" : "text-xs text-amber-600"}>
                        {inv.failureReason}
                      </p>
                    )}
                  </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-400">
                Ingen faktura-kladder endnu. Oprettes automatisk hvert kvartal, når kontrakten er underskrevet og
                salgsbeløb + binding er udfyldt.
              </p>
            )}
          </section>

          <SeoSection dealId={deal.id} websiteUrl={deal.websiteUrl} audits={deal.seoAudits} />

          {currentUser?.role === "ADMIN" && (
            <CustomerReportSection
              dealId={deal.id}
              mpSkinId={deal.mpSkinId}
              reportInterval={deal.reportInterval}
              nextReportDueAt={deal.nextReportDueAt ? deal.nextReportDueAt.toISOString() : null}
              lastSentAt={deal.reports[0] ? deal.reports[0].sentAt.toISOString() : null}
              lastSentMethod={deal.reports[0]?.method ?? null}
              lastStatus={deal.reports[0]?.status ?? null}
              lastErrorMessage={deal.reports[0]?.errorMessage ?? null}
            />
          )}

          {/* Opsigelse is for admins only - sellers don't see it. */}
          {currentUser?.role === "ADMIN" && (
            <TerminationSection
              dealId={deal.id}
              noticePeriodMonths={deal.noticePeriodMonths}
              terminationNoticeAt={deal.terminationNoticeAt}
              contractEndDate={deal.contractEndDate}
              contractEndDateManual={deal.contractEndDateManual}
              isChurned={Boolean(deal.churnedAt)}
              isAdmin
            />
          )}

          {/* Sellers: the customer page as the customer's staff see it (tours, numbers, codes) - the logins are the admin's. */}
          {currentUser?.role !== "ADMIN" && currentUser && teamCan(currentUser, "sales") && (
            <section className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-sm">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Kundesiden</h2>
                <p className="mt-0.5 text-xs text-slate-500">Se, hvad kunden ser: tours, tal og koderne til hjemmesiden.</p>
              </div>
              <a href={`/kunde?som=${deal.id}`} target="_blank" rel="noopener" className="shrink-0 text-xs font-medium text-[#0071e3] hover:underline">
                Se som kunde ↗
              </a>
            </section>
          )}

          {currentUser?.role === "ADMIN" && (
            <CustomerAccessSection
              dealId={deal.id}
              accounts={deal.customerAccounts.map((c) => ({ ...c.account, role: c.role, canApprove: c.canApprove, expiresAt: c.expiresAt, byCustomer: Boolean(c.invitedById) }))}
              mayInvite={deal.customersMayInvite}
              defaultEmail={deal.contactEmail}
              defaultName={deal.contactName}
              branchCount={deal.branches.length}
              inviteLinks={deal.customerInviteLinks.filter((l) => l.uses < l.maxUses)}
              parent={deal.parent ? { id: deal.parent.id, name: dealName(deal.parent) } : null}
            />
          )}

          <CustomerLinkSection
            dealId={deal.id}
            parent={deal.parent}
            branches={deal.branches}
            linkableDeals={linkableDeals}
            combinedInvoicing={deal.combinedInvoicing}
          />
        </div>
      </div>
    </div>
  );
}
