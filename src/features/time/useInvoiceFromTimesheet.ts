"use client";

import { toast } from "sonner";
import { useJobFormat } from "@/features/jobs/ui";
import { addDays } from "@/lib/dates";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { DEFAULT_TERMS, itemsFromTime, MAX_INVOICE_ITEMS } from "@/lib/invoices";
import { useStore } from "@/lib/store";
import { invoiceDescription, invoiceLines, invoiceTotal } from "@/lib/time";
import { uid } from "@/lib/utils";

export function useInvoiceFromTimesheet() {
  const t = useT();
  const locale = useLocale();
  const { money } = useJobFormat();
  const today = useToday();
  return (id: string) => {
    const state = useStore.getState();
    const period = state.timesheets.find((sheet) => sheet.id === id);
    if (!period || period.status === "invoiced") return;
    const lines = invoiceLines(period, state.timeEntries.filter((entry) => entry.lockedBy === id && entry.billable), state.jobs);
    const { amountMinor, currency } = invoiceTotal(lines);
    if (!amountMinor || !currency || lines.length > MAX_INVOICE_ITEMS) {
      toast.error(t("time.invoice.blocked"));
      return;
    }
    const invoice = state.addInvoice({
      client: period.clientId,
      issued: today,
      due: addDays(today, DEFAULT_TERMS),
      amount: amountMinor / 100,
      currency,
      description: invoiceDescription(lines, locale, money),
      items: itemsFromTime(lines, uid, t("time.timer.none")),
    });
    if (!invoice) {
      toast.error(t("acct.lockedDate"));
      return;
    }
    state.markTimesheetInvoiced(period.id, invoice.id);
    toast.success(t("time.invoice.done", { number: invoice.number }));
    return invoice;
  };
}
