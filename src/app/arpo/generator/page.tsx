import { teamCan } from "@/lib/team-roles";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { demoSmsSetup } from "@/lib/actions/demo-sms";
import { SendExample } from "../send-eksempel/send-example";
import { MailSection } from "./mail-section";
import { SentMails } from "./sent-mails";
import { AskSection } from "./ask-section";
import { listSalesAnswers } from "@/lib/actions/sales-helper";
import { prepMeetings, recentMeetingBriefs } from "@/lib/actions/meeting-prep";
import { MeetingPrep } from "./meeting-prep";
import { PortalExample } from "./portal-example";
import { CallPrep } from "./call-prep";
import { ProposalSection } from "./proposal-section";
import { listProposals } from "@/lib/actions/tour-proposal";
import { exampleTours } from "@/lib/portal-example";
import { ReportsSection } from "./reports-section";
import { listReports } from "@/lib/actions/knowledge-reports";

export const metadata = { title: "Generator" };
// "Gør mig klar til møde" researches the web for a minute or two in a server action on this page.
export const maxDuration = 300;

/*
 * Salg → Generator: a mail (nextviewAI writes it the way we write, with price
 * and tours - our own as showcase links) or an SMS with a showcase tour, to a
 * new customer. Each showcase link is the recipient's own, so we see if and
 * when they look, and the seller hears it at once. "Spørg": nextviewAI
 * answers questions about the system and helps with objections, and the
 * team's good answers are kept as a FAQ (src/lib/actions/sales-helper.ts),
 * and "Gør mig klar til møde" prepares a meeting from the calendar
 * (src/lib/meeting-prep.ts).
 */
export default async function GeneratorPage({ searchParams }: { searchParams: Promise<{ fane?: string; fra?: string; kanal?: string; dage?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/session-ended?next=/arpo/generator");
  const sp = await searchParams;
  const fane = sp.fane;
  const sms = fane === "sms";
  const spoerg = fane === "spoerg";
  const portal = fane === "kundeportal";
  const opkald = fane === "opkald";
  const tab = (on: boolean) => `rounded-lg px-4 py-1.5 text-sm font-medium transition ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`;
  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-xl bg-slate-100 p-1">
        <Link href="/arpo/generator" className={tab(!sms && !spoerg && !portal && !opkald)}>
          ✉️ Mail
        </Link>
        <Link href="/arpo/generator?fane=sms" className={tab(sms)}>
          💬 SMS
        </Link>
        <Link href="/arpo/generator?fane=spoerg" className={tab(spoerg)}>
          💡 Spørg
        </Link>
        <Link href="/arpo/generator?fane=opkald" className={tab(opkald)}>
          📞 Første opkald
        </Link>
        <Link href="/arpo/generator?fane=kundeportal" className={tab(portal)}>
          🖥️ Kundeportal
        </Link>
      </div>
      {opkald ? (
        <CallPrep />
      ) : portal ? (
        <PortalExample tours={await exampleTours()} />
      ) : spoerg ? (
        <>
          <MeetingPrep meetings={await prepMeetings()} recent={await recentMeetingBriefs()} today={new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" }).format(new Date())} />
          <AskSection faq={await listSalesAnswers()} />
          <ReportsSection {...await listReports()} />
        </>
      ) : sms ? (
        <SendExample initial={await demoSmsSetup()} stats={teamCan(user, "admin")} />
      ) : (
        <>
          <ProposalSection recent={await listProposals()} />
          <MailSection user={user} />
          <SentMails user={user} filter={{ fra: sp.fra, kanal: sp.kanal, dage: sp.dage }} />
        </>
      )}
    </div>
  );
}
