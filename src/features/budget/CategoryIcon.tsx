import { Bank, Car, Code, Cloud, ForkKnife, Globe, Headphones, House, Play, Repeat, Wallet, type Icon } from "@/components/icons";
import type { BudgetCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const CATEGORY_ICONS: Record<string, Icon> = {
  "c-food": ForkKnife,
  "c-home": House,
  "c-move": Car,
  "c-fun": Play,
  "c-pay": Bank,
};

/** Decoration only: custom categories keep their name and chosen color. */
export function CategoryIcon({ category, className }: { category?: BudgetCategory; className?: string }) {
  const Glyph = category?.income ? Bank : category ? CATEGORY_ICONS[category.id] ?? Wallet : Wallet;
  return <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-[10px]", className)} style={{ color: category?.color ?? "var(--accent-text)", background: category ? `color-mix(in oklab, ${category.color} 12%, transparent)` : "var(--accent-soft)" }}><Glyph weight="duotone" className="size-[18px]" /></span>;
}

export function SubscriptionIcon({ name }: { name: string }) {
  const normalized = name.toLowerCase();
  const Glyph = /spotify|music|audio/.test(normalized) ? Headphones : /icloud|storage|dropbox/.test(normalized) ? Cloud : /netflix|youtube|video/.test(normalized) ? Play : /github|developer/.test(normalized) ? Code : /domain|doména|hosting/.test(normalized) ? Globe : Repeat;
  return <span aria-hidden className="module-tile grid size-10 shrink-0 place-items-center rounded-xl"><Glyph weight="duotone" className="size-5" /></span>;
}
