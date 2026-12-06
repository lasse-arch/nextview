"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  IconChevronDown,
  IconHome,
  IconDeals,
  IconUsers,
  IconPercent,
  IconGrowth,
  IconTasks,
  IconStats,
  IconCalendar,
  IconRadar,
  IconPhone,
  IconBuilding,
  IconInbox,
  IconMail,
  IconChat,
  IconWallet,
  IconReceipt,
  IconCheckCircle,
  IconBank,
  IconTour,
  IconScanPeople,
  IconPulse,
  IconForecast,
  IconSun,
  IconPerson,
  IconIdCard,
} from "./nav-icons";

/**
 * Nav icons are passed by name and drawn here, on the client - passing the
 * icon elements themselves down from the server layout broke in production
 * builds for items that only render later (a group's links, shown once it's
 * opened): React error #130, "element type is undefined", taking the whole
 * page down.
 */
const NAV_ICONS = {
  home: IconHome,
  deals: IconDeals,
  users: IconUsers,
  percent: IconPercent,
  growth: IconGrowth,
  tasks: IconTasks,
  stats: IconStats,
  calendar: IconCalendar,
  radar: IconRadar,
  phone: IconPhone,
  building: IconBuilding,
  inbox: IconInbox,
  mail: IconMail,
  chat: IconChat,
  wallet: IconWallet,
  receipt: IconReceipt,
  checkCircle: IconCheckCircle,
  bank: IconBank,
  tour: IconTour,
  scanPeople: IconScanPeople,
  pulse: IconPulse,
  forecast: IconForecast,
  sun: IconSun,
  person: IconPerson,
  idCard: IconIdCard,
} as const;

export type NavIconName = keyof typeof NAV_ICONS;

function NavIcon({ name, className }: { name: NavIconName; className: string }) {
  const Icon = NAV_ICONS[name];
  return <Icon className={className} />;
}

export type SidebarNavLink = {
  href: string;
  label: string;
  icon: NavIconName;
  /** Something waiting there (e.g. leads from the website without a seller) - a small green count. */
  count?: number;
};

/** A collapsible group of links (e.g. "Virksomheden" holding Provision/Stats/
 * Vækst) - folds open inline in the sidebar rather than as a popover, so its
 * pages stay one click away with their own icons, like top-level items. */
export type SidebarNavGroup = {
  label: string;
  icon: NavIconName;
  children: SidebarNavLink[];
};

/** A named part of the menu (Salg, Kunder, Tours …) - always open, its links listed under a small heading. */
export type SidebarNavSection = {
  section: string;
  items: SidebarNavLink[];
};

export type SidebarNavItem = SidebarNavLink | SidebarNavGroup | SidebarNavSection;

function isActive(pathname: string, href: string): boolean {
  if (href === "/arpo") return pathname === "/arpo";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The menu's own links, so only the most precise one lights up (Tours → Personer i scans is not also "Tours"). */
const allHrefs = (items: SidebarNavItem[]) => items.flatMap((i) => ("section" in i ? i.items.map((x) => x.href) : "children" in i ? i.children.map((x) => x.href) : [i.href]));
function NavLink({ item, onNavigate, nested, hrefs = [] }: { item: SidebarNavLink; onNavigate?: () => void; nested?: boolean; hrefs?: string[] }) {
  const pathname = usePathname();
  const active = isActive(pathname, item.href) && !hrefs.some((h) => h.length > item.href.length && h.startsWith(item.href) && isActive(pathname, h));
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={`flex items-center gap-2.5 rounded-lg py-1.5 text-[13.5px] transition-colors ${nested ? "pl-5 pr-2.5" : "px-2.5"} ${
        active ? "bg-blue-50 font-semibold text-blue-600" : "font-medium text-slate-700 hover:bg-slate-100"
      }`}
    >
      <NavIcon name={item.icon} className={active ? "text-blue-600" : "text-slate-500"} />
      <span className="flex-1">{item.label}</span>
      {item.count ? <span className="rounded-full bg-emerald-500 px-1.5 text-[11px] font-semibold leading-[18px] text-white">{item.count}</span> : null}
    </Link>
  );
}

function NavGroup({ group, onNavigate }: { group: SidebarNavGroup; onNavigate?: () => void }) {
  const pathname = usePathname();
  const containsActive = group.children.some((c) => isActive(pathname, c.href));
  // Always open while on one of its own pages, so the current page is never
  // hidden; otherwise opened/closed by clicking the heading.
  const [toggledOpen, setToggledOpen] = useState(false);
  const open = containsActive || toggledOpen;

  function toggle() {
    setToggledOpen(!open);
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        disabled={containsActive}
        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] transition-colors hover:bg-slate-100 ${
          containsActive ? "font-semibold text-slate-900" : "font-medium text-slate-700"
        }`}
      >
        <NavIcon name={group.icon} className="text-slate-500" />
        <span className="flex-1 text-left">{group.label}</span>
        <IconChevronDown className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-0.5 flex flex-col gap-0.5">
          {group.children.map((child) => (
            <NavLink key={child.href} item={child} onNavigate={onNavigate} nested />
          ))}
        </div>
      )}
    </div>
  );
}

/*
 * The sections fold up (a small menu): the one holding the current page is
 * always open, the others open or closed as this person last left them -
 * kept in this browser only (a convenience, nothing else depends on it).
 */
const FOLD_KEY = "arpo-menu-open";
const foldListeners = new Set<() => void>();
function readFolds(): string {
  try {
    return localStorage.getItem(FOLD_KEY) ?? "{}";
  } catch {
    return "{}";
  }
}
function writeFolds(next: Record<string, boolean>) {
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(next));
  } catch {}
  foldListeners.forEach((l) => l());
}
function useFolds(): Record<string, boolean> {
  const raw = useSyncExternalStore(
    (l) => {
      foldListeners.add(l);
      return () => foldListeners.delete(l);
    },
    readFolds,
    () => "{}",
  );
  try {
    return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    return {};
  }
}

function NavSection({ section, onNavigate, hrefs, folds }: { section: SidebarNavSection; onNavigate?: () => void; hrefs: string[]; folds: Record<string, boolean> }) {
  const pathname = usePathname();
  const here = section.items.some((i) => isActive(pathname, i.href));
  // Salg is open until it's closed; the rest closed until opened.
  const open = here || (folds[section.section] ?? section.section === "Salg");
  return (
    <div className="mt-1 flex flex-col gap-0.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => !here && writeFolds({ ...folds, [section.section]: !open })}
        className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[.08em] ${here ? "cursor-default text-slate-500" : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"}`}
      >
        {section.section}
        <IconChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""} ${here ? "opacity-0" : ""}`} />
      </button>
      {open && section.items.map((link) => <NavLink key={link.href} item={link} onNavigate={onNavigate} hrefs={hrefs} />)}
    </div>
  );
}

export function SidebarNav({ items, onNavigate }: { items: SidebarNavItem[]; onNavigate?: () => void }) {
  const hrefs = allHrefs(items);
  const folds = useFolds();
  return (
    <div className="flex flex-col gap-0.5">
      {items.map((item) =>
        "section" in item ? (
          item.items.length > 0 && <NavSection key={item.section} section={item} onNavigate={onNavigate} hrefs={hrefs} folds={folds} />
        ) : "children" in item ? (
          item.children.length > 0 && <NavGroup key={item.label} group={item} onNavigate={onNavigate} />
        ) : (
          <NavLink key={item.href} item={item} onNavigate={onNavigate} hrefs={hrefs} />
        )
      )}
    </div>
  );
}
