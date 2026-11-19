import { ChartCandlestick, House, ListTodo, NotebookPen, Settings2, Sparkles, Target, type LucideIcon } from "lucide-react";
import type { MessageKey } from "@/lib/locales/en";

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  /** Shown in the phone dock; the rest live under "More". */
  primary?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/", label: "nav.today", icon: House, primary: true },
  { href: "/tasks", label: "nav.tasks", icon: ListTodo, primary: true },
  { href: "/notes", label: "nav.notes", icon: NotebookPen, primary: true },
  { href: "/habits", label: "nav.habits", icon: Target, primary: true },
  { href: "/assistant", label: "nav.assistant", icon: Sparkles },
  { href: "/finance", label: "nav.finance", icon: ChartCandlestick },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "nav.settings", icon: Settings2 };

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
