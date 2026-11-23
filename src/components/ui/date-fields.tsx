"use client";

import { useContext, useImperativeHandle, useState, type Ref } from "react";
import { DateField } from "@heroui/react/date-field";
import { TimeField } from "@heroui/react/time-field";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { DateFieldStateContext, type DateValue } from "react-aria-components/DateField";
import type { TimeValue } from "react-aria-components/TimeField";
import { Time, parseDate } from "@internationalized/date";
import { useLocale } from "@/lib/i18n";

/** Lets a form ask whether the field's visible draft is safe to submit (not partial, not an implausible year). */
export type DateDraft = { isValid: () => boolean };

function SegmentGroup({ draftRef, onAbandonPartial }: { draftRef?: Ref<DateDraft>; onAbandonPartial?: () => void }) {
  const state = useContext(DateFieldStateContext);
  // React Aria retains the last complete value while individual segments are
  // placeholders, so a nullable onChange value alone cannot validate this draft.
  useImperativeHandle(draftRef, () => ({
    isValid: () => {
      const segments = state?.segments.filter((s) => s.isEditable) ?? [];
      const partial = segments.some((s) => s.isPlaceholder) && segments.some((s) => !s.isPlaceholder);
      return !partial && !(state?.value && "year" in state.value && state.value.year < 1900);
    },
  }), [state]);
  return (
    // Leaving the field mid-edit abandons the partial draft instead of silently
    // keeping the last complete value for the next submit.
    <DateField.Group onBlur={(e: React.FocusEvent<HTMLElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      const segs = state?.segments.filter((s) => s.isEditable) ?? [];
      if (segs.some((s) => s.isPlaceholder) && segs.some((s) => !s.isPlaceholder)) onAbandonPartial?.();
    }}>
      <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
    </DateField.Group>
  );
}

function TimeSegments() {
  return <TimeField.Input>{(segment) => <TimeField.Segment segment={segment} />}</TimeField.Input>;
}

function safeParse(iso?: string): DateValue | null {
  if (!iso) return null;
  // parseDate throws on impossible days ("2026-02-30") that lenient validators accept.
  try { return parseDate(iso); } catch { return null; }
}

function useI18n() {
  const locale = useLocale();
  // Bare "en" formats dates month-first; en-GB keeps day-first segment order.
  return locale === "cs" ? "cs-CZ" : "en-GB";
}

/**
 * Locale-aware date field that commits a complete calendar date as a DayKey
 * string ("YYYY-MM-DD", or "" when all segments are cleared). Holds its own
 * draft so mid-edit values (e.g. a shortened year) render without persisting.
 */
export function DateInput({ value, onChange, min, max, required, disabled, className, id, "aria-label": ariaLabel, draftRef }: {
  value?: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
  draftRef?: Ref<DateDraft>;
}) {
  const locale = useI18n();
  const [draft, setDraft] = useState<DateValue | null>(() => safeParse(value));
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(safeParse(value));
  }
  return <I18nProvider locale={locale}>
    <DateField
      value={draft}
      onChange={(v) => { setDraft(v); if (v === null || v.year >= 1900) onChange(v ? v.toString() : ""); }}
      granularity="day"
      isRequired={required}
      isDisabled={disabled}
      aria-label={ariaLabel}
      id={id}
      minValue={safeParse(min) ?? undefined}
      maxValue={safeParse(max) ?? undefined}
      className={className}
    >
      <SegmentGroup draftRef={draftRef} onAbandonPartial={() => { setDraft(null); onChange(""); }} />
    </DateField>
  </I18nProvider>;
}

/** Locale-aware time field committing "HH:MM" ("" when cleared). */
export function TimeInput({ value, onChange, required, disabled, className, "aria-label": ariaLabel }: {
  value?: string;
  onChange: (v: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const locale = useI18n();
  const parse = (v?: string): TimeValue | null => {
    const m = /^(\d{1,2}):(\d{2})/.exec(v ?? "");
    return m ? new Time(Number(m[1]), Number(m[2])) : null;
  };
  const [draft, setDraft] = useState<TimeValue | null>(() => parse(value));
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(parse(value));
  }
  return <I18nProvider locale={locale}>
    <TimeField
      value={draft}
      onChange={(v) => {
        setDraft(v);
        onChange(v ? `${String(v.hour).padStart(2, "0")}:${String(v.minute).padStart(2, "0")}` : "");
      }}
      granularity="minute"
      isRequired={required}
      isDisabled={disabled}
      aria-label={ariaLabel}
      className={className}
    >
      <TimeField.Group><TimeSegments /></TimeField.Group>
    </TimeField>
  </I18nProvider>;
}
