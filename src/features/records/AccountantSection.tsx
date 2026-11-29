"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Modal } from "@heroui/react/modal";
import { toast } from "sonner";
import { Bank, Check, DownloadSimple, FileCode, FileCsv, Lock, ReceiptText, ShieldCheck, Warning } from "@/components/icons";
import { Badge, Button, Card, CardHeader, Select } from "@/components/ui/primitives";
import { APPLE_THEME, AppleSegments, Metric } from "@/features/jobs/ui";
import { useSupplier } from "@/features/invoices/InvoiceExtras";
import { accountantPacket, accountantZip, periodLabel, periodLockId, periodRange, periodSlug, type AccountingPeriod } from "@/lib/accountant";
import { getAttachment } from "@/lib/attachments";
import { formatShortDay } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { spring, stagger, rise } from "@/lib/motion";
import { locksOf, type PeriodLock } from "@/lib/paperwork";
import { useStore } from "@/lib/store";

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const SCOPES = ["1", "2", "3", "4", "year"] as const;
type Scope = (typeof SCOPES)[number];

const fileIcon = (path: string) => path.endsWith(".csv") ? <FileCsv /> : <FileCode />;

/** Balíček pro účetní: one quarter or year of invoices, expenses with receipts and bank transactions in one ZIP, then a lock on the period. */
export function AccountantSection({ today }: { today: string }) {
  const t = useT();
  const locale = useLocale();
  const invoices = useStore((s) => s.invoices);
  const expenses = useStore((s) => s.expenses);
  const budget = useStore((s) => s.budget);
  const paperwork = useStore((s) => s.paperwork);
  const savePaperwork = useStore((s) => s.savePaperwork);
  const deletePaperwork = useStore((s) => s.deletePaperwork);
  const supplier = useSupplier();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [scope, setScope] = useState<Scope>(() => String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1) as Scope);
  const [lockAfter, setLockAfter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [unlocking, setUnlocking] = useState<PeriodLock | null>(null);

  const period: AccountingPeriod = scope === "year" ? { year } : { year, quarter: Number(scope) };
  const range = periodRange(period);
  const label = periodLabel(period);
  const packet = useMemo(() => accountantPacket({
    period, invoices, expenses, transactions: budget.transactions, categories: budget.categories, accounts: budget.accounts ?? [], currency: budget.currency, supplier,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- period is rebuilt from year and scope each render
  }), [year, scope, invoices, expenses, budget, supplier]);
  const locks = locksOf(paperwork).sort((a, b) => b.from.localeCompare(a.from));
  const lock = locks.find((l) => l.id === periodLockId(period));
  const covering = lock ?? locks.find((l) => l.from <= range.from && range.to <= l.to);
  const oldest = Math.min(thisYear - 5, ...[...invoices.map((i) => i.issued), ...expenses.map((e) => e.date), ...budget.transactions.map((t) => t.date)].map((d) => Number(d.slice(0, 4))).filter((y) => y > 1900));
  const years = Array.from({ length: thisYear - oldest + 1 }, (_, i) => thisYear - i);
  const empty = !packet.invoices.length && !packet.expenses.length && !packet.transactions.length;
  const files = Object.keys(packet.files);

  const lockPeriod = (exportedAt?: string) => {
    const at = new Date().toISOString();
    savePaperwork({ kind: "lock", id: periodLockId(period), ...range, label, lockedAt: lock?.lockedAt ?? at, exportedAt: exportedAt ?? lock?.exportedAt, updatedAt: at });
  };

  const exportPacket = async () => {
    setBusy(true);
    try {
      const zip = await accountantZip(packet, getAttachment);
      download(new Blob([zip as BlobPart], { type: "application/zip" }), `ucetni-balicek-${periodSlug(period)}.zip`);
      if (lockAfter || lock) lockPeriod(new Date().toISOString());
      toast.success(lockAfter && !lock ? t("acct.done.locked", { period: label }) : t("acct.done", { period: label }));
    } catch {
      toast.error(t("records.export.error"));
    } finally {
      setBusy(false);
    }
  };

  return <div className="space-y-5" data-testid="records-accountant">
    <Card strong className="relative overflow-hidden">
      <motion.div aria-hidden className="pointer-events-none absolute -top-24 right-[-10%] size-72 rounded-full bg-accent/10 blur-3xl" animate={{ opacity: covering ? 0.35 : 0.8, scale: covering ? 0.9 : 1 }} transition={spring.gentle} />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="min-w-0 space-y-5">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">{t("acct.eyebrow")}</p>
            <h2 className="flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-[-0.03em] text-fg">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={label} initial={{ opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, filter: "blur(6px)" }} transition={spring.gentle} className="tabular">{label}</motion.span>
              </AnimatePresence>
              <AnimatePresence initial={false}>
                {covering && <motion.span key="lock" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={spring.snappy}><Badge className="text-warning" data-testid="acct-locked"><Lock />{t("acct.locked")}</Badge></motion.span>}
              </AnimatePresence>
            </h2>
            <p className="max-w-prose text-sm text-fg-muted">{t("acct.subtitle", { from: formatShortDay(locale, range.from), to: formatShortDay(locale, range.to) })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Select aria-label={t("acct.year")} value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-28">{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
            <AppleSegments label={t("acct.period")} value={scope} onChange={setScope} options={SCOPES.map((s) => ({ value: s, label: s === "year" ? t("acct.wholeYear") : `Q${s}` }))} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label={t("acct.invoices")} value={packet.invoices.length} icon={<FileCode />} />
            <Metric label={t("acct.expenses")} value={packet.expenses.length} icon={<ReceiptText />} />
            <Metric label={t("acct.receipts")} value={packet.receipts.length} icon={<Check />} />
            <Metric label={t("acct.transactions")} value={packet.transactions.length} icon={<Bank />} />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-hairline bg-bg-elevated/70 p-4 sm:p-5">
          <p className="text-xs font-medium text-fg-muted">{t("acct.contents", { name: `ucetni-balicek-${periodSlug(period)}.zip` })}</p>
          <motion.ul key={periodSlug(period)} variants={stagger} initial="hidden" animate="show" className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-[13px]" aria-label={t("acct.files")}>
            {files.map((f) => <motion.li key={f} variants={rise} className="flex min-w-0 items-center gap-2 text-fg"><span aria-hidden className="text-accent-text [&_svg]:size-4">{fileIcon(f)}</span><span className="truncate font-mono text-[12px]">{f}</span></motion.li>)}
            {packet.receipts.length > 0 && <motion.li variants={rise} className="flex items-center gap-2 text-fg"><span aria-hidden className="text-accent-text [&_svg]:size-4"><ReceiptText /></span><span className="font-mono text-[12px]">receipts/ · {t("acct.receiptFiles", { count: packet.receipts.length })}</span></motion.li>}
          </motion.ul>
          {packet.skippedIsdoc > 0 && <p className="flex items-start gap-2 text-xs text-warning"><Warning className="mt-0.5 size-3.5 shrink-0" />{t("acct.isdocSkipped", { count: packet.skippedIsdoc })}</p>}
          <div className="mt-auto space-y-3">
            {!lock && <label className="flex cursor-pointer items-center gap-2.5 text-sm text-fg">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={lockAfter} onChange={(e) => setLockAfter(e.target.checked)} />
              {t("acct.lockAfter")}
            </label>}
            <motion.div whileTap={{ scale: 0.98 }} transition={spring.snappy}>
              <Button variant="primary" className="w-full" onPress={exportPacket} isDisabled={busy || empty}><DownloadSimple />{busy ? t("acct.building") : t("acct.download")}</Button>
            </motion.div>
            {empty && <p className="text-center text-xs text-fg-subtle">{t("acct.empty")}</p>}
          </div>
        </div>
      </div>
    </Card>

    <Card>
      <CardHeader title={t("acct.locks")} icon={<ShieldCheck />} action={!lock && !empty ? <Button size="sm" onPress={() => { lockPeriod(); toast.success(t("acct.lockedToast", { period: label })); }}><Lock />{t("acct.lockNow", { period: label })}</Button> : undefined} />
      <p className="mb-4 text-xs text-fg-subtle">{t("acct.locksHint")}</p>
      {locks.length === 0 ? <p className="text-sm text-fg-muted">{t("acct.noLocks")}</p> : <ul className="divide-y divide-hairline">
        <AnimatePresence initial={false}>
          {locks.map((l) => <motion.li key={l.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring.gentle} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="icon-tile size-8 shrink-0 rounded-[10px] text-warning [&_svg]:size-4"><Lock /></span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg">{l.label}</p>
                  <p className="text-xs text-fg-subtle">{l.exportedAt ? t("acct.lockExported", { date: formatShortDay(locale, l.exportedAt.slice(0, 10)) }) : t("acct.lockManual", { date: formatShortDay(locale, l.lockedAt.slice(0, 10)) })}</p>
                </div>
              </div>
              <Button size="sm" variant="ghost" onPress={() => setUnlocking(l)}>{t("acct.unlock")}</Button>
            </div>
          </motion.li>)}
        </AnimatePresence>
      </ul>}
    </Card>

    <Modal isOpen={unlocking !== null} onOpenChange={() => setUnlocking(null)}><Modal.Backdrop className={APPLE_THEME}><Modal.Container>
      {unlocking && <Modal.Dialog role="alertdialog">
        <Modal.CloseTrigger aria-label={t("common.close")} />
        <Modal.Header><Modal.Icon className="text-warning"><Warning /></Modal.Icon><Modal.Heading>{t("acct.unlockTitle", { period: unlocking.label })}</Modal.Heading></Modal.Header>
        <Modal.Body className="space-y-3 text-sm text-fg-muted">
          <p>{t("acct.unlockBody")}</p>
          {unlocking.exportedAt && <p className="rounded-xl border border-hairline bg-fill p-3 text-fg">{t("acct.unlockExported", { date: formatShortDay(locale, unlocking.exportedAt.slice(0, 10)) })}</p>}
        </Modal.Body>
        <Modal.Footer className="shrink-0 flex-wrap">
          <Button variant="ghost" onPress={() => setUnlocking(null)}>{t("acct.keepLocked")}</Button>
          <Button variant="danger" onPress={() => { deletePaperwork(unlocking.id); toast.success(t("acct.unlocked", { period: unlocking.label })); setUnlocking(null); }}>{t("acct.unlockConfirm", { period: unlocking.label })}</Button>
        </Modal.Footer>
      </Modal.Dialog>}
    </Modal.Container></Modal.Backdrop></Modal>
  </div>;
}
