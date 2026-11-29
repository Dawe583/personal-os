"use client";

import { Input } from "@heroui/react/input";
import { AnimatePresence, motion } from "motion/react";
import { I18nProvider } from "react-aria-components/I18nProvider";
import type { ReactNode } from "react";
import { Field } from "@/components/ui/primitives";
import { useLocale, useT } from "@/lib/i18n";
import { jobBudget } from "@/lib/jobs";
import type { Job } from "@/lib/types";
import { formatNumber } from "@/lib/format";
import { spring } from "@/lib/motion";
import { INVOICE_THEME } from "@/features/invoices/controls";
import "@/features/invoices/invoices.css";
import "./jobs.css";

export { InvoiceSelect as AppleSelect, InvoiceSegments as AppleSegments, ClientPicker } from "@/features/invoices/controls";
export const APPLE_THEME = INVOICE_THEME;

/** Query-only navigation stays in this loaded route, retaining Undo even offline. */
export function navigateJobOffline(href: string) {
  if (navigator.onLine) return false;
  window.history.pushState(null, "", href);
  return true;
}

export function JobStatus({ job }: { job: Job }) {
  const t = useT();
  const b = jobBudget(job);
  const status = job.status === "completed" ? "completed" : b.atRisk ? "risk" : b.forecastCostMinor === undefined ? "unknown" : "onTrack";
  return <span className="job-status" data-risk={status === "risk"}>{t(`jobs.${status}`)}</span>;
}

export function JobFrame({ children }: { children: ReactNode }) {
  const locale = useLocale();
  // Bare "en" formats dates month-first; en-GB keeps day-first segment order.
  return <I18nProvider locale={locale === "cs" ? "cs-CZ" : "en-GB"}><div className={`${APPLE_THEME} jobs-theme`}>{children}</div></I18nProvider>;
}

export function useJobFormat() {
  const locale = useLocale();
  return {
    money: (minor: number | undefined, currency: string) => minor === undefined ? "—" : formatNumber(locale, minor / 100, { style: "currency", currency, maximumFractionDigits: 2 }),
    hours: (minutes: number | undefined) => minutes === undefined ? "—" : `${formatNumber(locale, minutes / 60, { maximumFractionDigits: 2 })} h`,
    percent: (n: number | undefined) => n === undefined ? "—" : `${formatNumber(locale, n, { maximumFractionDigits: 1 })} %`,
  };
}

export function NumberField({ label, value, onChange, max = 1e9, min = 0, step = "0.01", required = false }: {
  label: string; value: string; onChange: (value: string) => void; max?: number; min?: number; step?: string; required?: boolean;
}) {
  return <Field label={label}><Input type="number" inputMode={step === "1" ? "numeric" : "decimal"} value={value} onChange={(e) => onChange(e.target.value)} min={min} max={max} step={step} required={required} /></Field>;
}

export const numeric = (value: string) => value.trim() === "" ? undefined : Number(value.replace(",", "."));
export const minor = (value: string) => numeric(value) === undefined ? undefined : Math.round(numeric(value)! * 100);

export function Metric({ label, value, detail, icon, danger = false }: { label: string; value: ReactNode; detail?: ReactNode; icon?: ReactNode; danger?: boolean }) {
  return <div className="min-w-0 rounded-2xl border border-hairline bg-bg-elevated p-3 sm:p-5"><p className="flex flex-col items-start gap-2 text-xs text-fg-muted sm:flex-row">{icon && <span aria-hidden className={danger ? "shrink-0 text-danger [&_svg]:size-4" : "shrink-0 text-accent-text [&_svg]:size-4"}>{icon}</span>}<span className="min-w-0 wrap-anywhere">{label}</span></p><p className={`tabular mt-2 break-words text-2xl font-semibold tracking-tight transition-colors ${danger ? "text-danger" : "text-fg"}`}><AnimatePresence initial={false}><motion.span key={typeof value === "string" || typeof value === "number" ? value : undefined} className="inline-block max-w-full" initial={{ opacity: 0, y: 6, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={spring.gentle}>{value}</motion.span></AnimatePresence></p>{detail && <div className="mt-2 text-xs text-fg-subtle">{detail}</div>}</div>;
}
