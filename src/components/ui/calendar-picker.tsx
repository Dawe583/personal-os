"use client";

import { useState, type Ref } from "react";
import { Calendar } from "@heroui/react/calendar";
import { Popover } from "@heroui/react/popover";
import { Button as TriggerButton } from "react-aria-components/Button";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { parseDate, today, getLocalTimeZone } from "@internationalized/date";
import { CalendarDots } from "@/components/icons";
import { DateInput, type DateDraft } from "./date-fields";
import { useLocale, useT } from "@/lib/i18n";

function safeParse(iso?: string) {
  if (!iso) return null;
  try { return parseDate(iso); } catch { return null; }
}

/**
 * DateInput plus a calendar popover: the segment field keeps its draft and
 * validation behaviour, the button opens a month grid (week starts Monday via
 * the locale, Czech day names in cs) with quick-pick chips for today,
 * tomorrow and next week.
 */
export function CalendarPicker({ value, onChange, min, max, required, disabled, className, id, "aria-label": ariaLabel, draftRef }: {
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
  const t = useT();
  const locale = useLocale();
  const i18n = locale === "cs" ? "cs-CZ" : "en-GB";
  const [open, setOpen] = useState(false);
  const todayValue = today(getLocalTimeZone());
  const minValue = safeParse(min) ?? undefined;
  const maxValue = safeParse(max) ?? undefined;
  const pick = (iso: string) => { onChange(iso); setOpen(false); };
  const quick = [
    { key: "picker.today" as const, offset: 0 },
    { key: "picker.tomorrow" as const, offset: 1 },
    { key: "picker.nextWeek" as const, offset: 7 },
  ];
  return (
    <span className={`calendar-picker relative block ${className ?? ""}`}>
      <DateInput value={value} onChange={onChange} min={min} max={max} required={required} disabled={disabled} aria-label={ariaLabel} id={id} draftRef={draftRef} />
      <Popover isOpen={open} onOpenChange={setOpen}>
        <TriggerButton aria-label={t("picker.open")} isDisabled={disabled} className="picker-trigger">
          <CalendarDots size={18} weight="regular" />
        </TriggerButton>
        <Popover.Content placement="bottom" aria-label={t("picker.title")} className="picker-popover">
          <Popover.Dialog>
            <I18nProvider locale={i18n}>
              <div className="picker-quick">
                {quick.map(({ key, offset }) => {
                  const day = todayValue.add({ days: offset });
                  const blocked = (minValue && day.compare(minValue) < 0) || (maxValue && day.compare(maxValue) > 0);
                  return (
                    <button key={key} type="button" className="picker-chip" disabled={blocked} onClick={() => pick(day.toString())}>
                      {t(key)}
                    </button>
                  );
                })}
              </div>
              <Calendar value={safeParse(value)} minValue={minValue} maxValue={maxValue} onChange={(v) => pick(v.toString())}>
                <Calendar.Header>
                  <Calendar.Heading />
                  <Calendar.NavButton slot="previous" />
                  <Calendar.NavButton slot="next" />
                </Calendar.Header>
                <Calendar.Grid>
                  <Calendar.GridHeader>{(d) => <Calendar.HeaderCell>{d}</Calendar.HeaderCell>}</Calendar.GridHeader>
                  <Calendar.GridBody>{(d) => <Calendar.Cell date={d} />}</Calendar.GridBody>
                </Calendar.Grid>
              </Calendar>
            </I18nProvider>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    </span>
  );
}
