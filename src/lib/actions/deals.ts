"use server";

import { shareChainAccess, unshareChainAccess } from "@/lib/customer-invite";
import { withdrawContractsOnLost } from "@/lib/contract-lost";
import { stopPendingBsCollections } from "@/lib/betalingsservice/service";
import { periodEndAt } from "@/lib/contract-term";
import { deleteDealArchived, hasSigned, SIGNED_NO_DELETE } from "@/lib/deal-archive";
import { noteNewOwner } from "@/lib/deal-owner";
import { releaseEstablishmentOnLive } from "@/lib/establishment-approval";
import { sendWelcomeMailOnLive } from "@/lib/welcome-mail";
import { createDuplicateDealRecord } from "@/lib/deal-duplicate";
import { leadInboxExitData } from "@/lib/lead-inbox";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addMonths } from "date-fns";
import { prisma } from "@/lib/db";
import { syncFixedTermEnd } from "@/lib/fixed-term";
import { normalizeEanNumber } from "@/lib/ean";
import { requireUser } from "@/lib/auth";
import { recalcCommission } from "@/lib/commission-service";
import { FINAL_INVOICE_TEXT_APPROVED, NEW_PAYMENT_TERMS_FROM, finalInvoiceContent, finalSettlementParts, markUnpaidForDebtCollection, sendFinalInvoice } from "@/lib/final-settlement";
import { buildDealEmailAddress } from "@/lib/email-address";
import { findDuplicateDeals, findPossibleDuplicates } from "@/lib/duplicates";
import { syncDealMeetingToCalendar, type CalendarSyncResult } from "@/lib/calendar-service";
import { resolveCustomerMentions } from "@/lib/customer-mentions";
import { sendContractSignedNotification } from "@/lib/notification-service";
import { logActivity } from "@/lib/activity";
import { dealName, formatDKK } from "@/lib/labels";
import { isPocketShareUrl, fetchPocketTranscript } from "@/lib/pocket-transcript";
import { filmingTime } from "@/lib/filming-time";
import type { DealStage, CommissionFrequency, CommissionStatus } from "@prisma/client";

const CONTRACT_MANAGED_STAGES: DealStage[] = ["CONTRACT_SENT", "CONTRACT_SIGNED"];

/**
 * Parses a mødedato "datetime-local" value (e.g. "2026-10-06T10:00") as the
 * intended Europe/Copenhagen wall-clock digits stored in UTC - the same
 * convention calendar-service's toWallClockDateTime reads back. Explicit "Z"
 * so it never depends on the server's own timezone. Clients must send the raw
 * field value, not new Date(value).toISOString(): that converts from the
 * browser's local time to real UTC and sent invites 2 hours early in summer.
 */
function parseMeetingDate(raw: string): Date {
  const value = raw.trim();
  return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(value) ? value : `${value}Z`);
}
/** Every customer's cost in hours must be known - the filming time is filled in before a deal goes Live. */
const FILMING_TIME_REQUIRED = "Registrér filmtiden i timeregistreringen (kategori Filming) - eller udfyld knappen \"Filmtid\" - før dealen kan sættes Live.";

export async function createDealManual(formData: FormData) {
  const user = await requireUser();

  const companyName = String(formData.get("companyName") || "").trim();
  if (!companyName) throw new Error("Firmanavn er påkrævet");

  const displayName = String(formData.get("displayName") || "").trim() || null;
  const ownerId = String(formData.get("ownerId") || user.id);
  const cvrNumber = String(formData.get("cvrNumber") || "").trim() || null;
  const address = String(formData.get("address") || "") || null;
  const addressLatRaw = String(formData.get("addressLat") || "");
  const addressLonRaw = String(formData.get("addressLon") || "");
  const latitude = addressLatRaw ? parseFloat(addressLatRaw) : null;
  const longitude = addressLonRaw ? parseFloat(addressLonRaw) : null;
  const contactName = String(formData.get("contactName") || "") || null;
  const contactEmail = String(formData.get("contactEmail") || "") || null;
  const contactPhone = String(formData.get("contactPhone") || "") || null;

  // The same lead sent twice (a double click, or back and send again): open the one just made instead of a copy.
  const justMade = await prisma.deal.findFirst({
    where: {
      importType: "MANUAL",
      ownerId,
      companyName: { equals: companyName, mode: "insensitive" },
      cvrNumber,
      address,
      createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
  });
  if (justMade) redirect(`/arpo/deals/${justMade.id}`);

  const duplicates = await findPossibleDuplicates({ companyName, displayName, cvrNumber, address });

  const deal = await prisma.deal.create({
    data: {
      companyName,
      displayName,
      cvrNumber,
      address,
      latitude,
      longitude,
      contactName,
      contactEmail,
      contactPhone,
      ownerId,
      importType: "MANUAL",
    },
  });

  await prisma.deal.update({
    where: { id: deal.id },
    data: { dealEmailAddress: buildDealEmailAddress(deal.id) },
  });

  await logActivity({
    type: "DEAL_CREATED",
    message: `${user.name} oprettede lead ${dealName(deal)}`,
    actorId: user.id,
    dealId: deal.id,
  });

  revalidatePath("/arpo/deals");
  redirect(duplicates.length > 0 ? `/arpo/deals/${deal.id}?dup=1` : `/arpo/deals/${deal.id}`);
}

export async function duplicateDeal(dealId: string) {
  await requireUser();
  const deal = await createDuplicateDealRecord(dealId);

  revalidatePath("/arpo/deals");
  redirect(`/arpo/deals/${deal.id}`);
}

export type UpdateDealResult =
  | {
      ok: true;
      message: string;
      duplicate: { id: string; companyName: string } | null;
    }
  | { ok: false; error: string };

export async function updateDeal(dealId: string, formData: FormData): Promise<UpdateDealResult> {
  const user = await requireUser();

  try {
    return await updateDealInner(dealId, formData, user);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Der opstod en uventet fejl ved gem.";
    return { ok: false, error: message };
  }
}

async function updateDealInner(
  dealId: string,
  formData: FormData,
  user: Awaited<ReturnType<typeof requireUser>>
): Promise<UpdateDealResult> {
  const companyName = String(formData.get("companyName") || "").trim();
  const displayName = String(formData.get("displayName") || "").trim() || null;
  const cvrNumber = String(formData.get("cvrNumber") || "").trim() || null;
  const address = String(formData.get("address") || "") || null;
  const addressLatRaw = String(formData.get("addressLat") || "");
  const addressLonRaw = String(formData.get("addressLon") || "");
  const contactName = String(formData.get("contactName") || "") || null;
  const contactEmail = String(formData.get("contactEmail") || "") || null;
  const contactPhone = String(formData.get("contactPhone") || "") || null;
  const invoiceEmail = String(formData.get("invoiceEmail") || "").trim() || null;
  const eanNumber = normalizeEanNumber(String(formData.get("eanNumber") ?? ""));
  // Dinero only sends an e-invoice to a contact with a CVR number.
  if (eanNumber && !cvrNumber) throw new Error("Udfyld CVR-nummer - Dinero kræver kundens CVR for at sende EAN-fakturaer.");
  const ownerId = String(formData.get("ownerId") || "");
  let stage = String(formData.get("stage") || "LEAD") as DealStage;
  // Meetings are booked and moved only with "Book møde" at the top of the deal - the form's date is never saved here.
  const meetingDateRaw = "";

  const existing = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });

  // An empty field means "leave unchanged", not "clear".
  const meetingDate = meetingDateRaw ? parseMeetingDate(meetingDateRaw) : existing.meetingDate;
  // A newly set/changed meeting time on a deal still at Lead/Kontaktet means
  // the meeting is booked (the form's own onChange does the same on screen).
  // Only on an actual date change, so a deal deliberately moved back to Lead
  // with its old date still in the field stays where it was put.
  const meetingDateChanged = Boolean(meetingDateRaw) && meetingDate?.getTime() !== existing.meetingDate?.getTime();
  if (meetingDateChanged && (stage === "LEAD" || stage === "CONTACTED")) {
    stage = "MEETING_BOOKED";
  }
  // Only block the save when the stage is actually changing into Møde
  // booket without a date - a deal that's already sitting in that stage
  // (e.g. one imported without a meeting date ever set) must still be
  // saveable for unrelated edits, not crash on every single save forever.
  if (stage === "MEETING_BOOKED" && existing.stage !== "MEETING_BOOKED" && !meetingDate) {
    throw new Error("Book mødet med Book møde øverst på dealen - så kommer dealen selv i Møde booket.");
  }
  if (stage === "LIVE" && existing.stage !== "LIVE" && (await filmingTime(existing)).minutes == null) {
    throw new Error(FILMING_TIME_REQUIRED);
  }

  // Non-admins can't manually jump into a contract-managed stage from this
  // dropdown - that's driven by the actual contract-sending flow instead.
  // Fall back to the existing stage rather than throwing, since this field
  // has no client-side guard and a thrown error here would otherwise crash
  // the whole page (Next.js redacts the real message in production anyway).
  const blockedStageChange = user.role !== "ADMIN" && CONTRACT_MANAGED_STAGES.includes(stage) && stage !== existing.stage;
  if (blockedStageChange) {
    stage = existing.stage;
  }

  // Solgt til, binding, salgsbeløb, solgt dato and etableringspris are set by
  // the contract-builder flow (or backfilled on import) and shown read-only
  // here - only an admin who's clicked "Ret manuelt" gets real inputs for
  // them, so their absence from the form means "leave unchanged", not "clear".
  const canEditContractFields = user.role === "ADMIN";
  const soldProduct =
    canEditContractFields && formData.has("soldProduct")
      ? formData.getAll("soldProduct").map(String).filter(Boolean).join(", ") || null
      : existing.soldProduct;
  const bindingMonths =
    canEditContractFields && formData.has("bindingMonths")
      ? (() => {
          const raw = String(formData.get("bindingMonths") || "");
          return raw ? parseInt(raw, 10) : null;
        })()
      : existing.bindingMonths;
  const saleAmount =
    canEditContractFields && formData.has("saleAmount")
      ? (() => {
          const raw = String(formData.get("saleAmount") || "");
          return raw ? Math.round(parseFloat(raw)) : null;
        })()
      : existing.saleAmount;
  // The monthly price after the binding (section 3) - empty, or the same as the price, means the same price runs on.
  const renewalAmount =
    canEditContractFields && formData.has("renewalAmount")
      ? (() => {
          const raw = String(formData.get("renewalAmount") || "").trim();
          if (!raw) return null;
          const v = Math.round(parseFloat(raw));
          if (!Number.isFinite(v) || v < 1 || v > 10_000_000) throw new Error("Angiv en gyldig månedlig pris ved forlængelse - eller lad feltet stå tomt.");
          return v === saleAmount ? null : v;
        })()
      : existing.renewalAmount;
  const soldAt =
    canEditContractFields && formData.has("soldAt")
      ? (() => {
          const raw = String(formData.get("soldAt") || "");
          return raw ? new Date(raw) : null;
        })()
      : existing.soldAt;
  const establishmentFee =
    canEditContractFields && formData.has("establishmentFee")
      ? (() => {
          const raw = String(formData.get("establishmentFee") || "");
          return raw ? Math.round(parseFloat(raw)) : null;
        })()
      : existing.establishmentFee;

  // Live-dato is normally set automatically when a deal first moves to
  // Live; an admin with "Ret manuelt" open can override it explicitly.
  const liveAtOverrideRaw =
    canEditContractFields && formData.has("liveAt") ? String(formData.get("liveAt") || "") : "";
  const liveAt = liveAtOverrideRaw
    ? new Date(liveAtOverrideRaw)
    : stage === "LIVE" && !existing.liveAt
      ? new Date()
      : existing.liveAt;

  const stageDateUpdates: Record<string, Date> = {};
  if (["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"].includes(stage) && !existing.contractSignedAt) {
    stageDateUpdates.contractSignedAt = new Date();
  }
  if (stage === "FILMED" && !existing.filmedAt) stageDateUpdates.filmedAt = new Date();
  // Fakturering skal altid regnes fra live-/afleveringsdatoen, ikke en
  // tidligere fastfrosset værdi - resync hver gang dealen gemmes mens den
  // er Live, så en senere rettelse af Live-dato ikke efterlader den skæv.
  if (stage === "LIVE" && liveAt) stageDateUpdates.billingStartDate = liveAt;
  // "Underskrevet" er i praksis samme begivenhed som salget - når en admin
  // retter salgsdatoen manuelt, skal den underskrevne dato følge med, så de
  // to ikke kan drive fra hinanden (fx efter en forkert automatisk dato).
  if (canEditContractFields && formData.has("soldAt") && soldAt) {
    stageDateUpdates.contractSignedAt = soldAt;
  }

  // A termination's "Ophører"-date is a term boundary computed from
  // billingStartDate - if it was registered before Live-dato existed (or
  // bindingMonths later got corrected), that boundary was based on
  // incomplete data and goes stale. Recompute it on every save of a deal
  // with an active, not-yet-churned opsigelse (cheap and idempotent) so it
  // self-heals instead of silently drifting from the actual binding terms.
  // Skipped once an admin has manually overridden it (e.g. a negotiated
  // exception to the usual tacit-renewal terms) - that's a deliberate,
  // stated value, not a stale one to correct back.
  const effectiveBillingStartDate = stageDateUpdates.billingStartDate ?? existing.billingStartDate;
  if (
    existing.terminationNoticeAt &&
    existing.noticePeriodMonths &&
    !existing.churnedAt &&
    !existing.contractEndDateManual
  ) {
    const recomputedEndDate = computeContractEndDate(
      { billingStartDate: effectiveBillingStartDate, bindingMonths, renewalMonths: existing.renewalMonths },
      existing.terminationNoticeAt,
      existing.noticePeriodMonths
    );
    if (recomputedEndDate.getTime() !== existing.contractEndDate?.getTime()) {
      stageDateUpdates.contractEndDate = recomputedEndDate;
    }
  }

  // A suggestion picked from the address autocomplete comes with fresh coordinates to store directly.
  // Otherwise, if the address text changed, clear any stale coordinates so the map re-geocodes it.
  const addressChanged = address !== existing.address;
  const latitude = addressLatRaw ? parseFloat(addressLatRaw) : addressChanged ? null : existing.latitude;
  const longitude = addressLonRaw ? parseFloat(addressLonRaw) : addressChanged ? null : existing.longitude;

  const duplicates =
    companyName && companyName.toLowerCase() !== existing.companyName.toLowerCase()
      ? await findDuplicateDeals(companyName, dealId)
      : [];

  await prisma.deal.update({
    where: { id: dealId },
    data: {
      companyName,
      displayName,
      cvrNumber,
      address,
      latitude,
      longitude,
      contactName,
      contactEmail,
      contactPhone,
      invoiceEmail,
      eanNumber,
      // An EAN customer gets e-invoices via NemHandel - never Betalingsservice.
      ...(eanNumber ? { paymentMethod: "INVOICE" as const } : {}),
      ownerId,
      stage,
      ...leadInboxExitData(stage),
      meetingDate,
      soldProduct,
      bindingMonths,
      saleAmount,
      renewalAmount,
      soldAt,
      establishmentFee,
      liveAt,
      ...stageDateUpdates,
    },
  });
  await syncFixedTermEnd(dealId).catch(() => {});
  // An EAN (e-invoices): invoices waiting for Betalingsservice are paid as e-invoices instead - never drawn.
  if (eanNumber) await stopPendingBsCollections(dealId).catch(() => {});

  // A manually-corrected sold product/price (via "Ret manuelt") should also
  // show up in "Ydelser" below, not just the auto-fill from the contract
  // flow - otherwise a hand-fixed deal never gets tracked there. Only synced
  // for a single product, since the manual fields don't carry a per-product
  // price breakdown for us to split across several.
  if (canEditContractFields && formData.has("soldProduct") && soldProduct && !soldProduct.includes(",")) {
    const amount = saleAmount && saleAmount > 0 ? saleAmount : establishmentFee ?? 0;
    const existingItem = await prisma.dealItem.findFirst({ where: { dealId, productType: soldProduct } });
    if (existingItem) {
      await prisma.dealItem.update({ where: { id: existingItem.id }, data: { amount, isFree: amount === 0 } });
    } else {
      await prisma.dealItem.create({ data: { dealId, productType: soldProduct, amount, isFree: amount === 0 } });
    }
  }

  await recalcCommission(dealId);

  // Saving the form with a new stage (e.g. Lead -> Møde booket after picking
  // a mødedato) is announced in the activity feed like any other stage move.
  if (stage !== existing.stage) {
    await logStageActivity(user, { ...existing, companyName, displayName }, stage);
  }
  await releaseEstablishmentOnLive(dealId, existing.stage, stage, user.id);
  await sendWelcomeMailOnLive(dealId, existing.stage, stage, user.id);

  const lostReason = String(formData.get("lostReason") || "").trim();
  if (stage === "LOST" && existing.stage !== "LOST" && lostReason) {
    await prisma.note.create({ data: { dealId, authorId: user.id, body: `Tabt: ${lostReason}`, kind: "MANUAL" } });
  }
  // Tabt: a contract out for signing is withdrawn (its link stops working).
  if (stage === "LOST" && existing.stage !== "LOST") await lostContractNote(dealId, user.id, await withdrawContractsOnLost(dealId));

  if (stage === "CONTRACT_SIGNED" && existing.stage !== "CONTRACT_SIGNED") {
    await sendContractSignedNotification(dealId);
  }

  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/commission");
  revalidatePath(`/arpo/deals/${dealId}`);

  return {
    ok: true,
    message: blockedStageChange ? "Gemt (stadiet styres via kontrakten og blev ikke ændret)" : "Gemt",
    duplicate: duplicates.length > 0 ? { id: duplicates[0].id, companyName: duplicates[0].companyName } : null,
  };
}

/** The activity-feed line for a deal moving into a stage worth announcing -
 * shared by every path that changes the stage (board, form, booking). */
async function logStageActivity(
  user: { id: string; name: string },
  deal: Parameters<typeof dealName>[0] & { id: string },
  newStage: DealStage
) {
  const name = dealName(deal);
  const stageActivityMessage: Partial<Record<DealStage, string>> = {
    MEETING_BOOKED: `${user.name} bookede møde med ${name}`,
    FILMING_BOOKED: `${user.name} flyttede ${name} til booket filmning dag`,
    FILMED: `${user.name} markerede ${name} som filmet`,
    REVIEW: `${user.name} flyttede ${name} til gennemgang inden live`,
    LIVE: `${name} gik live`,
    LOST: `${user.name} markerede ${name} som tabt`,
  };
  const message = stageActivityMessage[newStage];
  if (message) {
    await logActivity({ type: `DEAL_STAGE_${newStage}`, message, actorId: user.id, dealId: deal.id });
  }
}

export async function updateDealStage(dealId: string, newStage: DealStage) {
  const user = await requireUser();

  if (user.role !== "ADMIN" && CONTRACT_MANAGED_STAGES.includes(newStage)) {
    throw new Error("Denne fase styres automatisk via kontrakten på dealens side.");
  }

  const existing = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });

  if (newStage === "MEETING_BOOKED" && !existing.meetingDate) {
    throw new Error("Åbn dealen og angiv en mødedato før den kan sættes til 'Møde booket'.");
  }
  if (newStage === "LIVE" && existing.stage !== "LIVE" && (await filmingTime(existing)).minutes == null) {
    throw new Error(FILMING_TIME_REQUIRED);
  }

  const stageDateUpdates: Record<string, Date> = {};
  if (["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED", "REVIEW", "LIVE"].includes(newStage) && !existing.contractSignedAt) {
    stageDateUpdates.contractSignedAt = new Date();
  }
  if (newStage === "FILMED" && !existing.filmedAt) stageDateUpdates.filmedAt = new Date();
  if (newStage === "LIVE" && !existing.liveAt) {
    stageDateUpdates.liveAt = new Date();
    if (!existing.billingStartDate) stageDateUpdates.billingStartDate = stageDateUpdates.liveAt;
  }

  // See the matching comment in updateDealInner: a termination's "Ophører"
  // date is a boundary computed from billingStartDate, so it must be
  // recomputed if that only just became known here.
  if (
    stageDateUpdates.billingStartDate &&
    existing.terminationNoticeAt &&
    existing.noticePeriodMonths &&
    !existing.churnedAt &&
    !existing.contractEndDateManual
  ) {
    stageDateUpdates.contractEndDate = computeContractEndDate(
      { billingStartDate: stageDateUpdates.billingStartDate, bindingMonths: existing.bindingMonths, renewalMonths: existing.renewalMonths },
      existing.terminationNoticeAt,
      existing.noticePeriodMonths
    );
  }

  await prisma.deal.update({
    where: { id: dealId },
    data: { stage: newStage, ...stageDateUpdates, ...leadInboxExitData(newStage) },
  });

  if (newStage !== existing.stage) {
    await logStageActivity(user, existing, newStage);
  }
  // Tabt: a contract out for signing is withdrawn (its link stops working).
  if (newStage === "LOST" && existing.stage !== "LOST") await lostContractNote(dealId, user.id, await withdrawContractsOnLost(dealId));
  await releaseEstablishmentOnLive(dealId, existing.stage, newStage, user.id);
  await sendWelcomeMailOnLive(dealId, existing.stage, newStage, user.id);
  // A contract that isn't renewed: its end date once billing has started (lib/fixed-term.ts).
  await syncFixedTermEnd(dealId).catch(() => {});

  revalidatePath("/arpo/deals");
  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/commission");
}

/**
 * Used by the board view's drag-and-drop: dropping a deal into "Møde
 * booket" prompts for the meeting date right there, instead of requiring a
 * trip to the full edit form first (which updateDealStage otherwise demands).
 */
export async function setMeetingDateAndStage(
  dealId: string,
  meetingDateIso: string,
  /** Booked from the ringeliste: whoever booked the meeting takes the lead over (not whoever put it on the list). */
  fromCallList = false
) {
  const user = await requireUser();

  const meetingDate = parseMeetingDate(meetingDateIso);
  if (isNaN(meetingDate.getTime())) throw new Error("Ugyldig mødedato.");

  const existing = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  // A first meeting that was held (its day is over) and is now replaced by a new one - a new round, more than 2 months
  // later: the old one is kept in the meeting history as held, and the new booking counts as a booked meeting.
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date());
  const replacesHeld = Boolean(existing.meetingDate && existing.meetingDate.toISOString().slice(0, 10) < today && existing.meetingDate.getTime() !== meetingDate.getTime());
  if (replacesHeld) {
    await prisma.followUpMeeting.create({ data: { dealId, at: existing.meetingDate!, durationMinutes: existing.meetingDurationMinutes, googleEventId: existing.googleCalendarEventId, organizerId: existing.meetingInviterId, createdById: user.id, wasFirst: true } });
  }
  const wasAlreadyBooked = existing.stage === "MEETING_BOOKED" && !replacesHeld;

  // Only a lead that is on a ringeliste - the deal page and the board keep the owner as it is.
  const takeOver = fromCallList === true && Boolean(existing.callListId) && existing.ownerId !== user.id;
  const deal = await prisma.deal.update({
    where: { id: dealId },
    // A new round: the held meeting's calendar event stays where it was - the next invitation makes a new one.
    data: { stage: "MEETING_BOOKED", meetingDate, inLeadInbox: false, ...(replacesHeld ? { googleCalendarEventId: null, meetingInviterId: null } : {}), ...(takeOver ? { ownerId: user.id } : {}) },
  });
  if (takeOver) await noteNewOwner(dealId, existing.ownerId, user, "bookede mødet fra ringelisten");

  // Only the actual booking is activity-worthy - this action is also used to
  // reschedule a meeting that's already booked (e.g. re-opening "Book møde"
  // to pick a new time), which shouldn't re-log the same "bookede møde med"
  // line every time.
  if (!wasAlreadyBooked) {
    await logActivity({
      type: "DEAL_STAGE_MEETING_BOOKED",
      message: `${user.name} bookede møde med ${dealName(deal)}`,
      actorId: user.id,
      dealId,
    });
  }

  revalidatePath("/arpo/deals");
  revalidatePath(`/arpo/deals/${dealId}`);
}

/** "Send kalender invitation" button on the deal page - calendar invites are
 * never sent automatically (e.g. just from booking a meeting or saving the
 * deal), only when explicitly requested here. `extraAttendeeUserIds` lets
 * whoever sends it pull in colleagues too (e.g. Gustav inviting Victor
 * along), on top of the deal owner and the customer contact.
 *
 * `meetingDateRaw` is the mødedato field's current on-screen value (read by
 * the button directly, not from the deal's already-saved one) - the field
 * sits right next to this button but belongs to the separate "Gem
 * ændringer" form, so without this a date typed in but not yet saved would
 * silently send an invite for the stale, already-saved date instead. */
export async function sendCalendarInvite(
  dealId: string,
  extraAttendeeUserIds: string[] = [],
  meetingDateRaw?: string,
  customBody?: string,
  durationMinutes?: number,
  contactEmail?: string,
  /** An online meeting (Google Meet in the invitation) - in person by default. */
  online?: boolean
): Promise<CalendarSyncResult> {
  const user = await requireUser();
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });

  // The customer address the invite goes to, as typed in the booking panel -
  // saved onto the deal itself so it's its contact email from then on.
  const email = contactEmail?.trim();
  if (email && email !== deal.contactEmail) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { synced: false, reason: `Ugyldig e-mail: ${email}` };
    await prisma.deal.update({ where: { id: dealId }, data: { contactEmail: email } });
  }

  const meetingDate = meetingDateRaw ? parseMeetingDate(meetingDateRaw) : deal.meetingDate;
  if (!meetingDate || isNaN(meetingDate.getTime())) return { synced: false, reason: "Angiv en mødedato først." };

  // Sending the invite for a deal still at Lead/Kontaktet books the meeting.
  if (deal.stage === "LEAD" || deal.stage === "CONTACTED") {
    await setMeetingDateAndStage(dealId, meetingDate.toISOString());
  } else if (meetingDate.getTime() !== deal.meetingDate?.getTime()) {
    await prisma.deal.update({ where: { id: dealId }, data: { meetingDate } });
  }

  const extraUsers = extraAttendeeUserIds.length
    ? await prisma.user.findMany({ where: { id: { in: extraAttendeeUserIds } }, select: { email: true } })
    : [];

  const resolvedCustomBody = customBody ? await resolveCustomerMentions(customBody) : customBody;

  const result = await syncDealMeetingToCalendar(
    dealId,
    extraUsers.map((u) => u.email),
    resolvedCustomBody,
    durationMinutes,
    // Whoever books the meeting is the one inviting - also when someone else made the call list or owns the deal.
    user.id,
    online
  );
  revalidatePath(`/arpo/deals/${dealId}`);
  return result;
}

/** Says on the deal what was withdrawn when it was marked Tabt. */
async function lostContractNote(dealId: string, authorId: string, w: { contract: boolean; addOns: number }) {
  if (!w.contract && !w.addOns) return;
  const what = [w.contract ? "den sendte kontrakt" : "", w.addOns ? (w.addOns === 1 ? "en sendt tillægskontrakt" : `${w.addOns} sendte tillægskontrakter`) : ""].filter(Boolean).join(" og ");
  await prisma.note.create({ data: { dealId, authorId, kind: "MANUAL", body: `Dealen er markeret som tabt - ${what} er trukket tilbage, og kundens link virker ikke længere.` } }).catch(() => {});
}

/** Marks a deal Tabt with the reason saved as a note on it ("Tabt: ...") -
 * every "Markér som tabt" (ringeliste, board, deal page) asks for one. */
export async function markDealLost(dealId: string, reason: string) {
  const user = await requireUser();
  const trimmed = reason.trim();
  if (!trimmed) throw new Error("Skriv en årsag til, at dealen er tabt.");
  await updateDealStage(dealId, "LOST");
  await prisma.note.create({ data: { dealId, authorId: user.id, body: `Tabt: ${trimmed}`, kind: "MANUAL" } });
  revalidatePath(`/arpo/deals/${dealId}`);
}

/**
 * "Ring ikke": the company asked not to be called (or is reklamebeskyttet). Marks the deal Tabt with a note
 * and keeps the mark, so no list puts it back on a ringeliste. Lifting it again is for an admin.
 */
export async function markDoNotCall(dealId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const deal = await prisma.deal.findUnique({ where: { id: String(dealId) }, select: { id: true, stage: true, doNotCallAt: true } });
  if (!deal) return { ok: false, error: "Dealen findes ikke længere." };
  if (deal.doNotCallAt) return { ok: true };
  if (!["LEAD", "CONTACTED", "LOST"].includes(deal.stage)) return { ok: false, error: "Dealen er længere i forløbet end en ringeliste." };
  if (deal.stage !== "LOST") await updateDealStage(deal.id, "LOST");
  await prisma.deal.update({ where: { id: deal.id }, data: { doNotCallAt: new Date(), doNotCallBy: user.name } });
  await prisma.note.create({ data: { dealId: deal.id, authorId: user.id, body: "Tabt: Ring ikke. De vil ikke ringes op igen.", kind: "MANUAL" } });
  revalidatePath(`/arpo/deals/${deal.id}`);
  revalidatePath("/arpo/ringeliste");
  return { ok: true };
}

/** Lifts "Ring ikke" (admin only), e.g. when the company itself asks to be called after all. */
export async function liftDoNotCall(dealId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false, error: "Kun en admin kan fjerne Ring ikke." };
  await prisma.deal.update({ where: { id: String(dealId) }, data: { doNotCallAt: null, doNotCallBy: null } });
  await prisma.note.create({ data: { dealId: String(dealId), authorId: user.id, body: "Ring ikke er fjernet.", kind: "MANUAL" } });
  revalidatePath(`/arpo/deals/${dealId}`);
  return { ok: true };
}

/**
 * Excludes/re-includes a deal from provision entirely - e.g. so the owner
 * (say Gustav) can stay on the deal for pipeline tracking without it ever
 * generating commission for them.
 */
export async function setCommissionExcluded(dealId: string, excluded: boolean) {
  await requireUser();
  await prisma.deal.update({ where: { id: dealId }, data: { commissionExcluded: excluded } });
  await recalcCommission(dealId);
  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/commission");
}

/**
 * Deletes a deal and everything tied to it (notes, emails, invoices,
 * commission, items, renewal history) via cascade - kept whole first, so it
 * can be put back from "Slettede kunder" (lib/deal-archive.ts).
 */
/**
 * Deletes a deal (kept under Slettede, so it can be put back). A customer
 * who has signed: only an admin, typing the customer's name as `confirmName`.
 */
export async function deleteDeal(dealId: string, confirmName?: string): Promise<{ error: string } | void> {
  const user = await requireUser();
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  if (user.role !== "ADMIN" && deal.ownerId !== user.id) {
    return { error: "Du kan kun slette dine egne deals." };
  }
  const signed = hasSigned(deal);
  if (signed) {
    if (user.role !== "ADMIN") return { error: "Kunden har skrevet under - kun en admin kan slette den." };
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
    if (!confirmName || norm(confirmName) !== norm(dealName(deal))) return { error: "Navnet passer ikke - dealen er ikke slettet." };
  }
  await deleteDealArchived(dealId, user.name, signed);
  if (signed) await logActivity({ type: "DEAL_UPDATED", message: `${user.name} slettede den underskrevne kunde ${dealName(deal)} (kan sættes tilbage under Slettede)`, actorId: user.id });
  revalidatePath("/arpo/deals");
  redirect("/arpo/deals");
}

/** Resolves a detected import duplicate by keeping one deal and deleting the other. */
export async function resolveDuplicate(keepId: string, deleteId: string): Promise<{ keptId: string } | { error: string }> {
  const user = await requireUser();
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: deleteId }, select: { ownerId: true, contractSignedAt: true, contractStatus: true, stage: true } });
  if (user.role !== "ADMIN" && deal.ownerId !== user.id) return { error: "Du kan kun slette dine egne deals." };
  if (hasSigned(deal)) return { error: SIGNED_NO_DELETE };
  await deleteDealArchived(deleteId, user.name);
  revalidatePath("/arpo/deals");
  return { keptId: keepId };
}

/**
 * Groups a deal under another deal (customer) as a branch/department - e.g.
 * several locations of the same chain shown together - without merging any
 * actual data: each branch keeps its own CVR number, contract, invoicing
 * and commission entirely independently.
 */
export async function linkDealToParent(
  dealId: string,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const parentDealId = String(formData.get("parentDealId") || "");
  if (!parentDealId) return { ok: false, error: "Vælg en kunde at kæde sammen med." };
  if (parentDealId === dealId) return { ok: false, error: "En deal kan ikke kædes sammen med sig selv." };

  const parent = await prisma.deal.findUniqueOrThrow({ where: { id: parentDealId } });
  if (parent.parentDealId) {
    return { ok: false, error: "Den valgte kunde er allerede en afdeling af en anden kunde." };
  }

  await prisma.deal.update({ where: { id: dealId }, data: { parentDealId } });
  // The chain's customer logins see the new location too - giving customers access is an admin's call (as under Kundens
  // login), so only when an admin links; otherwise an admin does it there ("giv dem adgang til hele kæden").
  if (user.role === "ADMIN") await shareChainAccess(parentDealId);
  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath(`/arpo/deals/${parentDealId}`);
  return { ok: true };
}

/**
 * Attaches several deals as branches under this deal in one go - lets a
 * customer with many locations (e.g. 5 addresses under the same chain) be
 * linked up from the parent's page instead of one-by-one from each branch.
 */
export async function linkBranchesToDeal(
  parentDealId: string,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const branchDealIds = formData.getAll("branchDealIds").map(String).filter(Boolean);
  if (branchDealIds.length === 0) return { ok: false, error: "Vælg mindst én afdeling at kæde sammen." };
  if (branchDealIds.includes(parentDealId)) {
    return { ok: false, error: "En deal kan ikke kædes sammen med sig selv." };
  }

  const parent = await prisma.deal.findUniqueOrThrow({ where: { id: parentDealId } });
  if (parent.parentDealId) {
    return { ok: false, error: "Denne kunde er allerede en afdeling af en anden kunde." };
  }

  const branches = await prisma.deal.findMany({ where: { id: { in: branchDealIds } } });
  if (branches.some((b) => b.parentDealId)) {
    return { ok: false, error: "En af de valgte afdelinger er allerede kædet sammen med en anden kunde." };
  }

  await prisma.deal.updateMany({ where: { id: { in: branchDealIds } }, data: { parentDealId } });
  // The chain's customer logins see the new locations too.
  if (user.role === "ADMIN") await shareChainAccess(parentDealId);
  revalidatePath(`/arpo/deals/${parentDealId}`);
  for (const id of branchDealIds) revalidatePath(`/arpo/deals/${id}`);
  return { ok: true };
}

export async function unlinkDealFromParent(dealId: string) {
  await requireUser();
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  await prisma.deal.update({ where: { id: dealId }, data: { parentDealId: null } });
  // No longer part of the chain: the chain's customer logins lose this location again.
  if (deal.parentDealId) await unshareChainAccess(deal.parentDealId, dealId);
  revalidatePath(`/arpo/deals/${dealId}`);
  if (deal.parentDealId) revalidatePath(`/arpo/deals/${deal.parentDealId}`);
}

/**
 * Opt-in toggle (set on the parent only) for billing linked branches that
 * share this deal's exact cvrNumber as one combined Dinero invoice instead
 * of one each - see Deal.combinedInvoicing. Deliberately per-group and
 * off by default: most linked branches (e.g. a chain's locations) are
 * independent legal entities with their own CVR and must stay billed
 * separately, so this only ever needs flipping on for the rarer case of
 * one company with several deals under the same CVR.
 */
export async function setCombinedInvoicing(dealId: string, enabled: boolean): Promise<void> {
  await requireUser();
  await prisma.deal.update({ where: { id: dealId }, data: { combinedInvoicing: enabled } });
  revalidatePath(`/arpo/deals/${dealId}`);
}

export async function addNote(
  dealId: string,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  let body = String(formData.get("body") || "").trim();
  const kind = String(formData.get("kind") || "MANUAL") === "AI_MEETING" ? "AI_MEETING" : "MANUAL";
  if (!body) return { ok: false, error: "Skriv en note først." };

  // A bare Pocket share link pasted into the AI-mødenote field means "fetch
  // the whole thing for me" - expand it server-side (all tabs: summary,
  // to-dos, full transcript) instead of saving just the link.
  if (kind === "AI_MEETING") {
    const pocketUrl = isPocketShareUrl(body);
    if (pocketUrl) {
      try {
        const { body: transcriptBody } = await fetchPocketTranscript(pocketUrl);
        body = transcriptBody;
      } catch {
        return { ok: false, error: "Kunne ikke hente mødereferatet fra Pocket-linket. Prøv igen, eller indsæt teksten manuelt." };
      }
    }
  }

  await prisma.note.create({
    data: { dealId, authorId: user.id, body, kind },
  });

  revalidatePath(`/arpo/deals/${dealId}`);
  return { ok: true };
}

/** Only the note's own author or an admin can delete it - same rule as
 * everywhere else in the app a note/comment-style record can be removed. */
export async function deleteNote(noteId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const note = await prisma.note.findUniqueOrThrow({ where: { id: noteId } });
  if (user.role !== "ADMIN" && note.authorId !== user.id) {
    return { ok: false, error: "Du kan kun slette dine egne noter." };
  }

  await prisma.note.delete({ where: { id: noteId } });
  revalidatePath(`/arpo/deals/${note.dealId}`);
  return { ok: true };
}

/** Quick inline rename (e.g. from the Ringeliste queue, where a lead often
 * starts out named after a guessed URL slug) - sets displayName rather than
 * touching companyName, so a CVR-verified legal name is never overwritten. */
export async function renameDeal(dealId: string, name: string) {
  await requireUser();
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Navnet må ikke være tomt.");

  await prisma.deal.update({ where: { id: dealId }, data: { displayName: trimmed } });
  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/ringeliste");
  revalidatePath(`/arpo/deals/${dealId}`);
}

/** Quick inline phone-number add/edit from the Ringeliste queue, where a
 * scraped or Facebook/CVR-guessed lead often starts out with none. */
export async function updateDealPhone(dealId: string, phone: string) {
  await requireUser();
  const trimmed = phone.trim();
  if (!trimmed) throw new Error("Telefonnummeret må ikke være tomt.");

  await prisma.deal.update({ where: { id: dealId }, data: { contactPhone: trimmed } });
  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/ringeliste");
  revalidatePath(`/arpo/deals/${dealId}`);
}

/** Quick inline website-link add/edit from the Ringeliste queue - a pasted
 * URL is stored automatically when the lead is created, but this lets it be
 * added afterwards (e.g. a lead typed in as a bare name) or corrected. */
export async function updateDealWebsite(dealId: string, url: string) {
  await requireUser();
  const trimmed = url.trim();
  if (!trimmed) throw new Error("Linket må ikke være tomt.");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    new URL(withScheme);
  } catch {
    throw new Error("Det ligner ikke et gyldigt link.");
  }

  await prisma.deal.update({ where: { id: dealId }, data: { websiteUrl: withScheme } });
  revalidatePath("/arpo/deals");
  revalidatePath("/arpo/ringeliste");
  revalidatePath(`/arpo/deals/${dealId}`);
}

/** Used by the board view's Quick-note popup - adds a note without navigating away. */
export async function addQuickNote(dealId: string, body: string) {
  const user = await requireUser();
  const trimmed = body.trim();
  if (!trimmed) throw new Error("Skriv en note først.");

  await prisma.note.create({
    data: { dealId, authorId: user.id, body: trimmed, kind: "MANUAL" },
  });

  revalidatePath(`/arpo/deals/${dealId}`);
}

export async function markDealInactive(dealId: string) {
  await requireUser();
  await prisma.deal.update({ where: { id: dealId }, data: { churnedAt: new Date() } });
  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/deals");
}

const STOP_REASONS = ["Konkurs", "Lukket/ophørt", "Misligholdt / inkasso", "Andet"] as const;
const NON_PAYMENT = "Misligholdt / inkasso";

/**
 * "Meld kunden stoppet" (konkurs, lukket …): the customer stops on a day - from then no invoices, no Betalingsservice,
 * no reports, the tour off, and the sale counted only until that day (contract value, MRR, forecast - all read
 * churnedAt). Admin only. Invoices already sent are handled by hand (e.g. a claim in the bankruptcy estate).
 */
export async function reportCustomerStopped(dealId: string, f: FormData): Promise<{ ok: true; message?: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false, error: "Kun en administrator kan melde en kunde stoppet." };
  const reason = String(f.get("reason") ?? "");
  if (!(STOP_REASONS as readonly string[]).includes(reason)) return { ok: false, error: "Vælg hvorfor kunden er stoppet." };
  const day = String(f.get("stoppedOn") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Vælg den dag, kunden stoppede." };
  const stoppedOn = new Date(`${day}T00:00:00Z`);
  const note = String(f.get("note") ?? "").trim().slice(0, 1000);
  const deal = await prisma.deal.findUnique({ where: { id: String(dealId) } });
  if (!deal) return { ok: false, error: "Kunden findes ikke." };
  // Misligholdt: the final invoice and debt collection can be done (or done again, after a Dinero error) on a customer
  // already stopped for that reason.
  if (reason === NON_PAYMENT && (!deal.churnedAt || deal.stopReason === NON_PAYMENT)) return settleNonPayment(deal, user, stoppedOn, note, f);
  if (deal.churnedAt) return { ok: false, error: "Kunden er allerede stoppet." };
  await prisma.$transaction([
    prisma.deal.update({ where: { id: deal.id }, data: { churnedAt: stoppedOn, stopReason: reason } }),
    prisma.note.create({ data: { dealId: deal.id, authorId: user.id, kind: "MANUAL", body: `Kunden er meldt stoppet (${reason.toLowerCase()}) pr. ${stoppedOn.toLocaleDateString("da-DK", { timeZone: "UTC" })} af ${user.name}.${note ? ` ${note}` : ""}` } }),
  ]);
  await logActivity({ type: "DEAL_STOPPED", message: `${user.name} meldte ${dealName(deal)} stoppet (${reason.toLowerCase()})`, actorId: user.id, dealId: deal.id });
  revalidatePath(`/arpo/deals/${deal.id}`);
  revalidatePath("/arpo/deals");
  return { ok: true };
}

/**
 * "Misligholdt / inkasso": the customer stops (as any stop), and - each if ticked - one final invoice with the rest of
 * the binding (contract section 4) is sent through Dinero, and every unpaid invoice is marked as handed to debt
 * collection. Not exported: called from reportCustomerStopped, which checks the admin.
 */
async function settleNonPayment(
  deal: { id: string; companyName: string; displayName: string | null; churnedAt: Date | null },
  user: { id: string; name: string },
  stoppedOn: Date,
  note: string,
  f: FormData
): Promise<{ ok: true; message?: string } | { ok: false; error: string }> {
  const wantsInvoice = f.get("finalInvoice") === "on";
  const wantsDebt = f.get("debtCollection") === "on";
  const did: string[] = [];
  if (!deal.churnedAt) {
    await prisma.deal.update({ where: { id: deal.id }, data: { churnedAt: stoppedOn, stopReason: NON_PAYMENT } });
    did.push(`meldt stoppet (misligholdt) pr. ${stoppedOn.toLocaleDateString("da-DK", { timeZone: "UTC" })}`);
    await logActivity({ type: "DEAL_STOPPED", message: `${user.name} meldte ${dealName(deal)} stoppet (misligholdt / inkasso)`, actorId: user.id, dealId: deal.id });
  }
  let error: string | null = null;
  if (wantsInvoice) {
    const r = await sendFinalInvoice(deal.id, deal.churnedAt ?? stoppedOn);
    if (r.ok) did.push(`slutfaktura${r.number ? ` nr. ${r.number}` : ""} på ${formatDKK(r.amount)} sendt`);
    else error = r.error;
  }
  if (wantsDebt) {
    const n = await markUnpaidForDebtCollection(deal.id);
    did.push(`${n} ubetalt${n === 1 ? "" : "e"} faktura${n === 1 ? "" : "er"} markeret som sendt til inkasso`);
  }
  if (did.length)
    await prisma.note.create({ data: { dealId: deal.id, authorId: user.id, kind: "MANUAL", body: `Misligholdt: ${did.join(", ")} af ${user.name}.${note ? ` ${note}` : ""}` } });
  revalidatePath(`/arpo/deals/${deal.id}`);
  revalidatePath("/arpo/deals");
  if (error) return { ok: false, error: did.length ? `Kunden er stoppet, men: ${error}` : error };
  return { ok: true, message: did.length ? `Gjort: ${did.join(", ")}.` : "Intet nyt at gøre." };
}

/** What the final invoice would hold (admin) - shown in the form before it's sent. */
export async function previewFinalSettlement(dealId: string, day: string): Promise<{ ok: true; lines: { description: string; amount: number }[]; total: number; oldTerms: boolean; approved: boolean; unpaid: number } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false, error: "Kun en administrator." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Vælg en dag." };
  const deal = await prisma.deal.findUnique({ where: { id: String(dealId) }, select: { id: true, churnedAt: true, contractSignedAt: true } });
  if (!deal) return { ok: false, error: "Kunden findes ikke." };
  const on = deal.churnedAt ?? new Date(`${day}T00:00:00Z`);
  const parts = await finalSettlementParts(deal.id, on);
  const { lines } = finalInvoiceContent(parts, on, "da");
  const unpaid = await prisma.invoice.count({ where: { dealId: deal.id, paidAt: null, creditedFull: false, debtCollectionAt: null, status: { in: ["DRAFT_CREATED", "SENT_MANUALLY"] } } });
  return {
    ok: true,
    lines,
    total: parts.reduce((s, p) => s + p.amount, 0),
    oldTerms: Boolean(deal.contractSignedAt && deal.contractSignedAt < NEW_PAYMENT_TERMS_FROM),
    approved: FINAL_INVOICE_TEXT_APPROVED,
    unpaid,
  };
}

/** Betalingspåmindelser paused (or resumed) for a customer - e.g. a payment plan agreed. The deal's seller or an admin. */
export async function setDunningPaused(dealId: string, paused: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const deal = await prisma.deal.findUnique({ where: { id: String(dealId) }, select: { id: true, ownerId: true } });
  if (!deal) return { ok: false, error: "Dealen findes ikke." };
  if (user.role !== "ADMIN" && user.id !== deal.ownerId) return { ok: false, error: "Kun dealens sælger eller en admin." };
  await prisma.deal.update({ where: { id: deal.id }, data: { dunningPaused: Boolean(paused) } });
  await prisma.note.create({ data: { dealId: deal.id, authorId: user.id, kind: "MANUAL", body: paused ? `Betalingspåmindelser sat på pause af ${user.name}.` : `Betalingspåmindelser genoptaget af ${user.name}.` } });
  revalidatePath(`/arpo/deals/${deal.id}`);
  return { ok: true };
}

export async function reactivateDeal(dealId: string): Promise<{ error: string } | void> {
  const user = await requireUser();
  // Clear any past termination too - otherwise a deal auto-churned by an
  // expired notice would just get immediately re-churned on the next run.
  // Taking back a termination is an admin's call (as withdrawTermination) - a deal under notice stays so for others.
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, select: { terminationNoticeAt: true } });
  if (!deal) return;
  if (deal.terminationNoticeAt && user.role !== "ADMIN") return { error: "Kunden er opsagt - kun en administrator kan trække opsigelsen tilbage." };
  await prisma.deal.update({
    where: { id: dealId },
    data: { churnedAt: null, terminationNoticeAt: null, contractEndDate: null, stopReason: null },
  });
  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/deals");
}

/**
 * A contract auto-renews for another full binding term (tacit renewal) if
 * notice isn't given at least noticePeriodMonths before the current term's
 * end - it isn't just tailed out by the notice period. This finds the
 * earliest term boundary (billingStartDate + k * bindingMonths) that
 * noticeDate + noticePeriodMonths actually reaches: giving notice with
 * enough lead time before the very next boundary exits there as normal;
 * giving it too late (or not at all until after a boundary has passed)
 * locks the deal into however many additional full terms are needed before
 * the notice period is satisfied.
 */
function computeContractEndDate(
  deal: { billingStartDate: Date | null; bindingMonths: number | null; renewalMonths?: number | null },
  noticeDate: Date,
  noticePeriodMonths: number
): Date {
  const deadline = addMonths(noticeDate, noticePeriodMonths);
  if (!deal.billingStartDate || !deal.bindingMonths) return deadline;
  // The binding period first, then each renewal (renewalMonths, or as long as the binding).
  let k = 1;
  let boundary = periodEndAt(deal.billingStartDate, deal.bindingMonths, deal.renewalMonths, k);
  while (boundary < deadline && k < 1000) {
    k++;
    boundary = periodEndAt(deal.billingStartDate, deal.bindingMonths, deal.renewalMonths, k);
  }
  return boundary;
}

/**
 * Registers a contract termination with notice: billing keeps rolling on
 * until the effective end date computed by computeContractEndDate above -
 * the deal isn't marked inactive immediately, since the customer is still
 * being billed until then. A daily job auto-churns the deal once it's passed.
 */
export async function terminateContract(
  dealId: string,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  // Opsigelse is handled by admins only (the section isn't shown to sellers).
  if (user.role !== "ADMIN") return { ok: false, error: "Kun administratorer kan opsige kontrakter." };

  const noticeDateRaw = String(formData.get("noticeDate") || "");
  if (!noticeDateRaw) return { ok: false, error: "Angiv en opsigelsesdato." };
  const noticeDate = new Date(noticeDateRaw);
  if (isNaN(noticeDate.getTime())) return { ok: false, error: "Ugyldig opsigelsesdato." };

  const noticePeriodMonthsRaw = String(formData.get("noticePeriodMonths") || "");
  const noticePeriodMonths = parseInt(noticePeriodMonthsRaw, 10);
  if (!noticePeriodMonths || noticePeriodMonths <= 0) return { ok: false, error: "Angiv et gyldigt opsigelsesvarsel." };

  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
  const contractEndDate = computeContractEndDate(deal, noticeDate, noticePeriodMonths);

  await prisma.deal.update({
    where: { id: dealId },
    // A fresh opsigelse always starts from the computed value - clear any
    // earlier manual override rather than let it survive and go stale.
    data: { terminationNoticeAt: noticeDate, noticePeriodMonths, contractEndDate, contractEndDateManual: false },
  });

  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/deals");
  return { ok: true };
}

export async function withdrawTermination(dealId: string) {
  const user = await requireUser();
  // Opsigelse is handled by admins only (the section isn't shown to sellers).
  if (user.role !== "ADMIN") throw new Error("Kun administratorer kan opsige kontrakter.");
  await prisma.deal.update({
    where: { id: dealId },
    data: { terminationNoticeAt: null, contractEndDate: null, contractEndDateManual: false },
  });
  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/deals");
}

/**
 * Lets an admin override the computed "Ophører"-dato directly - for a
 * negotiated exception to the usual tacit-renewal terms (e.g. a customer
 * granted a plain notice-period exit instead of being locked into the next
 * full binding term). Marks it manual so the self-heal recompute in
 * updateDealInner/updateDealStage leaves it alone afterwards.
 */
export async function setManualContractEndDate(
  dealId: string,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false, error: "Kun admin kan rette ophørsdatoen manuelt." };

  const raw = String(formData.get("contractEndDate") || "");
  if (!raw) return { ok: false, error: "Angiv en ophørsdato." };
  const contractEndDate = new Date(raw);
  if (isNaN(contractEndDate.getTime())) return { ok: false, error: "Ugyldig ophørsdato." };

  await prisma.deal.update({
    where: { id: dealId },
    data: { contractEndDate, contractEndDateManual: true },
  });

  revalidatePath(`/arpo/deals/${dealId}`);
  revalidatePath("/arpo/deals");
  return { ok: true };
}

export async function markCommissionPaid(commissionId: string) {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("Kun admin kan markere provision som udbetalt");
  const commission = await prisma.commission.update({
    where: { id: commissionId },
    data: { status: "PAID", paidAt: new Date() },
  });
  revalidatePath("/arpo/commission");
  revalidatePath(`/arpo/deals/${commission.dealId}`);
}

/** Lets admin manually correct any field on a commission - rate, amounts, payout, due date and status/paid date. */
export async function updateCommission(commissionId: string, formData: FormData) {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("Kun admin kan redigere provision.");

  const rate = parseFloat(String(formData.get("rate") || ""));
  const baseAmount = Math.round(parseFloat(String(formData.get("baseAmount") || "")));
  const amount = Math.round(parseFloat(String(formData.get("amount") || "")));
  const frequency = String(formData.get("frequency") || "MONTHLY") as CommissionFrequency;
  const status = String(formData.get("status") || "PENDING") as CommissionStatus;
  const dueDateRaw = String(formData.get("dueDate") || "");
  const paidAtRaw = String(formData.get("paidAt") || "");

  if (isNaN(rate) || isNaN(baseAmount) || isNaN(amount)) {
    throw new Error("Angiv gyldige tal for sats, grundlag og provision.");
  }

  // A rate other than the seller's own is kept on the deal, so a later
  // recalculation (new price, signed contract) uses it instead of resetting
  // it - setting it back to the seller's rate clears that again.
  const existing = await prisma.commission.findUniqueOrThrow({
    where: { id: commissionId },
    include: { seller: { select: { commissionRate: true } } },
  });
  // (A tillægskontrakt's commission is corrected here alone - the deal's own rate is left as it is.)
  if (!existing.addOnId)
    await prisma.deal.update({
      where: { id: existing.dealId },
      data: { commissionRateOverride: rate === existing.seller.commissionRate ? null : rate },
    });

  const commission = await prisma.commission.update({
    where: { id: commissionId },
    data: {
      rate,
      baseAmount,
      amount,
      frequency,
      status,
      dueDate: dueDateRaw ? new Date(dueDateRaw) : null,
      paidAt: status === "PAID" ? (paidAtRaw ? new Date(paidAtRaw) : new Date()) : null,
    },
  });

  revalidatePath("/arpo/commission");
  revalidatePath(`/arpo/deals/${commission.dealId}`);
}

/** The time actually spent filming (incl. setting up), in hours - needed before the deal can go Live. */
export async function setFilmingActual(dealId: string, hours: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!Number.isFinite(hours) || hours < 0 || hours > 100) return { ok: false, error: "Skriv antal timer, fx 2,5." };
  await prisma.deal.update({ where: { id: dealId }, data: { filmingActualMinutes: Math.round(hours * 60) } });
  await logActivity({ type: "DEAL_FILMING_TIME", message: `Filmtid sat til ${String(hours).replace(".", ",")} t`, actorId: user.id, dealId });
  revalidatePath(`/arpo/deals/${dealId}`);
  return { ok: true };
}

