"use client";

import { BookOpen, ChartLine, Flame, MagnifyingGlass, Notebook, Smiley, SmileyMeh, SmileySad, SmileyWink, SmileyXEyes, Trash, type Icon } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Button, Card, CardHeader, EmptyState, Field, Input, Stat, Textarea } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { MAX_DIARY_TEXT } from "@/lib/backup";
import { spring } from "@/lib/motion";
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
  const id = useId();
  return (
    <div role="radiogroup" aria-label={t("journal.mood")} className="flex flex-wrap gap-2">
      {MOODS.map((mood) => {
        const MoodIcon = MOOD_ICON[mood];
        return (
        <motion.button
          key={mood}
          type="button"
          role="radio"
          aria-checked={value === mood}
          onClick={() => onChange(mood)}
          whileTap={{ scale: 0.95 }}
          transition={spring.snappy}
          className={cn("relative flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors", value === mood ? "border-accent text-fg" : "border-separator text-fg-muted hover:text-fg")}
        >
          {value === mood && <motion.span aria-hidden layoutId={`mood-${id}`} className="absolute inset-0 rounded-full bg-accent/12" transition={spring.indicator} />}
          <motion.span aria-hidden className="relative" initial={false} animate={value === mood ? { scale: [1, 1.25, 1], rotate: [0, -12, 0] } : { scale: 1, rotate: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
            <MoodIcon weight={value === mood ? "fill" : "duotone"} className="size-5 shrink-0" />
          </motion.span>
          <span className="relative">{t(`journal.mood.${mood}`)}</span>
        </motion.button>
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
        <Textarea rows={8} className="journal-writing-surface" value={text} maxLength={MAX_DIARY_TEXT} onChange={(e) => setText(e.target.value)} placeholder={t("journal.placeholder")} />
      </Field>
      <div className="flex items-center justify-end gap-2">
        {!mood && <span className="text-xs text-fg-muted">{t("journal.pickMood")}</span>}
        <Button type="submit" variant="primary" disabled={!mood || !dirty}>{t("common.save")}</Button>
      </div>
    </form>
  );
}

function JournalOverview({ diary, average, today }: { diary: DiaryEntry[]; average: number | null; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  if (diary.length === 0) return null;
  const metrics = [
    { icon: <Flame weight="duotone" />, label: t("journal.streak"), value: writingStreak(diary, today), sub: t("journal.overview.streakSub") },
    { icon: <Notebook weight="duotone" />, label: t("journal.pages"), value: diary.length, sub: t("journal.overview.pagesSub") },
    { icon: <ChartLine weight="duotone" />, label: t("journal.average"), value: average === null ? "—" : formatNumber(locale, average, { maximumFractionDigits: 1 }), sub: t("journal.outOf5") },
  ];
  return (
    <div className="compact-overview mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="journal-overview">
      {metrics.map((metric, index) => (
        <Card key={metric.label} className={cn("p-3 sm:p-4", index === 2 && "max-sm:col-span-2")}>
          <Stat icon={metric.icon} label={metric.label} value={metric.value} sub={metric.sub} wrapSub />
        </Card>
      ))}
    </div>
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
      <JournalOverview diary={diary} average={average} today={today} />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader
            title={formatDue(locale, date, today)}
            icon={<BookOpen />}
            action={<CalendarPicker aria-label={t("journal.date")} value={date} max={today} onChange={(v) => v && setPicked(v)} className="w-40" />}
          />
          <PageEditor key={`${date}:${entry?.updatedAt ?? ""}`} date={date} entry={entry} today={today} />
        </Card>
        <div className="space-y-4">
          <Card data-testid="journal-stats">
            <div>
              <p className="mb-2 text-xs text-fg-muted">{t("journal.last30")}</p>
              <div className="flex h-9 items-end gap-[3px]" aria-hidden>
                {series.map((d, i) => (
                  <motion.button
                    key={d.date}
                    type="button"
                    tabIndex={-1}
                    title={d.date}
                    onClick={() => setPicked(d.date)}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    whileHover={{ scaleY: 1.18, transition: spring.snappy }}
                    transition={{ ...spring.gentle, delay: Math.min(i * 0.012, 0.36) }}
                    style={{ height: d.mood ? `${40 + d.mood * 12}%` : "40%" }}
                    className={cn("flex-1 origin-bottom rounded-[3px] transition-[filter,box-shadow] hover:brightness-110", d.mood ? MOOD_COLOR[d.mood] : "bg-fill", d.date === date && "ring-2 ring-fg/60")}
                  />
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
          <ul className="relative divide-y divide-hairline" data-testid="journal-pages">
            <AnimatePresence mode="popLayout" initial={false}>
            {past.map((e) => (
              <motion.li key={e.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -16, transition: { duration: 0.15 } }} transition={spring.gentle} className="journal-entry-row group flex items-start gap-3 py-3">
                <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", MOOD_COLOR[e.mood])} title={t(`journal.mood.${e.mood}`)} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setPicked(e.date); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <span className="text-xs text-fg-muted">{formatDue(locale, e.date, today)} · {t(`journal.mood.${e.mood}`)}</span>
                  <p className="line-clamp-3 text-sm whitespace-pre-line text-fg">{e.text}</p>
                </button>
                <Button size="icon" variant="ghost" aria-label={t("common.delete")} onClick={() => remove(e)} className="max-sm:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"><Trash /></Button>
              </motion.li>
            ))}
            </AnimatePresence>
          </ul>
        )}
      </Card>
    </Page>
  );
}
