"use client";

import { ArrowCounterClockwise, ArrowSquareOut, Check, CheckSquareOffset, Lightning, LinkSimple, ListChecks, Notebook, PencilSimple, Plus, ReceiptText, ShareNetwork, Tray, Wallet, X } from "@/components/icons";
import { Modal } from "@heroui/react/modal";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Textarea } from "@/components/ui/primitives";
import { ExpenseDialog } from "@/features/expenses/ExpensesView";
import { APPLE_THEME } from "@/features/jobs/ui";
import { captureEntry, captureNote } from "@/lib/capture-link";
import { isExpenseCategory, parseExpense } from "@/lib/expense-capture";
import type { Expense } from "@/lib/expenses";
import { dayKey } from "@/lib/dates";
import { formatRelativeTime } from "@/lib/format";
import type { MessageKey } from "@/lib/locales/en";
import { useLocale, useT } from "@/lib/i18n";
import { openInboxItems, type InboxItem, type InboxSource } from "@/lib/inbox";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";

const TARGET_LABEL: Record<NonNullable<InboxItem["targetType"]>, MessageKey> = {
  task: "inbox.target.task",
  note: "inbox.target.note",
  expense: "inbox.target.expense",
  meeting: "inbox.target.meeting",
  contact: "inbox.target.contact",
  document: "inbox.target.document",
};

const SOURCE_META: Record<InboxSource, { icon: ReactNode; color: string }> = {
  manual: { icon: <PencilSimple weight="duotone" />, color: "#0a84ff" },
  capture: { icon: <Lightning weight="duotone" />, color: "#ff9f0a" },
  share: { icon: <ShareNetwork weight="duotone" />, color: "#30d158" },
  scan: { icon: <ReceiptText weight="duotone" />, color: "#bf5af2" },
};

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function normalizeInboxUrl(value: string) {
  const raw = value.trim();
  return raw ? (/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`) : "";
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: "accent" | "success" }) {
  return (
    <div className="rounded-2xl border border-hairline bg-fill/55 px-3 py-3">
      <p className={cn("text-[22px] leading-none font-semibold tracking-[-0.035em]", tone === "accent" ? "text-accent-text" : tone === "success" ? "text-success" : "text-fg")}>{value}</p>
      <p className="mt-1.5 text-[11px] font-medium text-fg-subtle">{label}</p>
    </div>
  );
}

function InboxRow({ item, onTask, onNote, onExpense, onArchive }: { item: InboxItem; onTask: () => void; onNote: () => void; onExpense: () => void; onArchive: () => void }) {
  const t = useT();
  const locale = useLocale();
  const source = SOURCE_META[item.source];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.text);
  const [draftUrl, setDraftUrl] = useState(item.url ?? "");
  const [urlTouched, setUrlTouched] = useState(false);

  const startEdit = () => {
    setDraft(item.text);
    setDraftUrl(item.url ?? "");
    setUrlTouched(false);
    setEditing(true);
  };

  const saveEdit = () => {
    if (!useStore.getState().updateInboxItem(item.id, { text: draft, ...(urlTouched ? { url: normalizeInboxUrl(draftUrl) } : {}) })) {
      toast.error(t("inbox.captureError"));
      return;
    }
    setEditing(false);
    toast.success(t("inbox.updated"));
  };

  const editKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      saveEdit();
    }
    if (event.key === "Escape") setEditing(false);
  };
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -12, height: 0, marginTop: 0, marginBottom: 0 }} transition={spring.gentle} className="inbox-item overflow-hidden">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span aria-hidden className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px]" style={{ color: source.color, background: `color-mix(in oklab, ${source.color} 14%, transparent)` }}>
          {source.icon}
        </span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex flex-col gap-2.5">
              <Textarea
                rows={3}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                aria-label={t("inbox.editText")}
                className="text-[15px]"
                autoFocus
                onKeyDown={editKeyDown}
              />
              <Input value={draftUrl} onChange={(event) => { setDraftUrl(event.target.value); setUrlTouched(true); }} type="text" inputMode="url" aria-label={t("inbox.editUrl")} placeholder={t("inbox.urlPlaceholder")} className="h-9" onKeyDown={editKeyDown} />
              <div className="flex gap-1.5">
                <Button size="sm" variant="primary" onClick={saveEdit} disabled={!draft.trim()}><Check />{t("common.save")}</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}><X />{t("common.cancel")}</Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[15px] leading-snug font-medium wrap-anywhere whitespace-pre-line text-fg">{item.text}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
                <span>{t(`inbox.source.${item.source}`)}</span>
                <span aria-hidden>·</span>
                <span>{formatRelativeTime(locale, item.createdAt)}</span>
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer noopener" className="inline-flex max-w-full items-center gap-1 rounded-full bg-fill px-1.5 py-0.5 font-medium text-fg-muted transition-colors hover:text-accent-text [&_svg]:size-3">
                    <LinkSimple /><span className="max-w-40 truncate">{hostOf(item.url)}</span>
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {!editing && (
        <div className="inbox-item-actions flex flex-wrap shrink-0 items-center gap-1.5 max-sm:w-full max-sm:justify-start max-sm:pl-12">
          <Button size="sm" variant="glass" aria-label={t("inbox.toTask")} onClick={onTask}><CheckSquareOffset /><span className="max-sm:hidden">{t("inbox.toTask")}</span></Button>
          <Button size="sm" variant="glass" aria-label={t("inbox.toNote")} onClick={onNote}><Notebook /><span className="max-sm:hidden">{t("inbox.toNote")}</span></Button>
          <Button size="sm" variant="glass" aria-label={t("inbox.toExpense")} onClick={onExpense}><Wallet /><span className="max-sm:hidden">{t("inbox.toExpense")}</span></Button>
          <Button size="icon-sm" variant="ghost" aria-label={t("common.edit")} title={t("common.edit")} onClick={startEdit}><PencilSimple /></Button>
          <Button size="icon-sm" variant="ghost" aria-label={t("inbox.archive")} title={t("inbox.archive")} onClick={onArchive}><Tray /></Button>
        </div>
      )}
    </motion.li>
  );
}

function ProcessedRow({ item, onOpen, onReopen }: { item: InboxItem; onOpen: () => void; onReopen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const targetKey = item.targetType ? TARGET_LABEL[item.targetType] : "inbox.archived";
  return (
    <li className="flex items-center gap-3 px-1 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg">{item.text.replace(/\s*\n\s*/g, " ")}</p>
        <p className="mt-0.5 text-xs text-fg-subtle">{t(targetKey)} · {formatRelativeTime(locale, item.updatedAt)}</p>
      </div>
      {item.status === "filed" && <Button size="icon-sm" variant="ghost" aria-label={t("common.open")} title={t("common.open")} onClick={onOpen}><ArrowSquareOut /></Button>}
      <Button size="icon-sm" variant="ghost" aria-label={t("inbox.reopen")} title={t("inbox.reopen")} onClick={onReopen}><ArrowCounterClockwise /></Button>
    </li>
  );
}

/** `/inbox`: a deliberate triage queue for anything captured before it becomes work. */
export function InboxView() {
  const t = useT();
  const router = useRouter();
  const inbox = useStore((s) => s.inbox);
  const projects = useStore((s) => s.projects);
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [expenseFiling, setExpenseFiling] = useState<{ item: InboxItem; prefill: Partial<Expense> }>();
  const openItems = useMemo(() => openInboxItems(inbox), [inbox]);
  const processed = useMemo(() => inbox.filter((item) => item.status !== "open").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6), [inbox]);
  const filedCount = inbox.filter((item) => item.status === "filed").length;
  const archivedCount = inbox.filter((item) => item.status === "archived").length;

  const capture = (event: FormEvent) => {
    event.preventDefault();
    const normalizedUrl = normalizeInboxUrl(url);
    const item = useStore.getState().addInboxItem({ text, url: normalizedUrl || undefined, source: "manual" });
    if (!item) {
      toast.error(t("inbox.captureError"));
      return;
    }
    setText("");
    setUrl("");
    toast.success(t("inbox.captured"), { description: item.text });
  };

  const fileAsTask = (item: InboxItem) => {
    const s = useStore.getState();
    const entry = captureEntry(item.text, "task", dayKey(new Date(item.createdAt)), projects, item.url, null);
    if (entry.kind !== "task") return;
    const task = s.addTask(entry.task);
    if (!s.fileInboxItem(item.id, "task", task.id)) {
      s.deleteTask(task.id);
      toast.error(t("inbox.fileError"));
      return;
    }
    toast.success(t("inbox.filedTask"), {
      description: task.title,
      action: { label: t("common.open"), onClick: () => useUI.getState().openTask(task.id) },
    });
  };

  const fileAsNote = (item: InboxItem) => {
    const s = useStore.getState();
    const note = s.addNote(captureNote(item.text, item.url));
    if (!s.fileInboxItem(item.id, "note", note.id)) {
      s.deleteNote(note.id);
      toast.error(t("inbox.fileError"));
      return;
    }
    toast.success(t("inbox.filedNote"), {
      description: note.title,
      action: {
        label: t("common.open"),
        onClick: () => {
          useUI.getState().openNote(note.id);
          router.push("/notes");
        },
      },
    });
  };

  const fileAsExpense = (item: InboxItem) => {
    const s = useStore.getState();
    const capturedOn = dayKey(new Date(item.createdAt));
    const parsed = parseExpense(item.text, capturedOn, s.budget.currency);
    const vendor = parsed?.title ?? item.text.replace(/\s*\n\s*/g, " ").slice(0, 200);
    const prefill: Partial<Expense> = {
      date: parsed?.due ?? capturedOn,
      currency: parsed?.currency ?? s.budget.currency,
      vendor,
      note: item.url,
    };
    if (parsed?.amountMinor) prefill.totalMinor = parsed.amountMinor;
    if (isExpenseCategory(parsed?.category)) prefill.category = parsed.category;
    setExpenseFiling({ item, prefill });
  };

  const expenseSaved = (expense: Expense) => {
    const filing = expenseFiling;
    if (!filing) return;
    const s = useStore.getState();
    if (!s.fileInboxItem(filing.item.id, "expense", expense.id)) {
      s.deleteExpense(expense.id);
      toast.error(t("inbox.fileError"));
      return;
    }
    toast.success(t("inbox.filedExpense"), {
      description: expense.vendor || expense.note,
      action: { label: t("common.open"), onClick: () => router.push("/expenses") },
    });
  };

  const archive = (item: InboxItem) => {
    if (!useStore.getState().archiveInboxItem(item.id)) return;
    toast(t("inbox.archiveDone"), {
      description: item.text.replace(/\s*\n\s*/g, " "),
      action: { label: t("common.undo"), onClick: () => useStore.getState().reopenInboxItem(item.id) },
    });
  };

  const openTarget = (item: InboxItem) => {
    const s = useStore.getState();
    if (item.targetType === "task" && item.targetId && s.tasks.some((task) => task.id === item.targetId)) {
      useUI.getState().openTask(item.targetId);
      return;
    }
    if (item.targetType === "note" && item.targetId && s.notes.some((note) => note.id === item.targetId)) {
      useUI.getState().openNote(item.targetId);
      router.push("/notes");
      return;
    }
    if (item.targetType === "expense" && item.targetId && s.expenses.some((expense) => expense.id === item.targetId)) {
      router.push("/expenses");
      return;
    }
    toast.error(t("inbox.targetMissing"));
  };

  return (
    <Page title={t("inbox.title")} subtitle={t("inbox.subtitle")}>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card strong data-testid="inbox-capture" className="inbox-composer">
            <CardHeader icon={<Plus />} title={t("inbox.captureTitle")} />
            <p className="-mt-1 mb-4 text-sm text-fg-muted">{t("inbox.captureHint")}</p>
            <form onSubmit={capture} className="flex flex-col gap-3">
              <Textarea
                rows={3}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={t("inbox.textPlaceholder")}
                aria-label={t("inbox.textPlaceholder")}
                className="inbox-capture-input text-[15px]"
                onKeyDown={(event) => {
                  if (!event.nativeEvent.isComposing && event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input value={url} onChange={(event) => setUrl(event.target.value)} type="text" inputMode="url" placeholder={t("inbox.urlPlaceholder")} aria-label={t("inbox.urlPlaceholder")} className="h-10 flex-1" />
                <Button type="submit" variant="primary" disabled={!text.trim()} className="sm:w-auto"><Plus weight="bold" />{t("inbox.captureAction")}</Button>
              </div>
              <p className="text-xs text-fg-subtle">{t("inbox.captureFootnote")}</p>
            </form>
          </Card>

          <Card data-testid="inbox-queue" className="inbox-queue-card">
            <CardHeader icon={<ListChecks />} title={t("inbox.queueTitle")} action={<Badge className="bg-accent/12 text-accent-text">{t("inbox.openCount", { count: openItems.length })}</Badge>} />
            {openItems.length === 0 ? (
              <EmptyState icon={<Tray weight="duotone" />} title={t("inbox.emptyTitle")} hint={t("inbox.emptyHint")} />
            ) : (
              <ul className="inbox-list" data-testid="inbox-list">
                <AnimatePresence initial={false}>
                  {openItems.map((item) => (
                    <InboxRow key={item.id} item={item} onTask={() => fileAsTask(item)} onNote={() => fileAsNote(item)} onExpense={() => fileAsExpense(item)} onArchive={() => archive(item)} />
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          <Card strong data-testid="inbox-overview" className="inbox-overview">
            <CardHeader icon={<Tray />} title={t("inbox.overviewTitle")} />
            <div className="grid grid-cols-3 gap-2">
              <Metric label={t("inbox.metricOpen")} value={openItems.length} tone="accent" />
              <Metric label={t("inbox.metricFiled")} value={filedCount} tone="success" />
              <Metric label={t("inbox.metricArchived")} value={archivedCount} />
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-fg-muted">{t("inbox.overviewHint")}</p>
          </Card>

          <Card data-testid="inbox-processed">
            <CardHeader icon={<ArrowCounterClockwise />} title={t("inbox.processedTitle")} />
            {processed.length === 0 ? (
              <p className="py-3 text-sm text-fg-subtle">{t("inbox.processedEmpty")}</p>
            ) : (
              <ul className="divide-y divide-hairline/70">
                {processed.map((item) => (
                  <ProcessedRow key={item.id} item={item} onOpen={() => openTarget(item)} onReopen={() => useStore.getState().reopenInboxItem(item.id)} />
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
      {expenseFiling && (
        <Modal isOpen onOpenChange={(open) => { if (!open) setExpenseFiling(undefined); }}>
          <Modal.Backdrop className={APPLE_THEME}><Modal.Container><ExpenseDialog prefill={expenseFiling.prefill} onClose={() => setExpenseFiling(undefined)} onSaved={expenseSaved} /></Modal.Container></Modal.Backdrop>
        </Modal>
      )}
    </Page>
  );
}
