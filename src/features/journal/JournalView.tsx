"use client";

import { BookOpen, MagnifyingGlass, Smiley, SmileyMeh, SmileySad, SmileyWink, SmileyXEyes, Trash, type Icon } from "@/components/icons";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Button, Card, CardHeader, EmptyState, Field, Input, Stat, Textarea } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { MAX_DIARY_TEXT } from "@/lib/backup";
import { formatDue, formatNumber } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey, DiaryEntry, Mood } from "@/lib/types";
import { cn } from "@/lib/utils";
import { averageMood, MOODS, moodSeries, onThisDay, searchDiary, writingStreak } from "./diary";

const MOOD_COLOR: Record<Mood, string> = { 1: "bg-danger", 2: "bg-warning", 3: "bg-fg-subtle", 4: "bg-accent", 5: "bg-success" };
const MOOD_ICON: Record<Mood, Icon> = { 1: SmileyXEyes, 2: SmileySad, 3: SmileyMeh, 4: Smiley, 5: SmileyWink };

export function MoodPicker({ value, onChange }: { value: Mood | null; onChange: (mood: Mood) => void }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("journal.mood")} className="flex flex-wrap gap-2">
      {MOODS.map((mood) => {
        const MoodIcon = MOOD_ICON[mood];
        return (
        <button
          key={mood}
          type="button"
          role="radio"
          aria-checked={value === mood}
          onClick={() => onChange(mood)}
          className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors", value === mood ? "border-accent bg-accent/12 text-fg" : "border-separator text-fg-muted hover:text-fg")}
        >
          <MoodIcon aria-hidden weight={value === mood ? "fill" : "duotone"} className="size-5 shrink-0" />
          {t(`journal.mood.${mood}`)}
        </button>
        );
      })}
    </div>
  );
}

function PageEditor({ date, entry, today }: { date: DayKey; entry?: DiaryEntry; today: DayKey }) {
  const t = useT();
  const [mood, setMood] = useState<Mood | null>(entry?.mood ?? null);
  const [text, setText] = useState(entry?.text ?? "");
  const dirty = mood !== (entry?.mood ?? null) || text.trim() !== (entry?.text ?? "");
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!mood) return;
    useStore.getState().saveDiaryEntry({ date, mood, text });
    toast.success(t("journal.saved"));
  };
  return (
    <form onSubmit={save} className="space-y-4" data-testid="journal-editor">
      <MoodPicker value={mood} onChange={setMood} />
      <Field label={date === today ? t("journal.todayPrompt") : t("journal.dayPrompt")}>
        <Textarea rows={8} value={text} maxLength={MAX_DIARY_TEXT} onChange={(e) => setText(e.target.value)} placeholder={t("journal.placeholder")} />
      </Field>
      <div className="flex items-center justify-end gap-2">
        {!mood && <span className="text-xs text-fg-muted">{t("journal.pickMood")}</span>}
        <Button type="submit" variant="primary" disabled={!mood || !dirty}>{t("common.save")}</Button>
      </div>
    </form>
  );
}

export function JournalView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const diary = useStore((s) => s.diary);
  const [picked, setPicked] = useState<DayKey | null>(null);
  const date = picked ?? today;
  const [query, setQuery] = useState("");
  const entry = diary.find((e) => e.date === date);
  const series = moodSeries(diary, today, 30);
  const average = averageMood(diary, today, 30);
  const memories = onThisDay(diary, today);
  const past = searchDiary(diary, query);

  const remove = (e: DiaryEntry) => {
    useStore.getState().deleteDiaryEntry(e.id);
    toast(t("journal.removed"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreDiaryEntry(e) } });
  };

  return (
    <Page title={t("nav.journal")} subtitle={t("journal.subtitle")}>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader
            title={formatDue(locale, date, today)}
            icon={<BookOpen />}
            action={<CalendarPicker aria-label={t("journal.date")} value={date} max={today} onChange={(v) => v && setPicked(v)} className="w-40" />}
          />
          <PageEditor key={`${date}:${entry?.updatedAt ?? ""}`} date={date} entry={entry} today={today} />
        </Card>
        <div className="space-y-4">
          <Card className="grid grid-cols-2 gap-4" data-testid="journal-stats">
            <Stat label={t("journal.streak")} value={t("journal.days", { count: String(writingStreak(diary, today)) })} />
            <Stat label={t("journal.average")} value={average === null ? "—" : formatNumber(locale, average, { maximumFractionDigits: 1 })} sub={t("journal.outOf5")} />
            <div className="col-span-2">
              <p className="mb-2 text-xs text-fg-muted">{t("journal.last30")}</p>
              <div className="flex gap-[3px]" aria-hidden>
                {series.map((d) => (
                  <button key={d.date} type="button" tabIndex={-1} title={d.date} onClick={() => setPicked(d.date)} className={cn("h-7 flex-1 rounded-[3px]", d.mood ? MOOD_COLOR[d.mood] : "bg-fill")} />
                ))}
              </div>
            </div>
          </Card>
          {memories.length > 0 && (
            <Card>
              <CardHeader icon={<BookOpen />} title={t("journal.onThisDay")} />
              <ul className="space-y-2 text-sm">
                {memories.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="text-left" onClick={() => setPicked(m.date)}>
                      <span className="text-xs text-fg-muted">{formatDue(locale, m.date, today)}</span>
                      <p className="line-clamp-2 text-fg">{m.text || t(`journal.mood.${m.mood}`)}</p>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader
          title={t("journal.pages")}
          icon={<BookOpen />}
          action={
            <label className="relative">
              <MagnifyingGlass className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("journal.search")} aria-label={t("journal.search")} className="w-56 pl-8" />
            </label>
          }
        />
        {past.length === 0 ? (
          <EmptyState icon={<BookOpen />} title={diary.length ? t("journal.noMatch") : t("journal.empty")} />
        ) : (
          <ul className="divide-y divide-hairline" data-testid="journal-pages">
            {past.map((e) => (
              <li key={e.id} className="group flex items-start gap-3 py-3">
                <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", MOOD_COLOR[e.mood])} title={t(`journal.mood.${e.mood}`)} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setPicked(e.date); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <span className="text-xs text-fg-muted">{formatDue(locale, e.date, today)} · {t(`journal.mood.${e.mood}`)}</span>
                  <p className="line-clamp-3 text-sm whitespace-pre-line text-fg">{e.text}</p>
                </button>
                <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => remove(e)} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><Trash /></Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}
