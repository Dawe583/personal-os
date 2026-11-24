import { FileSignature, Bank, BookOpen, Brain, Desktop, HeartPulse, CalendarDots, ChartLineUp, CheckSquareOffset, GearSix, Notebook, Repeat, Rocket, Sparkle, Stack, SunHorizon, Target, TerminalWindow, Timer, UsersThree, Wallet, type Icon, CalendarClock, ReceiptText, Tray, IdCard, PiggyBank, Car, GithubLogo, Code, Pulse } from "@/components/icons";
import type { MessageKey } from "@/lib/locales/en";

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: Icon;
  tone: "blue" | "violet" | "rose" | "green" | "amber" | "slate";
  /** Shown in the phone dock; the rest live under "More". */
  primary?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/", label: "nav.today", icon: SunHorizon, tone: "blue", primary: true },
  { href: "/tasks", label: "nav.tasks", icon: CheckSquareOffset, tone: "blue", primary: true },
  { href: "/notes", label: "nav.notes", icon: Notebook, tone: "amber", primary: true },
  { href: "/habits", label: "nav.habits", icon: Target, tone: "green", primary: true },
  { href: "/journal", label: "nav.journal", icon: BookOpen, tone: "amber" },
  { href: "/health", label: "nav.health", icon: HeartPulse, tone: "rose" },
  { href: "/learning", label: "nav.learning", icon: Brain, tone: "violet" },
  { href: "/people", label: "nav.people", icon: UsersThree, tone: "rose" },
  { href: "/documents", label: "nav.documents", icon: CalendarClock, tone: "blue" },
  { href: "/invoices", label: "nav.invoices", icon: ReceiptText, tone: "green" },
  { href: "/cashflow", label: "nav.cashflow", icon: ChartLineUp, tone: "green" },
  { href: "/taxes", label: "nav.taxes", icon: Bank, tone: "amber" },
  { href: "/records", label: "nav.records", icon: IdCard, tone: "blue" },
  { href: "/offers", label: "nav.offers", icon: Tray, tone: "amber" },
  { href: "/jobs", label: "nav.jobs", icon: Stack, tone: "amber" },
  { href: "/time", label: "nav.time", icon: Timer, tone: "violet" },
  { href: "/expenses", label: "nav.expenses", icon: PiggyBank, tone: "green" },
  { href: "/contracts", label: "nav.contracts", icon: FileSignature, tone: "blue" },
  { href: "/trips", label: "nav.trips", icon: Car, tone: "blue" },
  { href: "/meet", label: "nav.meet", icon: CalendarClock, tone: "blue" },
  { href: "/assets", label: "nav.assets", icon: Desktop, tone: "slate" },
  { href: "/github", label: "nav.github", icon: GithubLogo, tone: "slate" },
  { href: "/snippets", label: "nav.snippets", icon: Code, tone: "violet" },
  { href: "/status", label: "nav.status", icon: Pulse, tone: "green" },
  { href: "/launches", label: "nav.launches", icon: Rocket, tone: "violet" },
  { href: "/assistant", label: "nav.assistant", icon: Sparkle, tone: "violet" },
  { href: "/finance", label: "nav.finance", icon: ChartLineUp, tone: "green" },
  { href: "/market-calendar", label: "nav.marketCalendar", icon: CalendarDots, tone: "blue" },
  { href: "/omp", label: "nav.omp", icon: TerminalWindow, tone: "slate" },
  { href: "/budget", label: "nav.budget", icon: Wallet, tone: "green" },
  { href: "/subscriptions", label: "nav.subscriptions", icon: Repeat, tone: "violet" },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "nav.settings", icon: GearSix, tone: "slate" };

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
