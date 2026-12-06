"use client";

import { Modal } from "@heroui/react/modal";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { AppWindow, ArrowCounterClockwise, ArrowSquareOut, Check, Copy, Lightning, Microphone, Plus, ReceiptText, ShareNetwork } from "@/components/icons";
import { CaptureForm } from "@/components/shell/QuickCapture";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Badge, Button, Card, CardHeader } from "@/components/ui/primitives";
import { APPLE_THEME } from "@/features/jobs/ui";
import { ExpenseDialog } from "@/features/expenses/ExpensesView";
import { useReceiptScan } from "@/features/expenses/useReceiptScan";
import type { Expense } from "@/lib/expenses";
import { captureLinkTemplate, readCaptureLink, type CaptureKind } from "@/lib/capture-link";
import { formatDue } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { cn, writeClipboard } from "@/lib/utils";

interface Saved {
  kind: CaptureKind;
  id: string;
  fromLink: boolean;
}

function Tile({ color, children }: { color: string; children: ReactNode }) {
  return <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-5" style={{ color, background: `color-mix(in oklab, ${color} 16%, transparent)` }}>{children}</span>;
}


function inboxUrlHost(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function InboxSavedCard({ saved, onAnother }: { saved: Saved; onAnother: () => void }) {
  const t = useT();
  const item = useStore((s) => s.inbox.find((x) => x.id === saved.id));
  if (!item) return null;
  const undo = () => {
    useStore.getState().deleteInboxItem(item.id);
    toast(t("capture.removed"));
    onAnother();
  };
  return (
    <Card strong data-testid="capture-saved" className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-success/15 blur-3xl" />
      <div className="relative flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} className="grid size-11 place-items-center rounded-full bg-success text-white shadow-[0_8px_24px_-8px_var(--color-success)]">
            <Check weight="bold" className="size-5" />
          </motion.span>
          <div>
            <p role="status" className="text-sm font-semibold text-fg">{t("capture.inboxSaved")}</p>
            <p className="text-xs text-fg-muted">{t(saved.fromLink ? "capture.savedFrom" : "capture.savedHere")}</p>
          </div>
        </div>
        <div>
          <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.03em] wrap-anywhere whitespace-pre-line text-fg sm:text-2xl">{item.text}</h2>
          <div className="mt-3 flex flex-wrap gap-1.5" data-testid="capture-chips">
            <Badge className="bg-accent/12 text-accent-text">{t("inbox.title")}</Badge>
            {item.url && <Badge className="bg-accent/12 text-accent-text">{inboxUrlHost(item.url)}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onAnother}><Plus weight="bold" />{t("capture.another")}</Button>
          <ShellLink href="/inbox" className="workspace-button inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-medium [&_svg]:size-[1.15em]">
            <ArrowSquareOut />{t("common.open")}
          </ShellLink>
          <Button variant="ghost" onClick={undo}><ArrowCounterClockwise />{t("common.undo")}</Button>
        </div>
      </div>
    </Card>
  );
}

function SavedCard({ saved, onAnother }: { saved: Saved; onAnother: () => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const task = useStore((s) => (saved.kind === "task" ? s.tasks.find((x) => x.id === saved.id) : undefined));
  const note = useStore((s) => (saved.kind === "note" ? s.notes.find((x) => x.id === saved.id) : undefined));
  const project = useStore((s) => s.projects.find((p) => p.id === task?.projectId));
  const item = task ?? note;
  if (!item) return null;
  const chips: string[] = task
    ? [
        task.due && formatDue(locale, task.due, today),
        task.time,
        task.priority > 0 && t(`priority.${task.priority}`),
        project?.name,
        task.recurrence && task.recurrence !== "none" && t(`recurrence.${task.recurrence}`),
      ].filter((x): x is string => !!x)
    : [...(note?.tags.map((tag) => `#${tag}`) ?? []), ...(note?.url ? [new URL(note.url).host] : [])];
  const undo = () => {
    if (task) useStore.getState().deleteTask(task.id);
    else if (note) useStore.getState().deleteNote(note.id);
    toast(t("capture.removed"));
    onAnother();
  };
  return (
    <Card strong data-testid="capture-saved" className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-success/15 blur-3xl" />
      <div className="relative flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <motion.span
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={spring.snappy}
            className="grid size-11 place-items-center rounded-full bg-success text-white shadow-[0_8px_24px_-8px_var(--color-success)]"
          >
            <Check weight="bold" className="size-5" />
          </motion.span>
          <div>
            <p role="status" className="text-sm font-semibold text-fg">{t(saved.kind === "task" ? "capture.taskSaved" : "capture.noteSaved")}</p>
            <p className="text-xs text-fg-muted">{t(saved.fromLink ? "capture.savedFrom" : "capture.savedHere")}</p>
          </div>
        </div>
        <div>
          <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.03em] wrap-anywhere text-fg sm:text-2xl">{item.title}</h2>
          {note?.body && <p className="mt-2 line-clamp-3 text-sm whitespace-pre-line text-fg-muted">{note.body}</p>}
          {chips.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5" data-testid="capture-chips">
              {chips.map((chip, i) => (
                <motion.span key={chip} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.06 * i }}>
                  <Badge className="bg-accent/12 text-accent-text">{chip}</Badge>
                </motion.span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onAnother}><Plus weight="bold" />{t("capture.another")}</Button>
          {task ? (
            <Button onClick={() => useUI.getState().openTask(task.id)}><ArrowSquareOut />{t("common.open")}</Button>
          ) : (
            <ShellLink href="/notes" onClick={() => useUI.getState().openNote(saved.id)} className="workspace-button inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-medium [&_svg]:size-[1.15em]">
              <ArrowSquareOut />{t("common.open")}
            </ShellLink>
          )}
          <Button variant="ghost" onClick={undo}><ArrowCounterClockwise />{t("common.undo")}</Button>
        </div>
      </div>
    </Card>
  );
}

function Anywhere({ origin }: { origin: string }) {
  const t = useT();
  const link = captureLinkTemplate(origin);
  const copy = async () => {
    if (await writeClipboard(link)) toast.success(t("capture.linkCopied"));
  };
  return (
    <Card data-testid="capture-anywhere">
      <CardHeader icon={<Lightning />} title={t("capture.anywhere")} />
      <p className="-mt-1 mb-4 text-sm text-fg-muted">{t("capture.anywhereHint")}</p>
      <div className="flex flex-col divide-y divide-hairline">
        <section className="flex gap-3 pb-4">
          <Tile color="#bf5af2"><Microphone weight="duotone" /></Tile>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-fg">{t("capture.siri")}</h3>
            <p className="mt-0.5 text-[13px] text-fg-muted">{t("capture.siriHint")}</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-hairline bg-fill/70 py-1.5 pr-1.5 pl-3">
              <code data-testid="capture-link" className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg">{link}</code>
              <Button size="sm" onClick={copy}><Copy />{t("capture.copyLink")}</Button>
            </div>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px] text-fg-muted marker:text-fg-subtle">
              <li>{t("capture.siriStep1")}</li>
              <li>{t("capture.siriStep2")}</li>
              <li>{t("capture.siriStep3")}</li>
            </ol>
            <p className="mt-2 text-xs text-fg-subtle">{t("capture.siriSafari")}</p>
            <a href={`/capture?text=${encodeURIComponent(t("capture.example"))}`} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">
              {t("capture.try")}: “{t("capture.example")}”
            </a>
          </div>
        </section>
        <section className="flex gap-3 py-4">
          <Tile color="#30d158"><ShareNetwork weight="duotone" /></Tile>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-fg">{t("capture.share")}</h3>
            <p className="mt-0.5 text-[13px] text-fg-muted">{t("capture.shareHint")}</p>
          </div>
        </section>
        <section className="flex gap-3 pt-4">
          <Tile color="#0a84ff"><AppWindow weight="duotone" /></Tile>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-fg">{t("capture.icon")}</h3>
            <p className="mt-0.5 text-[13px] text-fg-muted">{t("capture.iconHint")}</p>
          </div>
        </section>
      </div>
    </Card>
  );
}

/** Drop or pick a receipt photo/PDF: reads it on-device and opens it as an expense for confirmation. */
function ReceiptZone({ onPrefill }: { onPrefill: (p: Partial<Expense>) => void }) {
  const t = useT();
  const { scan, progress } = useReceiptScan();
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = async (file: File | undefined | null) => {
    if (!file || progress !== null) return;
    const found = await scan(file);
    if (found) onPrefill(found);
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void pick(e.dataTransfer.files?.[0]); };
  return (
    <div data-testid="receipt-zone">
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <motion.button type="button" whileTap={{ scale: 0.98 }} transition={spring.snappy} disabled={progress !== null}
        onClick={() => fileRef.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={cn("flex w-full items-center gap-3 rounded-2xl border border-dashed px-4 py-3.5 text-left transition-colors disabled:opacity-70", over ? "border-accent bg-accent/8" : "border-hairline bg-fill/40 hover:bg-fill/70")}>
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl text-accent bg-accent/12 [&_svg]:size-5"><ReceiptText weight="duotone" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-fg">{progress === null ? t("capture.receipt") : `${t("exp.ocr.scanning")} ${Math.round(progress * 100)}%`}</span>
          <span className="mt-0.5 block text-[13px] text-fg-muted">{t("capture.receiptHint")}</span>
        </span>
        {progress !== null && (
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-fill" aria-hidden>
            <motion.span className="block h-full rounded-full bg-accent" animate={{ width: `${Math.max(4, progress * 100)}%` }} transition={spring.gentle} />
          </span>
        )}
      </motion.button>
    </div>
  );
}

/** `/capture`: saves a Shortcuts or Siri link at once, opens a share or the app-icon shortcut in the editor. */
export function CaptureView() {
  const t = useT();
  const params = useSearchParams();
  const [link] = useState(() => readCaptureLink(new URLSearchParams(params.toString())));
  const [saved, setSaved] = useState<Saved | null>(null);
  const [round, setRound] = useState(0);
  const [origin, setOrigin] = useState("");
  const [prefill, setPrefill] = useState<Partial<Expense> | undefined>();
  const [autoFailed, setAutoFailed] = useState(false);
  const handled = useRef(false);
  const { scan } = useReceiptScan();

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    setOrigin(window.location.origin);
    useUI.getState().setCaptureKind(link.kind);
    // A receipt shared from the OS share sheet lands in the SW's "pos-share"
    // cache; pick it up once and hand it to the on-device scan.
    if (params.get("receipt") === "shared") {
      window.history.replaceState(null, "", "/capture");
      void (async () => {
        const res = await fetch("/__shared-receipt").catch(() => undefined);
        if (!res?.ok) { toast.error(t("exp.captureFail")); return; }
        const name = decodeURIComponent(res.headers.get("x-receipt-name") ?? "");
        const file = new File([await res.blob()], name || "receipt", { type: res.headers.get("content-type") ?? "image/webp" });
        const found = await scan(file);
        if (found) setPrefill(found);
        void (await caches.open("pos-share")).delete("/__shared-receipt");
      })();
      return;
    }
    if (link.auto) {
      const item = useStore.getState().addInboxItem({ text: link.text, url: link.url, source: "capture" });
      if (item) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- saving into the outside store must run once, after hydration
        setSaved({ kind: "inbox", id: item.id, fromLink: true });
        // Reloading or reopening the page must not save the capture a second time.
        window.history.replaceState(null, "", "/capture");
      } else {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- a rejected automatic save must fall back to the editable draft
        setAutoFailed(true);
        toast.error(t("inbox.captureError"));
      }
    }
  }, [link, params, scan, t]);

  const another = () => {
    setSaved(null);
    setRound((r) => r + 1);
  };

  return (
    <Page title={t("capture.pageTitle")} subtitle={t("capture.pageSubtitle")}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <AnimatePresence mode="wait" initial={false}>
          {saved ? (
            <motion.div key={`saved-${saved.id}`} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={spring.gentle}>
              {saved.kind === "inbox" ? <InboxSavedCard saved={saved} onAnother={another} /> : <SavedCard saved={saved} onAnother={another} />}
            </motion.div>
          ) : (
            <motion.div key={`editor-${round}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring.gentle}>
              <Card strong data-testid="capture-editor">
                <CardHeader icon={<Plus />} title={t("capture.title")} />
                <p className="-mt-1 mb-4 text-sm text-fg-muted">{t("capture.description")}</p>
                {origin && (
                  <CaptureForm
                    key={autoFailed ? "auto-failed" : "initial"}
                    initialText={round === 0 && (!link.auto || autoFailed) ? link.text : ""}
                    url={round === 0 && (!link.auto || autoFailed) ? link.url : undefined}
                    onSaved={(s) => setSaved({ ...s, fromLink: false })}
                  />
                )}
                <div className="my-4 border-t border-hairline" />
                <ReceiptZone onPrefill={setPrefill} />
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
        {origin && <Anywhere origin={origin} />}
      </div>
      {prefill && (
        <Modal isOpen onOpenChange={(open) => { if (!open) setPrefill(undefined); }}>
          <Modal.Backdrop className={APPLE_THEME}><Modal.Container><ExpenseDialog prefill={prefill} onClose={() => setPrefill(undefined)} /></Modal.Container></Modal.Backdrop>
        </Modal>
      )}
    </Page>
  );
}
