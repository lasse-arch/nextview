import { cookies } from "next/headers";
import { personName } from "@/lib/labels";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { RingelisteClient } from "./ringeliste-client";
import { placeOf } from "@/lib/lead-place";
import Link from "next/link";
import { mentionsTourWhere } from "@/lib/tour-mention";

// Only leads not yet worked: once a deal moves on (Kontaktet, Opfølgning,
// Møde booket, ...) from here or anywhere else, it drops off the list.
const OPEN_STAGES = ["LEAD"] as const;

// Adding a directory link (e.g. all 176 DK-CAMP campsites) fetches each
// business's page - room for that inside the "Tilføj til liste" request.
export const maxDuration = 300;

export default async function RingelistePage({
  searchParams,
}: {
  searchParams: Promise<{ list?: string; existing?: string; rundvisning?: string }>;
}) {
  const { list: listParam, existing, rundvisning } = await searchParams;
  const currentUser = await requireUser();
  // "Kort" (one card per lead) or "Sheet" (a spreadsheet) - as it was left on this computer.
  const view = (await cookies()).get("ringeliste-vis")?.value === "sheet" ? "sheet" : "kort";

  const lists = await prisma.callList.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { deals: { where: { stage: { in: [...OPEN_STAGES] } } } } } },
    take: 30,
  });

  const selectedListId = listParam && lists.some((l) => l.id === listParam) ? listParam : lists[0]?.id ?? null;

  const deals = selectedListId
    ? await prisma.deal.findMany({
        where: { callListId: selectedListId, stage: { in: [...OPEN_STAGES] }, ...(rundvisning ? { notes: mentionsTourWhere() } : {}) },
        // Not-yet-tried leads first (in the order they were added), then those
        // that went to voicemail - longest ago first, so "Telefonsvar" sends a
        // lead to the back of the queue.
        orderBy: [{ lastVoicemailAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
        select: {
          id: true,
          companyName: true,
          displayName: true,
          cvrNumber: true,
          address: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          websiteUrl: true,
          stage: true,
          lastVoicemailAt: true,
          lastVoicemailBy: true,
          voicemailCount: true,
          ownerId: true,
          importBatchId: true,
          // The latest note from a call, shown on the card.
          notes: { where: { body: { startsWith: "Opkald: " } }, orderBy: { createdAt: "desc" }, take: 1, select: { body: true, createdAt: true, author: { select: { name: true, lastName: true, disabledAt: true } } } },
        },
      })
    : [];
  // The note a lead got from an imported list (e.g. a sheet of højskoler: status, research, links) - shown on the
  // card, so the seller has it while calling. A lead created by the import has it as its first note; one that was
  // already in Arpo got it added, recognised by the lines the import writes.
  const imported = new Set(deals.filter((d) => d.importBatchId).map((d) => d.id));
  const listNotes = deals.length
    ? await prisma.note.findMany({
        where: {
          dealId: { in: deals.map((d) => d.id) },
          NOT: { body: { startsWith: "Opkald: " } },
          OR: [
            { deal: { importBatchId: { not: null } } },
            { body: { startsWith: "Salgsstatus: " } },
            { body: { contains: "Rundvisning: http" } },
            { body: { contains: "Profil: http" } },
          ],
        },
        orderBy: { createdAt: "asc" },
        select: { dealId: true, body: true },
      })
    : [];
  const importNote = new Map<string, string>();
  for (const n of listNotes) {
    const shaped = /^Salgsstatus: |Rundvisning: http|Profil: http/.test(n.body);
    // The first note of an imported lead, or else the latest note shaped like an import's.
    if (imported.has(n.dealId) ? !importNote.has(n.dealId) : shaped) importNote.set(n.dealId, n.body);
  }
  // The latest mail sent to each lead from the mail generator ("Send mail" here, or Salg → Generator).
  const mails = deals.length
    ? await prisma.salesMail.findMany({ where: { dealId: { in: deals.map((d) => d.id) }, finalHow: "sendt" }, orderBy: { finalAt: "desc" }, select: { dealId: true, finalAt: true, userName: true } })
    : [];
  const lastMail = new Map<string, { at: string; by: string }>();
  for (const m of mails) if (m.dealId && m.finalAt && !lastMail.has(m.dealId)) lastMail.set(m.dealId, { at: m.finalAt.toISOString(), by: m.userName });
  // For "Inviter også" when booking a meeting straight from the list.
  const users = await prisma.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });

  return (
    <div className={`mx-auto space-y-6 ${view === "sheet" ? "max-w-[1600px]" : "max-w-3xl"}`}>
      <div className="max-w-3xl">
        <h1 className="text-2xl font-semibold text-slate-900">Ringeliste</h1>
        <p className="mt-1 text-sm text-slate-500">
          Indsæt links (CVR-opslag, Facebook-sider, hjemmesider, ...) én pr. linje - de bliver til rigtige leads du
          kan ringe igennem, opdelt i dagens liste i stedet for en WhatsApp-tråd.
        </p>
      </div>

      {existing && (
        <div className="max-w-3xl rounded-md bg-slate-100 px-4 py-3 text-sm text-slate-700">
          {existing.split(",").length} fandtes allerede i Arpo og blev ikke oprettet igen (noten fra arket er lagt på dem):{" "}
          <span className="font-medium">{existing.split(",").join(", ")}</span>
        </div>
      )}

      {selectedListId && (
        <div className="max-w-3xl">
          <Link
            href={`/arpo/ringeliste?list=${selectedListId}${rundvisning ? "" : "&rundvisning=1"}`}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm ${rundvisning ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
          >
            Nævner virtuel rundvisning{rundvisning ? ` (${deals.length})` : ""}
          </Link>
        </div>
      )}

      <RingelisteClient
        lists={lists.map((l) => ({ id: l.id, name: l.name, openCount: l._count.deals }))}
        selectedListId={selectedListId}
        // Each lead with where it is (distance from the office, region, kommune) - from the postcode in its address.
        deals={deals.map(({ notes, ...d }) => ({
          ...d,
          importNote: importNote.get(d.id) ?? null,
          place: placeOf(d.address),
          lastMail: lastMail.get(d.id) ?? null,
          lastCallNote: notes[0] ? { body: notes[0].body.replace(/^Opkald: /, ""), at: notes[0].createdAt.toISOString(), by: personName(notes[0].author) } : null,
        }))}
        users={users}
        currentUserId={currentUser.id}
        isAdmin={currentUser.role === "ADMIN"}
        view={view}
      />
    </div>
  );
}
