import { BookOpen, Brain, HeartPulse, CalendarDots, ChartLineUp, CheckSquareOffset, GearSix, Notebook, Repeat, Rocket, Sparkle, Stack, SunHorizon, Target, TerminalWindow, UsersThree, Wallet, type Icon, CalendarClock, ReceiptText, Tray } from "@/components/icons";
import type { MessageKey } from "@/lib/locales/en";

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: Icon;
  /** Shown in the phone dock; the rest live under "More". */
  primary?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/", label: "nav.today", icon: SunHorizon, primary: true },
  { href: "/tasks", label: "nav.tasks", icon: CheckSquareOffset, primary: true },
  { href: "/notes", label: "nav.notes", icon: Notebook, primary: true },
  { href: "/habits", label: "nav.habits", icon: Target, primary: true },
  { href: "/journal", label: "nav.journal", icon: BookOpen },
  { href: "/health", label: "nav.health", icon: HeartPulse },
  { href: "/learning", label: "nav.learning", icon: Brain },
  { href: "/people", label: "nav.people", icon: UsersThree },
  { href: "/documents", label: "nav.documents", icon: CalendarClock },
  { href: "/invoices", label: "nav.invoices", icon: ReceiptText },
  { href: "/offers", label: "nav.offers", icon: Tray },
  { href: "/jobs", label: "nav.jobs", icon: Stack },
  { href: "/launches", label: "nav.launches", icon: Rocket },
  { href: "/assistant", label: "nav.assistant", icon: Sparkle },
  { href: "/finance", label: "nav.finance", icon: ChartLineUp },
  { href: "/market-calendar", label: "nav.marketCalendar", icon: CalendarDots },
  { href: "/omp", label: "nav.omp", icon: TerminalWindow },
  { href: "/budget", label: "nav.budget", icon: Wallet },
  { href: "/subscriptions", label: "nav.subscriptions", icon: Repeat },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "nav.settings", icon: GearSix };

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
