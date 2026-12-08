"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CalendarBlank, CheckCircle, DownloadSimple, FileText, Hourglass, Plus, ShieldCheck, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Button, Card, Select, Stat } from "@/components/ui/primitives";
import { useSupplier } from "@/features/invoices/InvoiceExtras";
import { UpgradeMoment } from "@/features/billing/UpgradeMoment";
import { useJobFormat } from "@/features/jobs/ui";
import { download } from "@/features/records/AccountantSection";
import { useInvoiceFromTimesheet } from "@/features/time/useInvoiceFromTimesheet";
import { accountantPacket, accountantZip, periodSlug } from "@/lib/accountant";
import { attachmentKeys, getAttachment } from "@/lib/attachments";
import { formatMonth, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { invoiceStatus, MAX_INVOICE_ITEMS } from "@/lib/invoices";
import { invoicePaymentSuggestions } from "@/lib/invoice-payments";
import { closeInvoices, closeMonths, closeTime, validCloseMonth } from "@/lib/monthly-close";
import { lockOn } from "@/lib/paperwork";
import { useStore } from "@/lib/store";
import { invoiceLines, invoiceTotal } from "@/lib/time";
import type { Invoice, Transaction } from "@/lib/types";

function ActionLink({ href, children }: { href: string; children: ReactNode }) {
  return <ShellLink href={href} className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg text-sm font-medium text-accent-text hover:underline">
    {children}<ArrowRight aria-hidden className="size-4 shrink-0" />
  </ShellLink>;
}

function Step({ number, title, description, children }: { number: string; title: string; description: string; children: ReactNode }) {
  return <li className="min-w-0">
    <Card className="flex h-full flex-col">
      <header className="mb-4 grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
        <span aria-hidden className="tabular flex size-8 items-center justify-center rounded-[10px] border border-hairline bg-fill text-xs font-semibold text-fg-muted">{number}</span>
        <div>
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-fg-muted">{description}</p>
        </div>
      </header>
      {children}
    </Card>
  </li>;
}

function Note({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return <p className={warning ? "text-sm leading-relaxed text-warning-ink" : "text-sm leading-relaxed text-fg-muted"}>{children}</p>;
}

export function MonthlyCloseView() {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const { hours, money } = useJobFormat();
  const requestedMonth = useSearchParams().get("month");
  const month = validCloseMonth(requestedMonth) ? requestedMonth : today.slice(0, 7);
  const invoices = useStore((state) => state.invoices);
  const expenses = useStore((state) => state.expenses);
  const entries = useStore((state) => state.timeEntries);
  const reports = useStore((state) => state.timesheets);
  const jobs = useStore((state) => state.jobs);
  const budget = useStore((state) => state.budget);
  const plans = useStore((state) => state.cashflow);
  const paperwork = useStore((state) => state.paperwork);
  const dateLocked = !!lockOn(paperwork, today);
  const makeInvoice = useInvoiceFromTimesheet();
  const time = useMemo(() => closeTime(entries, month), [entries, month]);
  const suggestions = useMemo(() => invoicePaymentSuggestions(invoices, budget.transactions), [invoices, budget.transactions]);
  const movements = useMemo(() => new Map(budget.transactions.map((tx) => [tx.id, tx])), [budget.transactions]);
  const payments = useMemo(() => closeInvoices(invoices, reports, month, suggestions), [invoices, reports, month, suggestions]);
  const openReports = useMemo(() => reports.filter((report) => report.month === month && report.status !== "invoiced"), [reports, month]);
  const entriesByReport = useMemo(() => {
    const byReport = new Map<string, typeof entries>();
    for (const entry of entries) {
      if (!entry.lockedBy || !entry.billable) continue;
      const list = byReport.get(entry.lockedBy) ?? [];
      list.push(entry);
      byReport.set(entry.lockedBy, list);
    }
    return byReport;
  }, [entries]);
  const months = useMemo(() => closeMonths(today, [
    ...entries.map((entry) => entry.date), ...reports.map((report) => report.month), ...expenses.map((expense) => expense.date),
    ...invoices.flatMap((invoice) => invoice.paidOn ? [invoice.issued, invoice.paidOn] : [invoice.issued]),
    ...budget.transactions.map((transaction) => transaction.date),
  ], month), [today, month, entries, reports, expenses, invoices, budget.transactions]);
  const plan = plans.find((item) => item.currency === budget.currency);
  const number = (n: number) => formatNumber(locale, n);

  return <Page title={t("nav.monthlyClose")} subtitle={t("close.subtitle")} hideActionsOnMobile actions={
    <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-fg-muted">
    <div className="mb-4"><UpgradeMoment moment="monthClose" /></div>
      {t("close.month")}
      <Select className="min-h-11 min-w-40 text-sm text-fg" value={month} onChange={(event) => window.history.replaceState(null, "", `?month=${event.target.value}`)}>
        {months.map((value) => <option key={value} value={value}>{formatMonth(locale, value)}</option>)}
      </Select>
    </label>
  }>
    <div className="compact-overview mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="close-overview">
      <Card className="p-3 sm:p-4"><Stat icon={<Hourglass weight="duotone" />} label={t("close.unreported")} value={hours(time.minutes)} /></Card>
      <Card className="p-3 sm:p-4"><Stat icon={<FileText weight="duotone" />} label={t("close.pendingReports")} value={number(openReports.length)} /></Card>
      <Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("close.unpaid")} value={number(payments.filter((invoice) => !invoice.paidOn).length)} /></Card>
    </div>
    <Card strong className="mb-4 grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-8 sm:p-6">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-medium text-fg-muted"><CalendarBlank aria-hidden className="size-4" />{t("close.period")}</p>
        <p className="mt-2 hidden text-2xl font-semibold tracking-tight sm:block">{formatMonth(locale, month)}</p>
        <label className="mt-3 flex min-w-0 flex-col gap-1.5 text-xs font-medium text-fg-muted sm:hidden">
          {t("close.month")}
          <Select className="min-h-11 min-w-40 text-sm text-fg" value={month} onChange={(event) => window.history.replaceState(null, "", `?month=${event.target.value}`)}>
            {months.map((value) => <option key={value} value={value}>{formatMonth(locale, value)}</option>)}
          </Select>
        </label>
      </div>
      <aside className="min-w-0 border-t border-hairline pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-7">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck aria-hidden className="size-4 text-accent-text" />{t("close.reserve")}</h2>
        <p className="tabular mt-1 text-sm text-fg-muted">{plan?.reserveMinor
          ? t("close.reserveValue", { reserve: money(plan.reserveMinor, plan.currency), balance: money(plan.balanceMinor, plan.currency), date: formatShortDay(locale, plan.asOf) })
          : t("close.reserveEmpty")}</p>
        {plan && plan.reserveMinor > plan.balanceMinor && <Note warning>{t("close.reserveBelow")}</Note>}
        <ActionLink href="/cashflow">{t("close.cashflow")}</ActionLink>
      </aside>
    </Card>

    <ol className="grid gap-4 lg:grid-cols-2">
      <Step number="01" title={t("close.report.title")} description={t("close.report.description")}>
        {time.minutes === 0 && <Note>{t("close.report.empty")}</Note>}
        {time.blockedMinutes > 0 && <Note warning>{t("close.report.blocked", { hours: hours(time.blockedMinutes) })}</Note>}
        <ul className="divide-y divide-hairline">
          {[...time.groups].map(([key, group]) => <li key={key} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-hairline py-2">
            <div className="min-w-0 basis-32 grow">
              <p className="wrap-anywhere text-sm font-semibold">{group.client}</p>
              <p className="tabular text-xs text-fg-muted">{hours(group.minutes)} · {money(group.amountMinor, group.currency)}</p>
            </div>
            <Button className="min-h-11" aria-label={t("close.report.createFor", { client: group.client, currency: group.currency })} onPress={() => {
              const saved = useStore.getState().saveTimesheet({ clientId: group.client, month, entryIds: group.entryIds });
              if (saved) toast.success(t("time.sheets.created"));
              else toast.error(t("close.report.error"));
            }}><Plus aria-hidden />{t("time.sheets.create")}</Button>
          </li>)}
        </ul>
        <ActionLink href="/time">{t("close.report.log")}</ActionLink>
      </Step>

      <Step number="02" title={t("close.invoice.title")} description={t("close.invoice.description")}>
        {openReports.length === 0 && <Note>{t("close.invoice.empty")}</Note>}
        {dateLocked && openReports.length > 0 && <Note warning>{t("acct.lockedDate")}</Note>}
        <ul className="divide-y divide-hairline">
          {openReports.map((report) => {
            const reportEntries = entriesByReport.get(report.id) ?? [];
            const lines = invoiceLines(report, reportEntries, jobs);
            const { amountMinor, currency } = invoiceTotal(lines);
            const invoiceable = !!amountMinor && !!currency && lines.length <= MAX_INVOICE_ITEMS;
            return <li key={report.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-hairline py-2">
              <div className="min-w-0 basis-32 grow">
                <p className="wrap-anywhere text-sm font-semibold">{report.clientId}</p>
                <p className="tabular text-xs text-fg-muted">{hours(reportEntries.reduce((sum, entry) => sum + entry.minutes, 0))}{invoiceable && currency ? ` · ${money(amountMinor, currency)}` : ""} · {t(`time.sheets.status.${report.status}`)}</p>
                {!invoiceable && <Note warning>{t("close.invoice.blocked")}</Note>}
              </div>
              <Button className="min-h-11" variant="primary" isDisabled={!invoiceable || dateLocked} onPress={() => makeInvoice(report.id)}>{t("time.sheets.invoice")}</Button>
            </li>;
          })}
        </ul>
        <ActionLink href="/time?tab=timesheets">{t("close.invoice.review")}</ActionLink>
      </Step>

      <Step number="03" title={t("close.payment.title")} description={t("close.payment.description")}>
        {payments.length === 0 && <Note>{t("close.payment.empty")}</Note>}
        <ul className="divide-y divide-hairline">
          {payments.map((invoice) => {
            const status = invoiceStatus(invoice, today);
            const tx = invoice.paymentTransactionId ? movements.get(invoice.paymentTransactionId) : suggestions.get(invoice.id);
            return <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-hairline py-2">
              <div className="min-w-0 basis-40 grow">
                <p className="wrap-anywhere text-sm font-semibold">{invoice.client} · {invoice.number}</p>
                <p className="tabular mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
                  {money(Math.round(invoice.amount * 100), invoice.currency)}
                  <Badge color={status === "paid" ? "var(--success)" : status === "overdue" ? "var(--danger)" : undefined}>
                    {status === "paid" && <CheckCircle aria-hidden />}{t(`inv.status.${status}`)}
                  </Badge>
                </p>
                {invoice.issued.slice(0, 7) !== month && <p className="mt-1 text-xs text-fg-muted">{t("close.payment.otherMonth", { month: formatMonth(locale, invoice.issued.slice(0, 7)) })}</p>}
              </div>
              <ActionLink href={`/invoices?invoice=${encodeURIComponent(invoice.id)}&close=${month}#inv-detail`}>{t("close.payment.open", { number: invoice.number })}</ActionLink>
              {tx && <PaymentMatch invoice={invoice} tx={tx} locked={!!(lockOn(paperwork, invoice.issued) || lockOn(paperwork, tx.date))} />}
            </li>;
          })}
        </ul>
        <ActionLink href="/budget">{t("close.payment.budget")}</ActionLink>
      </Step>

      <Step number="04" title={t("close.export.title")} description={t("close.export.description")}>
        <MonthExport key={month} month={month} />
      </Step>
    </ol>
  </Page>;
}

function PaymentMatch({ invoice, tx, locked }: { invoice: Invoice; tx: Transaction; locked: boolean }) {
  const t = useT();
  const locale = useLocale();
  const { money } = useJobFormat();
  const matched = invoice.paymentTransactionId === tx.id;
  const label = t(matched ? "close.payment.unlink" : "close.payment.confirm");
  return <div className="my-1.5 flex min-w-0 basis-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-hairline bg-fill px-3 py-2">
    <div className="min-w-0 basis-44 grow">
      <p className="text-sm font-semibold">{t(matched ? "close.payment.matched" : "close.payment.suggestion")}</p>
      <p className="tabular wrap-anywhere mt-0.5 text-xs text-fg-muted">
        {formatShortDay(locale, tx.date)} · {money(Math.round(tx.amount * 100), tx.bankCurrency ?? invoice.currency)} · {t("close.payment.reference", { reference: tx.bankVariableSymbol ?? "" })}
      </p>
      {tx.description && <p className="wrap-anywhere mt-0.5 text-xs text-fg-muted">{tx.description}</p>}
      {locked && <p className="mt-0.5 text-xs text-fg-muted">{t("acct.lockedDate")}</p>}
    </div>
    <Button className="min-h-11" variant={matched ? "glass" : "primary"} isDisabled={locked} aria-label={`${label}: ${invoice.number}`} onPress={() => {
      const state = useStore.getState();
      const saved = matched ? state.unmatchInvoicePayment(invoice.id, tx.id) : state.matchInvoicePayment(invoice.id, tx.id);
      if (saved) toast.success(t(matched ? "close.payment.unlinked" : "close.payment.saved"));
      else toast.error(t("close.payment.changed"));
    }}>{label}</Button>
  </div>;
}

function MonthExport({ month }: { month: string }) {
  const t = useT();
  const locale = useLocale();
  const invoices = useStore((state) => state.invoices);
  const expenses = useStore((state) => state.expenses);
  const budget = useStore((state) => state.budget);
  const supplier = useSupplier();
  const [year, monthIndex] = month.split("-").map(Number);
  const packet = useMemo(() => accountantPacket({
    period: { year, month: monthIndex }, invoices, expenses, transactions: budget.transactions, categories: budget.categories, accounts: budget.accounts ?? [], currency: budget.currency, supplier,
  }), [year, monthIndex, invoices, expenses, budget, supplier]);
  const [availability, setAvailability] = useState<Set<string> | "error">();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    attachmentKeys().then((keys) => {
      if (active) setAvailability(new Set(keys));
    }, () => {
      if (active) setAvailability("error");
    });
    return () => { active = false; };
  }, [expenses]);
  const unattached = packet.expenses.length - packet.receipts.length;
  const missingLocal = availability instanceof Set ? packet.receipts.filter((receipt) => !availability.has(receipt.blobKey)).length : 0;
  const empty = packet.invoices.length + packet.expenses.length + packet.transactions.length === 0;
  const number = (n: number) => formatNumber(locale, n);

  const exportMonth = async () => {
    setBusy(true);
    try {
      let missing = unattached;
      const zip = await accountantZip(packet, async (key) => {
        const blob = await getAttachment(key);
        if (!blob) missing++;
        return blob;
      });
      download(new Blob([zip as BlobPart], { type: "application/zip" }), `ucetni-balicek-${periodSlug({ year, month: monthIndex })}.zip`);
      if (missing) toast.warning(t("close.export.downloadedMissing", { count: number(missing) }));
      else toast.success(t("acct.done", { period: formatMonth(locale, month) }));
    } catch {
      toast.error(t("records.export.error"));
    } finally {
      setBusy(false);
    }
  };

  return <>
    {empty ? <Note>{t("close.export.empty")}</Note> : <>
      <dl className="grid grid-cols-3 gap-2 rounded-xl border border-hairline bg-fill/40 p-3 text-sm">
        <div><dt className="break-words text-xs text-fg-muted">{t("close.export.invoices")}</dt><dd className="tabular mt-1 font-semibold">{number(packet.invoices.length)}</dd></div>
        <div><dt className="break-words text-xs text-fg-muted">{t("close.export.expenses")}</dt><dd className="tabular mt-1 font-semibold">{number(packet.expenses.length)}</dd></div>
        <div><dt className="break-words text-xs text-fg-muted">{t("close.export.transactions")}</dt><dd className="tabular mt-1 font-semibold">{number(packet.transactions.length)}</dd></div>
      </dl>
      <div className="mt-3 space-y-1">
        {unattached > 0 && <Note warning>{t("close.export.unattached", { count: number(unattached) })}</Note>}
        {missingLocal > 0 && <Note warning>{t("close.export.missingLocal", { count: number(missingLocal) })}</Note>}
        {availability === "error" && packet.receipts.length > 0 && <Note warning>{t("close.export.availabilityError")}</Note>}
        {packet.skippedIsdoc > 0 && <Note>{t("close.export.isdoc")}</Note>}
      </div>
    </>}
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button className="min-h-11" variant="primary" onPress={() => void exportMonth()} isDisabled={busy || empty} aria-busy={busy}><DownloadSimple aria-hidden />{t("close.export.download")}</Button>
      <ActionLink href="/expenses">{t("close.export.receipts")}</ActionLink>
    </div>
  </>;
}
