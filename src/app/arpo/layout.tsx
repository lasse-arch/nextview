import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentCustomer, getTeamUser, getViewAs } from "@/lib/auth";
import { homeOf, teamCan } from "@/lib/team-roles";
import { prisma } from "@/lib/db";
import { logout } from "@/lib/actions/auth";
import { ToastProvider } from "@/components/toast";
import { DropFiles } from "@/components/drop-files";
import { SettingsMenu } from "./settings-menu";
import { SidebarNav, type SidebarNavItem } from "./sidebar-nav";
import { MobileNav } from "./mobile-nav";
import { PresentationModeToggle } from "./presentation-mode-toggle";
import { isPresentationMode } from "@/lib/presentation-mode";
import { NewsBell } from "./news-bell";
import { NotificationBell } from "./notification-bell";
import { DealJump } from "./deal-jump";
import { overdueTasksFor } from "@/lib/overdue-tasks";
import { unreadNotifications } from "@/lib/team-notifications";
import { getUnreadNewsCount } from "@/lib/actions/news";
import { after } from "next/server";
import { headers } from "next/headers";
import { ipOf, rememberTeamNetwork } from "@/lib/team-network";
import { syncContractsIfDue } from "@/lib/contract-sync";
import { sendFilmingAsksIfDue } from "@/lib/filming-ask-mail";
import { advanceFilmedDealsIfDue } from "@/lib/filming-stage";
import { WeekNumberHint } from "@/components/week-number-hint";
import { BusyProgress } from "@/components/busy-progress";
import { celebrations } from "@/lib/celebrations";
import { CelebrationBar } from "./celebration";
import { dataForSeoOutOfFunds } from "@/lib/dataforseo";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Every team member gets the frame; what's in the menu follows their role (src/lib/team-roles.ts), and each page checks again.
  const [user, presenting, viewAs] = await Promise.all([getTeamUser(), isPresentationMode(), getViewAs()]);
  if (!user) redirect((await getCurrentCustomer()) ? "/kunde" : "/api/auth/session-ended?next=/arpo");
  // The network the team is on: tour visits from it are ours, not the customers' guests (lib/team-network.ts).
  // From a computer only - a phone on the mobile network shares its address with many others (real guests among them).
  const h = await headers();
  const ip = ipOf(h);
  if (!/Mobile|Android|iPhone|iPad/i.test(h.get("user-agent") ?? "")) after(() => rememberTeamNetwork(ip));
  const sales = teamCan(user, "sales");
  const tours = teamCan(user, "tours");
  const filming = teamCan(user, "filming");
  // Contracts out for signing: checked with DocuSeal every few minutes while the team is here - "opened"/"signed" shows
  // up even when DocuSeal's webhook doesn't arrive (lib/contract-sync.ts). After the page, so nobody waits for it.
  if (sales) after(syncContractsIfDue);
  // 24 hours after a signature: the mail asking for dates to film (lib/filming-ask-mail.ts) - checked while the team is here, and daily.
  if (sales) after(sendFilmingAsksIfDue);
  // A filming that is over moves its deal on to "Filmet" (also daily, and at once on the deal's own page).
  after(advanceFilmedDealsIfDue);

  // A seller's million, the team's millions, Christmas and New Year's Eve (lib/celebrations.ts). The sales milestones only
  // for those who see sales, and never while Arpo is shown to a customer.
  const party = await celebrations(sales && !presenting).catch(() => []);

  const [unreadNewsCount, unreadBell, overdue] = sales
    ? await Promise.all([getUnreadNewsCount(user.id, user.newsReadAt ?? null), unreadNotifications(user), overdueTasksFor(user.id)])
    : [0, 0, []];

  // The menu in named parts - what a seller uses every day first, the company's own pages and money last.
  const admin = user.role === "ADMIN";
  // HR: everybody has "Mig"; a leader also "Mit team" (approving the team's hours and absence).
  const leads = (await prisma.employee.count({ where: { managerId: user.id } }).catch(() => 0)) > 0;
  // Leads from the website's contact form that no seller has yet - shown to the admins, who give them out.
  // DataForSEO out of money (lib/dataforseo.ts): a red notice for the admins until a call goes through again.
  const dfsEmpty = admin && !presenting ? await dataForSeoOutOfFunds() : null;
  const webWaiting = admin && sales ? await prisma.deal.count({ where: { inLeadInbox: true, fromWebsiteAt: { not: null }, assignedAt: null, stage: { in: ["LEAD", "CONTACTED"] } } }).catch(() => 0) : 0;
  const meSection = {
    section: "Mig",
    items: [
      { href: "/arpo/mig", label: "Mig", icon: "person" as const },
      // Only once someone has been given a leader - until then an admin approves in HR.
      ...(leads ? [{ href: "/arpo/mig/team", label: "Mit team", icon: "users" as const }] : []),
    ],
  };
  const navItems: SidebarNavItem[] = !sales
    ? [
        ...(tours
          ? [{ section: "Tour-builder", items: [{ href: "/arpo/tour-lab", label: "Tours", icon: "tour" as const }, { href: "/arpo/tour-lab/personer", label: "Personer i scans", icon: "scanPeople" as const }] }]
          : []),
        ...(filming ? [{ section: "Filmning", items: [{ href: "/arpo/filmninger", label: "Mine filmninger", icon: "calendar" as const }] }] : []),
        meSection,
      ]
    : [
    {
      section: "Salg",
      items: [
        { href: "/arpo/min-dag", label: "Min dag", icon: "sun" },
        { href: "/arpo/deals", label: "Deals", icon: "deals" },
        { href: "/arpo/leadindbakke", label: "Leadindbakke", icon: "inbox", count: webWaiting },
        { href: "/arpo/leadgeneration", label: "Leadgeneration", icon: "radar" },
        { href: "/arpo/ringeliste", label: "Ringeliste", icon: "phone" },
        { href: "/arpo/kalender", label: "Kalender", icon: "calendar" },
        // Filming (an admin lands on Planlægning: every filmer's free days and bookings).
        ...(filming ? [{ href: admin ? "/arpo/filmninger/plan" : "/arpo/filmninger", label: "Filmninger", icon: "calendar" as const }] : []),
        { href: "/arpo/opgaver", label: "Opgaver", icon: "tasks" },
        { href: "/arpo/online-kunder", label: "Online kunder", icon: "tour" },
        { href: "/arpo/generator", label: "Generator", icon: "mail" },
      ],
    },
    { section: "Kunder", items: [{ href: "/arpo/kunder", label: "Live kunder", icon: "users" }, { href: "/arpo/seo", label: "SEO og AI", icon: "growth" }] },
    meSection,
    {
      section: "Tour-builder",
      items: tours
        ? [
            { href: "/arpo/tour-lab", label: "Tours", icon: "tour" },
            { href: "/arpo/tour-lab/personer", label: "Personer i scans", icon: "scanPeople" },
          ]
        : [],
    },
    // The websites on the engine (site-engine/) - admins only while it is being built.
    {
      section: "Website-builder",
      items: admin
        ? [
            { href: "/arpo/hjemmesider", label: "Hjemmesider", icon: "home" as const },
            { href: "/arpo/hjemmesider/brancher", label: "Brancheprofiler", icon: "building" as const },
            { href: "/arpo/hjemmesider/drejebog", label: "Drejebog mod AI-look", icon: "checkCircle" as const },
          ]
        : [],
    },
    {
      section: "Virksomheden",
      items: [
        { href: "/arpo/commission", label: "Provision", icon: "percent" },
        ...(user.canAccessBilling ? [{ href: "/arpo/stats", label: "Stats", icon: "stats" as const }] : []),
        ...(admin
          ? [
              { href: "/arpo/vaekst", label: "Vækst", icon: "growth" as const },
              { href: "/arpo/prognose", label: "Prognose", icon: "forecast" as const },
              { href: "/arpo/budget", label: "Budget", icon: "wallet" as const },
              { href: "/arpo/health", label: "Health", icon: "pulse" as const },
              { href: "/arpo/hr", label: "HR", icon: "idCard" as const },
            ]
          : []),
      ],
    },
    {
      section: "Betaling",
      items: user.canAccessBilling
        ? [
            { href: "/arpo/settings/dinero", label: "Fakturaer", icon: "receipt" },
            { href: "/arpo/settings/betaling", label: "Betalingsstatus", icon: "checkCircle" },
            { href: "/arpo/settings/betalingsservice", label: "Betalingsservice", icon: "bank" },
          ]
        : [],
    },
  ];

  const settingsItems = !sales
    ? []
    : [
    { href: "/arpo/profile", label: "Min profil" },
    { href: "/arpo/deals/import", label: "Importér" },
    { href: "/arpo/settings/email", label: "E-mail" },
    { href: "/arpo/settings/email-templates", label: "E-mail-skabeloner" },
    { href: "/arpo/settings/docuseal", label: "Kontrakter" },
  ];
  if (user.role === "ADMIN") {
    settingsItems.push({ href: "/arpo/users", label: "Brugere" });
  }

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <ToastProvider>
      <DropFiles />
      <WeekNumberHint />
      <BusyProgress />
      <div className="flex min-h-screen" data-presentation={presenting ? "true" : "false"}>
        <aside className="arpo-sidebar sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 p-3 md:flex">
          <Link href={homeOf(user)} className="flex items-center px-2.5 pb-3 pt-3">
            <Image src="/logo.png" alt="Nextview360" width={1200} height={242} className="h-6 w-auto" priority />
          </Link>

          <SidebarNav items={navItems} />

          <div className="flex-1" />

          {settingsItems.length > 0 && <SettingsMenu items={settingsItems} up />}

          <div className="flex items-center gap-2.5 border-t border-slate-200 px-2.5 pt-3">
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt={user.name} className="h-7 w-7 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                {initials}
              </span>
            )}
            <span className="flex-1 truncate text-[13px] font-medium text-slate-900">{user.name}</span>
            <form action={logout}>
              <button type="submit" className="text-[12px] text-slate-400 transition-colors hover:text-slate-900">
                Log ud
              </button>
            </form>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <MobileNav
            navItems={navItems}
            settingsItems={settingsItems}
            userName={user.name}
            userInitials={initials}
            userAvatarUrl={user.avatarUrl ?? null}
            logoutAction={logout}
          />

          <div className="arpo-topbar flex items-center justify-end gap-2.5 px-4 pt-4 sm:px-6 md:px-10 md:pt-6">
            {sales && (
              <>
                <DealJump />
                <NotificationBell unreadCount={unreadBell} overdue={overdue} />
                <NewsBell unreadCount={unreadNewsCount} />
                <PresentationModeToggle enabled={presenting} />
                <Link
                  href="/arpo/deals/new"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-slate-800"
                >
                  + Ny lead
                </Link>
              </>
            )}
          </div>
          {viewAs && (
            <div className="sticky top-0 z-40 flex flex-wrap items-center gap-3 bg-amber-300 px-4 py-2 text-sm text-amber-950 sm:px-6 md:px-10">
              <span>
                Du ser Arpo som <b>{viewAs.target.name}{viewAs.target.lastName ? ` ${viewAs.target.lastName}` : ""}</b> - kun visning, intet kan gemmes eller sendes.
              </span>
              <a href="/api/auth/view-as/stop" className="ml-auto rounded-lg bg-amber-950 px-3 py-1 text-xs font-semibold text-white">
                Stop
              </a>
            </div>
          )}
          {party.length > 0 && <CelebrationBar items={party} />}
          {dfsEmpty && (
            <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 sm:px-6 md:px-10">
              <b className="font-semibold">Der er ikke flere penge på DataForSEO.</b>
              <span>Placeringer, søgevolumen og konkurrenter opdateres ikke, før kontoen er fyldt op (siden {dfsEmpty.toLocaleDateString("da-DK", { day: "numeric", month: "long", timeZone: "Europe/Copenhagen" })}).</span>
              <a href="https://app.dataforseo.com/" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 hover:text-red-950">
                Fyld op hos DataForSEO
              </a>
            </div>
          )}
          <main className="arpo-main min-w-0 flex-1 overflow-x-clip px-4 pb-10 pt-4 sm:px-6 md:px-10">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
