"use client";

import type { LeadPlace } from "@/lib/lead-place";
import { OFFICE } from "@/lib/office";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createCallList, addLeadsToCallList, deleteCallList, renameCallList, markVoicemail, scheduleCallBack, deleteCallListLead, moveExistingToCallList } from "@/lib/actions/call-lists";
import { markDealLost, setMeetingDateAndStage, sendCalendarInvite, renameDeal, updateDealPhone, updateDealWebsite, addNote } from "@/lib/actions/deals";
import { addDealItem } from "@/lib/actions/deal-items";
import { dealName, stageLabels, telHref } from "@/lib/labels";
import { useToast } from "@/components/toast";
import { LostReasonDialog } from "@/components/lost-reason-dialog";
import type { DealStage } from "@prisma/client";
import { SheetView } from "./sheet-view";
import { MailFromLead } from "./mail-from-lead";

// Same 4 fixed products as the deal-page's own quick-add (deal-items-section.tsx)
// - kept in sync there since there's no shared source of truth for it yet.
const PRODUCT_SUGGESTIONS = ["Visitkort", "Drone-optagelse", "Nextview360 Tour", "Hjemmeside"];

type CallListSummary = { id: string; name: string; openCount: number };
type QueueDeal = {
  id: string;
  companyName: string;
  displayName: string | null;
  cvrNumber: string | null;
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  websiteUrl: string | null;
  stage: DealStage;
  lastVoicemailAt: Date | string | null;
  /** Who pressed "Telefonsvar" last, and how many times in all. */
  lastVoicemailBy?: string | null;
  voicemailCount?: number;
  ownerId: string;
  /** Where the lead is - from the postcode in its address (null when there's none). */
  place: LeadPlace | null;
  /** The latest mail sent to the lead from the mail generator. */
  lastMail?: { at: string; by: string } | null;
  /** The latest note written while calling. */
  lastCallNote?: { body: string; at: string; by: string } | null;
  /** The note an imported lead came with (status, research, links from the sheet). */
  importNote?: string | null;
  /** A note on the lead mentions a virtual tour ("Nævner virtuel rundvisning"). */
  mentionsTour?: boolean;
};

/** A note's text with its web addresses as links (opened in a new tab). */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-sky-700 underline-offset-2 hover:underline">
            {part}
          </a>
        ) : (
          part
        )
      )}
    </>
  );
}

type Colleague = { id: string; name: string };

/** "5. okt. kl. 14:32" for the latest "Telefonsvar" press. */
function formatVoicemailTime(at: Date | string): string {
  const d = new Date(at);
  const date = new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "short" }).format(d);
  const time = new Intl.DateTimeFormat("da-DK", { hour: "2-digit", minute: "2-digit" }).format(d);
  return `${date} kl. ${time}`;
}

function QuickAdd({ selectedListId }: { selectedListId: string | null }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  // Set after a submit finds existing deals it skipped, so "Tilføj alligevel"
  // can re-run the exact same paste with force=true - kept separate from the
  // (ephemeral, 3s) toast since the person needs time to actually read the
  // names and decide, not just a flash of text.
  const [forcePrompt, setForcePrompt] = useState<{ listId: string; text: string; names: string[]; ids: string[] } | null>(null);
  const router = useRouter();
  const showToast = useToast();

  function submit(force = false) {
    if (!text.trim()) {
      showToast("Indsæt mindst ét link eller navn.");
      return;
    }
    startTransition(async () => {
      let listId = selectedListId;
      if (!listId) {
        const list = await createCallList(name);
        listId = list.id;
      }
      const result = await addLeadsToCallList(listId, text, force);
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      const parts = [`${result.created} lead${result.created === 1 ? "" : "s"} tilføjet`];
      if (result.moved > 0) parts.push(`${result.moved} eksisterende flyttet hertil`);
      if (result.skipped > 0) parts.push(`${result.skipped} sprunget over`);
      let message = parts.join(", ") + ".";
      if (result.alreadyExisting.length > 0) {
        const names = result.alreadyExisting
          .slice(0, 3)
          .map((e) => `${e.name} (${e.stage})`)
          .join(", ");
        const more = result.alreadyExisting.length > 3 ? ` +${result.alreadyExisting.length - 3} mere` : "";
        message += ` ⚠️ ${result.alreadyExisting.length} fandtes allerede som deal og blev IKKE flyttet hertil: ${names}${more}.`;
        setForcePrompt({ listId, text, names: result.alreadyExisting.map((e) => e.name), ids: result.alreadyExisting.map((e) => e.id) });
      } else {
        setForcePrompt(null);
        setText("");
      }
      showToast(message);
      router.push(`/arpo/ringeliste?list=${listId}`);
      router.refresh();
    });
  }

  function forceAdd() {
    if (!forcePrompt) return;
    const { listId, ids } = forcePrompt;
    startTransition(async () => {
      // Only the deals that already existed - not the whole paste again (a directory would be fetched all over).
      const result = await moveExistingToCallList(listId, ids);
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      const parts = [`${result.onList} på listen${result.reopened ? ` (${result.reopened} genåbnet fra Tabt)` : ""}`];
      if (result.kept.length) parts.push(`${result.kept.length} er længere i forløbet og beholder deres trin: ${result.kept.map((k) => `${k.name} (${k.stage})`).join(", ")}`);
      if (result.customers.length) parts.push(`${result.customers.length} er kunder og blev ikke rørt: ${result.customers.join(", ")}`);
      showToast(parts.join(". ") + ".");
      setForcePrompt(null);
      setText("");
      router.push(`/arpo/ringeliste?list=${listId}`);
      router.refresh();
    });
  }

  function newList() {
    startTransition(async () => {
      const list = await createCallList(name);
      setName("");
      router.push(`/arpo/ringeliste?list=${list.id}`);
      router.refresh();
    });
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">Tilføj leads</h2>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        placeholder={"Indsæt links eller navne - ét pr. linje\nhttps://datacvr.virk.dk/enhed/virksomhed/12345678\nhttps://www.facebook.com/eksempelvirksomhed\nhttps://eksempel.dk\nFirma ApS, Aalborg: 98 15 10 10\nhttps://www.dk-camp.dk/campingpladser/ (henter alle campingpladserne)\nhttps://www.friskolerne.dk/om-os/friskolekort (henter alle friskolerne med skoleleder)\nhttps://privateskoler.dk/skoler/ (henter alle privatskolerne)\nhttps://danskegymnasier.dk/find-gymnasier/ (henter alle gymnasierne med rektor)\nhttps://deg.dk/danmarkskort-over-medlemsskoler (henter alle erhvervsskolerne)\nhttps://fgu.dk/find-din-lokale-fgu-institution/ (henter alle FGU-institutionerne)"}
        className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => submit(false)}
          disabled={pending}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {pending ? "Tilføjer…" : selectedListId ? "Tilføj til liste" : "Opret liste og tilføj"}
        </button>
        <span className="text-xs text-slate-400">
          {selectedListId ? "Tilføjes til den valgte liste ovenfor." : "Der oprettes en ny liste automatisk."}
          {pending && " En hel oversigt (fx dk-camp.dk) tager op til et halvt minut."}
        </span>
      </div>

      {forcePrompt && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span>
            {forcePrompt.names.length} fandtes allerede som deal ({forcePrompt.names.slice(0, 3).join(", ")}
            {forcePrompt.names.length > 3 ? ` +${forcePrompt.names.length - 3} mere` : ""}) og blev ikke flyttet.
          </span>
          <button
            type="button"
            onClick={forceAdd}
            disabled={pending}
            className="rounded-md border border-amber-400 bg-white px-2 py-1 font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            {pending ? "Flytter…" : "Tilføj alligevel"}
          </button>
          <button
            type="button"
            onClick={() => {
              setForcePrompt(null);
              setText("");
            }}
            className="text-amber-700 hover:underline"
          >
            Nej tak
          </button>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Navn til ny liste (valgfrit, fx dagens dato bruges ellers)"
          className="min-w-[220px] flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
        />
        <button
          type="button"
          onClick={newList}
          disabled={pending}
          className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          + Ny liste
        </button>
      </div>
    </section>
  );
}

function ListPicker({ lists, selectedListId }: { lists: CallListSummary[]; selectedListId: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const showToast = useToast();

  function remove(id: string) {
    if (!confirm("Slet denne liste? Leadsene beholdes, men mister listetilknytningen.")) return;
    startTransition(async () => {
      await deleteCallList(id);
      router.push("/arpo/ringeliste");
      router.refresh();
    });
  }

  function startEdit(l: CallListSummary) {
    setEditingId(l.id);
    setNameInput(l.name);
  }

  function saveRename(id: string) {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    startTransition(async () => {
      const result = await renameCallList(id, trimmed);
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      setEditingId(null);
      router.refresh();
    });
  }

  if (lists.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {lists.map((l) =>
        editingId === l.id ? (
          <span key={l.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1">
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveRename(l.id);
                if (e.key === "Escape") setEditingId(null);
              }}
              autoFocus
              className="w-36 rounded border border-slate-300 px-1.5 py-0.5 text-xs"
            />
            <button
              type="button"
              onClick={() => saveRename(l.id)}
              disabled={pending}
              className="text-xs font-medium text-slate-900 hover:underline"
            >
              Gem
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              Annullér
            </button>
          </span>
        ) : (
          <div key={l.id} className="group relative">
            <Link
              href={`/arpo/ringeliste?list=${l.id}`}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                l.id === selectedListId
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {l.name}
              <span className={l.id === selectedListId ? "text-slate-300" : "text-slate-400"}>{l.openCount} tilbage</span>
            </Link>
            <button
              type="button"
              onClick={() => startEdit(l)}
              title="Omdøb liste"
              className="absolute -left-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-slate-500 text-[10px] leading-none text-white group-hover:flex"
            >
              ✎
            </button>
            <button
              type="button"
              onClick={() => remove(l.id)}
              disabled={pending}
              title="Slet liste"
              className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] leading-none text-white group-hover:flex"
            >
              ×
            </button>
          </div>
        )
      )}
    </div>
  );
}

function QueueCard({ deal, users, currentUserId, isAdmin }: { deal: QueueDeal; users: Colleague[]; currentUserId: string; isAdmin?: boolean }) {
  const [busy, startTransition] = useTransition();
  const [bookingMeeting, setBookingMeeting] = useState(false);
  const [meetingDateInput, setMeetingDateInput] = useState("");
  const [duration, setDuration] = useState(30);
  const [inviteEmail, setInviteEmail] = useState(deal.contactEmail ?? "");
  const [sendInvite, setSendInvite] = useState(true);
  const [online, setOnline] = useState(false);
  const [selectedColleagues, setSelectedColleagues] = useState<string[]>([]);
  // You send the invite yourself (from your own calendar), so the rest are the colleagues to add.
  const colleagues = users.filter((u) => u.id !== currentUserId);
  const [gone, setGone] = useState(false);
  const [askingLostReason, setAskingLostReason] = useState(false);
  const [callingBack, setCallingBack] = useState(false);
  const [callBackAt, setCallBackAt] = useState("");
  const [callBackNote, setCallBackNote] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(dealName(deal));
  const [displayedName, setDisplayedName] = useState(dealName(deal));
  const [editingPhone, setEditingPhone] = useState(false);
  /** The note box - opened by calling the number (or "Note"), so what's said is written down at once. */
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [lastNote, setLastNote] = useState(deal.lastCallNote ?? null);
  const [phoneInput, setPhoneInput] = useState(deal.contactPhone ?? "");
  const [displayedPhone, setDisplayedPhone] = useState(deal.contactPhone);
  const [editingWebsite, setEditingWebsite] = useState(false);
  const [websiteInput, setWebsiteInput] = useState(deal.websiteUrl ?? "");
  const [displayedWebsite, setDisplayedWebsite] = useState(deal.websiteUrl);
  const [addedProducts, setAddedProducts] = useState<string[]>([]);
  const [voicemailAt, setVoicemailAt] = useState(deal.lastVoicemailAt);
  const [voicemailBy, setVoicemailBy] = useState(deal.lastVoicemailBy ?? null);
  const [voicemailCount, setVoicemailCount] = useState(deal.voicemailCount ?? (deal.lastVoicemailAt ? 1 : 0));
  /** "Send mail": the mail generator over the list, filled in from the lead. */
  const [mailing, setMailing] = useState(false);
  const [mailSent, setMailSent] = useState(deal.lastMail ?? null);
  const router = useRouter();
  const showToast = useToast();

  function saveName() {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed === displayedName) {
      setEditingName(false);
      return;
    }
    startTransition(async () => {
      try {
        await renameDeal(deal.id, trimmed);
        setDisplayedName(trimmed);
        setEditingName(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke omdøbe.");
      }
    });
  }

  function savePhone() {
    const trimmed = phoneInput.trim();
    if (!trimmed) {
      setEditingPhone(false);
      return;
    }
    startTransition(async () => {
      try {
        await updateDealPhone(deal.id, trimmed);
        setDisplayedPhone(trimmed);
        setEditingPhone(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke gemme telefonnummeret.");
      }
    });
  }

  function saveWebsite() {
    const trimmed = websiteInput.trim();
    if (!trimmed) {
      setEditingWebsite(false);
      return;
    }
    startTransition(async () => {
      try {
        await updateDealWebsite(deal.id, trimmed);
        setDisplayedWebsite(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
        setEditingWebsite(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke gemme linket.");
      }
    });
  }

  function addProduct(product: string) {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("productType", product);
      const result = await addDealItem(deal.id, formData);
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      setAddedProducts((prev) => [...prev, product]);
      showToast(`${product} tilføjet`);
      router.refresh();
    });
  }

  function voicemail() {
    startTransition(async () => {
      try {
        const { at, by, count } = await markVoicemail(deal.id);
        setVoicemailAt(at);
        setVoicemailBy(by);
        setVoicemailCount(count);
        showToast("Telefonsvar noteret - rykket ned i bunden, så ingen ringer igen lige med det samme");
        // Re-sorts the queue so the lead moves to the back.
        router.refresh();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke gemme telefonsvar.");
      }
    });
  }

  function saveNote() {
    const body = noteText.trim();
    if (!body) return;
    startTransition(async () => {
      const form = new FormData();
      form.set("body", `Opkald: ${body}`);
      const r = await addNote(deal.id, form);
      if (!r.ok) return showToast(r.error);
      setLastNote({ body, at: new Date().toISOString(), by: "dig" });
      setNoteText("");
      setNoteOpen(false);
      showToast("Note gemt på dealen");
    });
  }

  /** Admins: the lead shouldn't be on the list at all - deleted (can be put back under Slettede), not counted as lost. */
  function deleteLead() {
    if (!confirm(`Slet ${dealName(deal)} fra ringelisten? Den tæller ikke som tabt og kan sættes tilbage under Slettede.`)) return;
    startTransition(async () => {
      const r = await deleteCallListLead(deal.id);
      if (!r.ok) return showToast(r.error);
      showToast(`${dealName(deal)} er slettet`);
      setGone(true);
    });
  }

  function markLost(reason: string) {
    startTransition(async () => {
      try {
        await markDealLost(deal.id, reason);
        setAskingLostReason(false);
        setGone(true);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke opdatere dealen.");
      }
    });
  }

  function callBack() {
    startTransition(async () => {
      const result = await scheduleCallBack(deal.id, callBackAt, callBackNote);
      if (!result.ok) {
        showToast(result.error);
        return;
      }
      showToast(`Opgave oprettet: Ring tilbage til ${displayedName}`);
      setGone(true);
    });
  }

  function bookMeeting() {
    if (!meetingDateInput) {
      showToast("Vælg en dato/tid for mødet.");
      return;
    }
    startTransition(async () => {
      try {
        await setMeetingDateAndStage(deal.id, meetingDateInput, true);
        if (sendInvite) {
          const result = await sendCalendarInvite(
            deal.id,
            selectedColleagues,
            meetingDateInput,
            undefined,
            duration,
            inviteEmail,
            online
          );
          showToast(
            result.synced
              ? "Møde booket og kalenderinvitation sendt."
              : `Møde booket. ${result.reason ?? "Kalenderinvitation kunne ikke sendes."}`
          );
        } else {
          showToast("Møde booket");
        }
        setGone(true);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Kunne ikke booke mødet.");
      }
    });
  }

  if (gone) return null;

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {editingName ? (
            <div className="flex items-center gap-1.5">
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveName();
                  if (e.key === "Escape") setEditingName(false);
                }}
                autoFocus
                className="rounded-md border border-slate-300 px-2 py-1 text-sm font-semibold text-slate-900"
              />
              <button type="button" onClick={saveName} disabled={busy} className="text-xs font-medium text-slate-900 hover:underline">
                Gem
              </button>
              <button type="button" onClick={() => setEditingName(false)} className="text-xs text-slate-400 hover:text-slate-600">
                Annullér
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link href={`/arpo/deals/${deal.id}`} className="font-semibold text-slate-900 hover:underline">
                {displayedName}
              </Link>
              <button
                type="button"
                onClick={() => {
                  setNameInput(displayedName);
                  setEditingName(true);
                }}
                title="Skift navn"
                className="text-slate-300 hover:text-slate-600"
              >
                ✏️
              </button>
            </div>
          )}
          <p className="mt-0.5 text-xs text-slate-500">
            {[deal.cvrNumber ? `CVR ${deal.cvrNumber}` : null, deal.address].filter(Boolean).join(" · ") || "Ingen adresse"}
            {deal.place && (
              <span className="ml-1.5 inline-flex items-center rounded-full bg-slate-100 px-1.5 py-px text-[11px] font-medium text-slate-600" title={`I luftlinje fra kontoret (${OFFICE.address}) · ${deal.place.kommune} Kommune, Region ${deal.place.region}`}>
                {deal.place.km} km · {deal.place.kommune}
              </span>
            )}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
            {[deal.contactName, deal.contactEmail].filter(Boolean).length > 0 && (
              <span>{[deal.contactName, deal.contactEmail].filter(Boolean).join(" · ")}</span>
            )}
            {editingPhone ? (
              <span className="inline-flex items-center gap-1">
                <input
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") savePhone();
                    if (e.key === "Escape") setEditingPhone(false);
                  }}
                  autoFocus
                  placeholder="Telefonnummer"
                  className="w-32 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs"
                />
                <button type="button" onClick={savePhone} disabled={busy} className="font-medium text-slate-900 hover:underline">
                  Gem
                </button>
                <button type="button" onClick={() => setEditingPhone(false)} className="text-slate-400 hover:text-slate-600">
                  Annullér
                </button>
              </span>
            ) : displayedPhone ? (
              // Once a phone number is added it's shown "marked" (a filled green
              // badge) instead of plain text, so it's visibly done during a fast
              // calling session. Clicking it calls the number from the person's
              // own phone (see telHref); the pencil corrects a typo.
              <span className="inline-flex items-center gap-1">
                <a
                  href={telHref(displayedPhone)}
                  // Calling opens the note box on the card, ready for what's said.
                  onClick={() => setNoteOpen(true)}
                  title="Ring op fra din egen telefon"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/10 hover:bg-emerald-100"
                >
                  ☎ {displayedPhone}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneInput(displayedPhone);
                    setEditingPhone(true);
                  }}
                  title="Ret telefonnummer"
                  className="text-slate-300 hover:text-slate-600"
                >
                  ✏️
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setEditingPhone(true)} className="text-xs text-slate-400 underline hover:text-slate-600">
                + Tilføj telefon
              </button>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
            {editingWebsite ? (
              <span className="inline-flex items-center gap-1">
                <input
                  value={websiteInput}
                  onChange={(e) => setWebsiteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveWebsite();
                    if (e.key === "Escape") setEditingWebsite(false);
                  }}
                  autoFocus
                  placeholder="firma.dk"
                  className="w-40 rounded-md border border-slate-300 px-1.5 py-0.5 text-xs"
                />
                <button type="button" onClick={saveWebsite} disabled={busy} className="font-medium text-slate-900 hover:underline">
                  Gem
                </button>
                <button type="button" onClick={() => setEditingWebsite(false)} className="text-slate-400 hover:text-slate-600">
                  Annullér
                </button>
              </span>
            ) : displayedWebsite ? (
              // Marked (a filled blue badge) once a link exists, same idea as the
              // phone badge - click the link to open the site, or the pencil to
              // correct it.
              <span className="inline-flex items-center gap-1">
                <a
                  href={displayedWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={displayedWebsite}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-inset ring-sky-600/10 hover:bg-sky-100"
                >
                  🔗 Link
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setWebsiteInput(displayedWebsite);
                    setEditingWebsite(true);
                  }}
                  title="Ret link"
                  className="text-slate-300 hover:text-slate-600"
                >
                  ✏️
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setEditingWebsite(true)} className="text-slate-400 underline hover:text-slate-600">
                + Tilføj link
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
            {stageLabels[deal.stage]}
            {voicemailAt && (
              <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 normal-case tracking-normal text-amber-700 ring-1 ring-inset ring-amber-600/15">
                📞 Telefonsvar {formatVoicemailTime(voicemailAt)}
                {voicemailBy ? ` · ${voicemailBy}` : ""}
                {voicemailCount > 1 ? ` · ${voicemailCount}. forsøg` : ""}
              </span>
            )}
            {mailSent && (
              <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 normal-case tracking-normal text-violet-700 ring-1 ring-inset ring-violet-600/15">
                ✉️ Mail sendt {formatVoicemailTime(mailSent.at)} · {mailSent.by}
              </span>
            )}
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRODUCT_SUGGESTIONS.map((product) => {
              const added = addedProducts.includes(product);
              return (
                <button
                  key={product}
                  type="button"
                  onClick={() => addProduct(product)}
                  disabled={busy || added}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium disabled:opacity-60 ${
                    added
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  {added ? "✓ " : "+ "}
                  {product}
                </button>
              );
            })}
          </div>
        </div>

        {!bookingMeeting && !callingBack ? (
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setBookingMeeting(true)}
              disabled={busy}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              📅 Book møde
            </button>
            <button
              type="button"
              onClick={() => setMailing(true)}
              disabled={busy}
              title="Skriv en mail med mailgeneratoren - udfyldt med leadets oplysninger, og sendt fra din Gmail"
              className="rounded-md border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50"
            >
              ✉️ Send mail
            </button>
            <button
              type="button"
              onClick={voicemail}
              disabled={busy}
              title="Ringet uden svar - noterer tidspunktet og rykker leadet bagerst i listen"
              className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50"
            >
              📞 Telefonsvar
            </button>
            <button
              type="button"
              onClick={() => setCallingBack(true)}
              disabled={busy}
              title="Kunden vil ringes op senere - opretter en opgave om at ringe tilbage"
              className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50"
            >
              🔁 Ring tilbage
            </button>
            <button
              type="button"
              onClick={() => setNoteOpen((o) => !o)}
              disabled={busy}
              title="Skriv en note fra samtalen - gemmes på dealen"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              📝 Note
            </button>
            <button
              type="button"
              onClick={() => setAskingLostReason(true)}
              disabled={busy}
              className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50"
            >
              ❌ Tabt
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={deleteLead}
                disabled={busy}
                title="Fjern et lead, der ikke hører til (fejl, dublet) - tæller ikke som tabt. Kan sættes tilbage under Slettede."
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                🗑 Slet
              </button>
            )}
          </div>
        ) : null}
      </div>

      {deal.importNote && !noteOpen && (
        <p className="mt-2 rounded-md bg-amber-50/70 px-3 py-2 text-xs leading-snug text-slate-600">
          <span className="font-medium text-slate-500">Fra listen:</span>{" "}
          <span className="whitespace-pre-line">
            <Linked text={deal.importNote} />
          </span>
        </p>
      )}

      {lastNote && !noteOpen && (
        <p className="mt-2 rounded-md bg-slate-50 px-3 py-2 text-xs leading-snug text-slate-600">
          <span className="font-medium text-slate-500">
            Sidste note · {new Date(lastNote.at).toLocaleDateString("da-DK", { day: "numeric", month: "short" })} · {lastNote.by}:
          </span>{" "}
          <span className="whitespace-pre-line">{lastNote.body}</span>
        </p>
      )}

      {noteOpen && (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <label className="block text-xs font-medium text-slate-600" htmlFor={`note-${deal.id}`}>
            Note fra opkaldet
          </label>
          <textarea
            id={`note-${deal.id}`}
            autoFocus
            rows={3}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) saveNote();
            }}
            placeholder="Fx Talte med skolelederen - ring igen efter efterårsferien."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex items-center gap-2">
            <button type="button" onClick={saveNote} disabled={busy || !noteText.trim()} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50">
              Gem note
            </button>
            <button type="button" onClick={() => setNoteOpen(false)} className="text-xs text-slate-500 hover:text-slate-700">
              Luk
            </button>
            <span className="ml-auto text-[11px] text-slate-400">Gemmes på dealen · ⌘/Ctrl + Enter</span>
          </div>
        </div>
      )}

      {mailing && (
        <MailFromLead
          preset={{
            dealId: deal.id,
            company: displayedName,
            name: deal.contactName ?? "",
            to: deal.contactEmail ?? "",
            website: displayedWebsite ?? "",
            // What was said on the phone is what the mail builds on.
            notes: lastNote
              ? `Fra opkaldet: ${lastNote.body}`
              : voicemailCount > 0
                ? `Har ringet ${voicemailCount === 1 ? "én gang" : `${voicemailCount} gange`} uden at få fat i nogen (telefonsvar).`
                : "",
            kind: "efter-opkald",
          }}
          onClose={() => setMailing(false)}
          onSent={() => {
            setMailing(false);
            setMailSent({ at: new Date().toISOString(), by: "dig" });
            showToast("Mailen er sendt og ligger på dealen - rykket ned i bunden, så den ikke får en til lige med det samme");
            // Re-sorts the queue so the lead moves to the back, like "Telefonsvar".
            router.refresh();
          }}
        />
      )}

      {askingLostReason && (
        <LostReasonDialog
          dealName={dealName(deal)}
          pending={busy}
          onCancel={() => setAskingLostReason(false)}
          onConfirm={markLost}
        />
      )}

      {callingBack && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            callBack();
          }}
          className="mt-3 space-y-3 rounded-lg border border-sky-200 bg-sky-50/50 p-3"
        >
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Note</span>
              <input
                value={callBackNote}
                onChange={(e) => setCallBackNote(e.target.value)}
                placeholder="Fx: Vil gerne høre mere, når chefen er hjemme"
                maxLength={300}
                required
                autoFocus
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ring tilbage</span>
              <input
                type="datetime-local"
                value={callBackAt}
                onChange={(e) => setCallBackAt(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? "Opretter…" : "Opret opgave"}
            </button>
            <button
              type="button"
              onClick={() => setCallingBack(false)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-white"
            >
              Annullér
            </button>
          </div>
        </form>
      )}

      {bookingMeeting && (
        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Mødetidspunkt</span>
              <input
                type="datetime-local"
                value={meetingDateInput}
                onChange={(e) => setMeetingDateInput(e.target.value)}
                autoFocus
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Varighed</span>
              <select
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              >
                <option value={15}>15 minutter</option>
                <option value={30}>30 minutter</option>
                <option value={45}>45 minutter</option>
                <option value={60}>60 minutter</option>
                <option value={90}>90 minutter</option>
              </select>
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={sendInvite}
              onChange={(e) => setSendInvite(e.target.checked)}
              className="h-4 w-4"
            />
            Send kalenderinvitation
          </label>

          {sendInvite && (
            <>
              <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} className="h-4 w-4" />
            Online møde (Google Meet)
          </label>

              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Kundens e-mail (gemmes på dealen)
                </span>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="navn@firma.dk"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
                />
              </label>
              {colleagues.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Inviter også</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {colleagues.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={selectedColleagues.includes(c.id)}
                          onChange={() =>
                            setSelectedColleagues((prev) =>
                              prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                            )
                          }
                          className="h-4 w-4"
                        />
                        {c.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={bookMeeting}
              disabled={busy}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? "Booker…" : "Book møde"}
            </button>
            <button
              type="button"
              onClick={() => setBookingMeeting(false)}
              className="text-sm text-slate-400 hover:text-slate-600"
            >
              Annullér
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export function RingelisteClient({
  lists,
  selectedListId,
  deals,
  users,
  currentUserId,
  isAdmin = false,
  view = "kort",
}: {
  view?: "kort" | "sheet";
  lists: CallListSummary[];
  selectedListId: string | null;
  deals: QueueDeal[];
  users: Colleague[];
  currentUserId: string;
  isAdmin?: boolean;
}) {
  const [search, setSearch] = useState("");
  // Colleagues calling the same list: every minute the list is fetched again (while the tab is open and nobody's typing),
  // so a lead someone just got "Telefonsvar" from moves to the bottom here too.
  const listRouter = useRouter();
  useEffect(() => {
    const t = window.setInterval(() => {
      const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
      if (document.visibilityState === "visible" && !typing) listRouter.refresh();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [listRouter]);
  /** Order and area: as the list (who's next), nearest the office first, or furthest - and one region/kommune. */
  // "rundvisning": as the list, only the leads whose notes mention a virtual tour.
  const [order, setOrder] = useState<"liste" | "naer" | "fjern" | "rundvisning">("liste");
  const [area, setArea] = useState("");
  const tourOnly = order === "rundvisning";
  const tourCount = deals.filter((d) => d.mentionsTour).length;
  const regions = [...new Set(deals.map((d) => d.place?.region).filter((r): r is string => Boolean(r)))].sort();
  const kommuner = [...new Set(deals.map((d) => d.place?.kommune).filter((k): k is string => Boolean(k)))].sort((a, b) => a.localeCompare(b, "da"));
  const count = (pick: (d: QueueDeal) => boolean) => deals.filter(pick).length;
  // Searches the whole list, not just what's on screen - name (and kaldenavn),
  // phone (ignoring spaces), e-mail, address, CVR and website.
  const query = search.trim().toLowerCase();
  const inArea = (tourOnly ? deals.filter((d) => d.mentionsTour) : deals).filter((d) => !area || (area.startsWith("r:") ? d.place?.region === area.slice(2) : area === "ingen" ? !d.place : d.place?.kommune === area.slice(2)));
  // Called with no answer ("Telefonsvar") or mailed always at the bottom, longest ago first - whichever order is chosen -
  // so nobody calls them again straight away. Those not tried yet come first, in the chosen order.
  // A mail sent from the list counts the same: the lead has been tried, so it goes to the bottom too.
  const tried = (d: QueueDeal) => Math.max(d.lastVoicemailAt ? new Date(d.lastVoicemailAt).getTime() : 0, d.lastMail ? new Date(d.lastMail.at).getTime() : 0);
  const byPlace = (a: QueueDeal, b: QueueDeal) =>
    order === "liste" || order === "rundvisning" ? 0 : a.place ? (b.place ? (order === "naer" ? a.place.km - b.place.km : b.place.km - a.place.km) : -1) : b.place ? 1 : 0;
  const ordered = [...inArea].sort((a, b) => {
    const ta = tried(a);
    const tb = tried(b);
    if (!ta !== !tb) return ta ? 1 : -1;
    if (ta && tb && ta !== tb) return ta - tb;
    return byPlace(a, b);
  });
  const visibleDeals = query
    ? ordered.filter((d) => {
        const haystack = [d.companyName, d.displayName, d.contactName, d.contactEmail, d.address, d.cvrNumber, d.websiteUrl]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const phoneQuery = query.replace(/[\s+-]/g, "");
        const phone = (d.contactPhone ?? "").replace(/[\s+-]/g, "");
        return haystack.includes(query) || (phoneQuery.length >= 3 && /^\d+$/.test(phoneQuery) && phone.includes(phoneQuery));
      })
    : ordered;

  return (
    <div className="space-y-6">
      <div className="max-w-3xl space-y-6">
        <QuickAdd selectedListId={selectedListId} />
        <ListPicker lists={lists} selectedListId={selectedListId} />
      </div>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {selectedListId
              ? `Tilbage at ringe (${query || area || tourOnly ? `${visibleDeals.length} af ${deals.length}` : deals.length})`
              : "Vælg eller opret en liste ovenfor"}
          </h2>
          {selectedListId && deals.length > 0 && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Søg navn, telefon, e-mail, adresse, CVR…"
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:w-72"
            />
          )}
        </div>
        {selectedListId && deals.length > 0 && (
          <div className="mt-2 inline-flex rounded-md border border-slate-300 p-0.5 text-xs font-medium" role="group" aria-label="Visning">
            {(["kort", "sheet"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => {
                  // Remembered on this computer (a year), so the list opens the way it was left.
                  document.cookie = `ringeliste-vis=${v}; path=/arpo; max-age=31536000; samesite=lax`;
                  listRouter.refresh();
                }}
                className={`rounded px-2.5 py-1 ${view === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {v === "kort" ? "Kort" : "Sheet"}
              </button>
            ))}
          </div>
        )}
        {selectedListId && (deals.some((d) => d.place) || tourCount > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <select value={order} onChange={(e) => setOrder(e.target.value as typeof order)} className="rounded-md border border-slate-300 px-2 py-1.5" aria-label="Rækkefølge">
              <option value="liste">Rækkefølge: som listen</option>
              {deals.some((d) => d.place) && <option value="naer">Nærmest kontoret først</option>}
              {deals.some((d) => d.place) && <option value="fjern">Længst fra kontoret først</option>}
              {tourCount > 0 && <option value="rundvisning">Nævner virtuel rundvisning ({tourCount})</option>}
            </select>
            {deals.some((d) => d.place) && (
              <>
            <select value={area} onChange={(e) => setArea(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5" aria-label="Område">
              <option value="">Hele landet ({deals.length})</option>
              <optgroup label="Region">
                {regions.map((r) => (
                  <option key={r} value={`r:${r}`}>
                    {r} ({count((d) => d.place?.region === r)})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Kommune">
                {kommuner.map((k) => (
                  <option key={k} value={`k:${k}`}>
                    {k} ({count((d) => d.place?.kommune === k)})
                  </option>
                ))}
              </optgroup>
              {deals.some((d) => !d.place) && <option value="ingen">Uden kendt adresse ({count((d) => !d.place)})</option>}
            </select>
            <span className="text-xs text-slate-400">Afstand i luftlinje fra {OFFICE.address}</span>
              </>
            )}
          </div>
        )}
        {view === "sheet" && (
          <SheetView
            deals={visibleDeals}
            renderCard={(id) => {
              const deal = visibleDeals.find((d) => d.id === id);
              return deal ? <QueueCard key={`${deal.id}-${String(deal.lastVoicemailAt ?? "")}`} deal={deal} users={users} currentUserId={currentUserId} isAdmin={isAdmin} /> : null;
            }}
          />
        )}
        <ul className="mt-3 space-y-2.5">
          {view === "kort" && visibleDeals.map((deal) => (
            <QueueCard key={`${deal.id}-${String(deal.lastVoicemailAt ?? "")}`} deal={deal} users={users} currentUserId={currentUserId} isAdmin={isAdmin} />
          ))}
          {selectedListId && deals.length === 0 && (
            <p className="text-sm text-slate-400">Ingen leads tilbage på denne liste - godt gået!</p>
          )}
          {query && deals.length > 0 && visibleDeals.length === 0 && (
            <p className="text-sm text-slate-400">Ingen leads på listen matcher &quot;{search.trim()}&quot;.</p>
          )}
        </ul>
      </section>
    </div>
  );
}
