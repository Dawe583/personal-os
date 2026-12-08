import { FileSignature, Bank, BookOpen, ChartBar, Brain, Desktop, Diamond, HeartPulse, CalendarDots, ChartLineUp, CheckSquareOffset, GearSix, Notebook, Repeat, Rocket, Sparkle, Stack, SunHorizon, Target, TerminalWindow, Timer, Trophy, UsersThree, Wallet, type Icon, CalendarClock, ReceiptText, Tray, IdCard, PiggyBank, Car, GithubLogo, Code, Pulse, Handshake, Lightning, ListChecks, Flask, Kanban, TrendUp } from "@/components/icons";
import type { MessageKey } from "@/lib/locales/en";
import { navLayout, type SpaceId } from "@/lib/nav-prefs";
import { useStore } from "@/lib/store";

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: Icon;
  tone: "blue" | "violet" | "rose" | "green" | "amber" | "slate";
  /** Default space in the sidebar and More menu. */
  space: SpaceId;
  formerSpace?: SpaceId;
  /** Pinned and in the phone dock until the user changes the layout. */
  primary?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/", space: "life", label: "nav.today", icon: SunHorizon, tone: "blue", primary: true },
  { href: "/tasks", space: "work", label: "nav.tasks", icon: CheckSquareOffset, tone: "blue", primary: true },
  { href: "/inbox", space: "work", label: "nav.inbox", icon: Tray, tone: "blue" },
  { href: "/projects", space: "work", label: "nav.projects", icon: Kanban, tone: "violet" },
  { href: "/calendar", space: "work", label: "nav.calendar", icon: CalendarDots, tone: "violet" },
  { href: "/notes", space: "work", label: "nav.notes", icon: Notebook, tone: "amber", primary: true },
  { href: "/habits", space: "life", label: "nav.habits", icon: Target, tone: "green", primary: true },
  { href: "/goals", space: "life", label: "nav.goals", icon: Trophy, tone: "amber" },
  { href: "/journal", space: "life", label: "nav.journal", icon: BookOpen, tone: "amber" },
  { href: "/reviews", space: "life", label: "nav.reviews", icon: ChartBar, tone: "violet" },
  { href: "/decision-lab", space: "life", label: "nav.decisions", icon: Flask, tone: "slate" },
  { href: "/health", space: "life", label: "nav.health", icon: HeartPulse, tone: "rose" },
  { href: "/learning", space: "life", label: "nav.learning", icon: Brain, tone: "violet" },
  { href: "/people", space: "life", label: "nav.people", icon: UsersThree, tone: "rose" },
  { href: "/documents", space: "life", label: "nav.documents", icon: CalendarClock, tone: "blue" },
  { href: "/money", space: "money", label: "nav.money", icon: Wallet, tone: "green", primary: true },
  { href: "/monthly-close", space: "money", label: "nav.monthlyClose", icon: ListChecks, tone: "green" },
  { href: "/invoices", space: "money", label: "nav.invoices", icon: ReceiptText, tone: "green" },
  { href: "/cashflow", space: "money", label: "nav.cashflow", icon: ChartLineUp, tone: "green" },
  { href: "/taxes", space: "money", label: "nav.taxes", icon: Bank, tone: "amber" },
  { href: "/records", space: "money", label: "nav.records", icon: IdCard, tone: "blue" },
  { href: "/clients", space: "clients", formerSpace: "work", label: "nav.clients", icon: Handshake, tone: "rose" },
  { href: "/expert", space: "clients", formerSpace: "work", label: "nav.expert", icon: TrendUp, tone: "violet" },
  { href: "/offers", space: "clients", formerSpace: "work", label: "nav.offers", icon: Tray, tone: "amber" },
  { href: "/packages", space: "clients", formerSpace: "work", label: "nav.packages", icon: Diamond, tone: "violet" },
  { href: "/jobs", space: "clients", formerSpace: "work", label: "nav.jobs", icon: Stack, tone: "amber" },
  { href: "/time", space: "work", label: "nav.time", icon: Timer, tone: "violet" },
  { href: "/expenses", space: "money", label: "nav.expenses", icon: PiggyBank, tone: "green" },
  { href: "/contracts", space: "clients", formerSpace: "work", label: "nav.contracts", icon: FileSignature, tone: "blue" },
  { href: "/trips", space: "clients", formerSpace: "work", label: "nav.trips", icon: Car, tone: "blue" },
  { href: "/meet", space: "work", label: "nav.meet", icon: CalendarClock, tone: "blue" },
  { href: "/assets", space: "money", label: "nav.assets", icon: Desktop, tone: "slate" },
  { href: "/github", space: "build", formerSpace: "work", label: "nav.github", icon: GithubLogo, tone: "slate" },
  { href: "/snippets", space: "build", formerSpace: "work", label: "nav.snippets", icon: Code, tone: "violet" },
  { href: "/status", space: "build", formerSpace: "work", label: "nav.status", icon: Pulse, tone: "green" },
  { href: "/launches", space: "build", formerSpace: "work", label: "nav.launches", icon: Rocket, tone: "violet" },
  { href: "/assistant", space: "life", label: "nav.assistant", icon: Sparkle, tone: "violet" },
  { href: "/finance", space: "markets", formerSpace: "money", label: "nav.finance", icon: ChartLineUp, tone: "green" },
  { href: "/market-calendar", space: "markets", formerSpace: "money", label: "nav.marketCalendar", icon: CalendarDots, tone: "blue" },
  { href: "/omp", space: "build", formerSpace: "work", label: "nav.omp", icon: TerminalWindow, tone: "slate" },
  { href: "/budget", space: "money", label: "nav.budget", icon: Wallet, tone: "green" },
  { href: "/subscriptions", space: "money", label: "nav.subscriptions", icon: Repeat, tone: "violet" },
  { href: "/pricing", space: "money", label: "nav.pricing", icon: Diamond, tone: "violet" },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "nav.settings", icon: GearSix, tone: "slate", space: "work" };

/** Reachable pages outside the sidebar; used for the page icon and breadcrumb. */
export const EXTRA_NAV: NavItem[] = [
  { href: "/capture", label: "capture.pageTitle", icon: Lightning, tone: "blue", space: "work" },
];

export const WORKSPACE_SUBPAGE_LABEL: Partial<Record<string, MessageKey>> = {
  "/assistant/client-reports": "reports.title",
  "/health/correlations": "insights.title",
  "/health/import": "healthImport.title",
};

export const SPACE_LABEL = { life: "shell.life", work: "shell.work", clients: "shell.clients", build: "shell.build", money: "shell.money", markets: "shell.markets" } as const satisfies Record<SpaceId, MessageKey>;

export function useNavLayout() {
  return navLayout(NAV, useStore((s) => s.settings.nav));
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
