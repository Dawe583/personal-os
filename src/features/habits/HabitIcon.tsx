import { Barbell, BookOpen, Broom, Drop, FlowerLotus, ForkKnife, Headphones, Moon, PencilSimple, PersonSimpleRun, Pill, Plant } from "@/components/icons";
import { cn } from "@/lib/utils";

/** Keep persisted values compatible with existing workspaces and backups. */
export const HABIT_ICONS = [
  { value: "🏃", icon: PersonSimpleRun, label: "habits.icon.movement" },
  { value: "📚", icon: BookOpen, label: "habits.icon.reading" },
  { value: "🧘", icon: FlowerLotus, label: "habits.icon.mindfulness" },
  { value: "💧", icon: Drop, label: "habits.icon.water" },
  { value: "🌙", icon: Moon, label: "habits.icon.sleep" },
  { value: "✍️", icon: PencilSimple, label: "habits.icon.writing" },
  { value: "🥗", icon: ForkKnife, label: "habits.icon.nutrition" },
  { value: "💪", icon: Barbell, label: "habits.icon.strength" },
  { value: "🎧", icon: Headphones, label: "habits.icon.audio" },
  { value: "🧹", icon: Broom, label: "habits.icon.tidying" },
  { value: "💊", icon: Pill, label: "habits.icon.medicine" },
  { value: "🌱", icon: Plant, label: "habits.icon.growth" },
] as const;

export function HabitIcon({ value, className }: { value: string; className?: string }) {
  const Glyph = HABIT_ICONS.find((choice) => choice.value === value)?.icon;
  // Custom imported emojis are user content, not interface decoration.
  return Glyph ? <Glyph aria-hidden weight="duotone" className={cn("size-5 shrink-0", className)} /> : <span aria-hidden className={className}>{value}</span>;
}
