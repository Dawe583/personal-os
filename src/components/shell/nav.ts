import { ChartLineUp, CheckSquareOffset, GearSix, Notebook, Sparkle, SunHorizon, Target, type Icon } from "@phosphor-icons/react";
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
  { href: "/assistant", label: "nav.assistant", icon: Sparkle },
  { href: "/finance", label: "nav.finance", icon: ChartLineUp },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "nav.settings", icon: GearSix };

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
