import { addDays, completionRate, dayKey, reviewWindow, weekdayOf } from "@/lib/dates";
import { sessionsOn, type FocusHistory } from "@/lib/focus";
import { translate } from "@/lib/i18n";
import type { DayKey, Habit, Locale, Task } from "@/lib/types";

export const mondayOf = (day: DayKey) => addDays(day, -((weekdayOf(day) + 6) % 7));
export const nextMonday = (day: DayKey) => addDays(mondayOf(day), 7);
export const reviewTag = (day: DayKey) => `weekly-review-${mondayOf(day)}`;
export const isReviewTag = (tag: string) => /^weekly-review-\d{4}-\d{2}-\d{2}$/.test(tag);

export function reviewSnapshot(tasks: Task[], habits: Habit[], log: FocusHistory["log"], today: DayKey) {
  const window = reviewWindow(today);
  const completed = tasks.filter((task) => task.status === "done" && task.completedAt && window.includes(dayKey(new Date(task.completedAt))));
  const habitPercent = Math.round(completionRate(habits.filter((habit) => !habit.archived), window) * 100);
  const focus = window.reduce((total, day) => {
    const entry = sessionsOn({ log }, day);
    return { sessions: total.sessions + entry.sessions, minutes: total.minutes + entry.minutes };
  }, { sessions: 0, minutes: 0 });
  return { completed, habitPercent, focus, from: window[0], through: today };
}

export function reflectionDraft(review: ReturnType<typeof reviewSnapshot>, locale: Locale) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const titles = review.completed.map(({ title }) => `  - ${title.replace(/\s+/g, " ").replace(/[\\`*_{}\[\]<>]/g, "\\$&")}`);
  return {
    title: `${t("today.reflection")} · ${mondayOf(review.through)}`,
    tags: [reviewTag(review.through)],
    body: [
      `${review.from} – ${review.through}`,
      "",
      `- ${t("today.weekDone")}: ${review.completed.length}`,
      ...titles,
      `- ${t("today.weekHabits")}: ${review.habitPercent}%`,
      `- ${translate(locale, "today.weekFocus", review.focus)}`,
      "",
      `## ${t("today.reflectionWins")}`,
      "",
      "",
      `## ${t("today.reflectionChange")}`,
      "",
    ].join("\n"),
  };
}
