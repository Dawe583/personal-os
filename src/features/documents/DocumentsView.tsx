"use client";

import { CalendarClock, Car, FileSignature, FileText, Hourglass, IdCard, MagnifyingGlass, Plus, Repeat, ShieldCheck, Trash, Bank } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, Field, Input, ProgressRing, Select, Stagger, Textarea } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { openAttachment, putAttachment, removeAttachment } from "@/lib/attachments";
import { addMonthsClamped, diffDays } from "@/lib/dates";
import { daysLeft, docStatus, expiryMonths, MAX_DOC_FILE_BYTES, MAX_DOC_FILES, needsAttention, NOTICES, renewedExpiry, RENEW_MONTHS, yearlyCost, type DocStatus } from "@/lib/documents";
import { formatDayMonth, formatMonthShort, formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { DOC_KINDS, type DayKey, type Doc, type DocFile, type DocKind, type ID } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<DocKind, ReactNode> = { contract: <FileSignature />, insurance: <ShieldCheck />, vehicle: <Car />, tax: <Bank />, id: <IdCard />, other: <FileText /> };
const KIND_HUE: Record<DocKind, number> = { contract: 262, insurance: 205, vehicle: 32, tax: 150, id: 340, other: 220 };
const STATUS_COLOR: Record<DocStatus, string> = { expired: "var(--danger)", soon: "var(--warning)", ok: "var(--success)", none: "var(--fg-subtle)" };
const STATUS_INK: Record<DocStatus, string> = { expired: "var(--danger-ink)", soon: "var(--warning-ink)", ok: "var(--success-ink)", none: "var(--fg-muted)" };
const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN", "CHF"];
const MONTHS = 12;
const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

function useCountdown() {
  const t = useT();
  return (doc: Doc, today: DayKey): string => {
    const left = daysLeft(doc, today);
    if (left === undefined) return t("docs.noExpiry");
    if (left < -1) return t("docs.expiredAgo", { count: String(-left) });
    if (left === -1) return t("docs.expired1");
    if (left === 0) return t("docs.today");
    if (left === 1) return t("docs.tomorrow");
    return t("docs.inDays", { count: String(left) });
  };
}

function useEveryLabel() {
  const t = useT();
  return (months?: number) =>
    !months ? t("docs.never") : months === 1 ? t("docs.month1") : months === 12 ? t("docs.year1") : months % 12 === 0 ? t("docs.years", { count: String(months / 12) }) : t("docs.months", { count: String(months) });
}

/** A field's draft that follows the saved value when it changes elsewhere and saves on blur. */
function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }
  return [draft, setDraft] as const;
}

function KindBadge({ kind, size = 40 }: { kind: DocKind; size?: number }) {
  const hue = KIND_HUE[kind];
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-xl text-white shadow-sm [&_svg]:size-[45%]" style={{ width: size, height: size, background: `linear-gradient(140deg, hsl(${hue} 75% 60%), hsl(${(hue + 40) % 360} 65% 42%))` }}>
      {KIND_ICON[kind]}
    </span>
  );
}

function StatusPill({ status }: { status: DocStatus }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color: STATUS_INK[status], background: `color-mix(in oklab, ${STATUS_COLOR[status]} 14%, transparent)` }}>
      <span className={cn("size-1.5 rounded-full", status === "expired" && "animate-pulse")} style={{ background: STATUS_COLOR[status] }} />
      {t(`docs.status.${status}`)}
    </span>
  );
}

/** How much of the current period has gone by, for documents that renew. */
function periodProgress(doc: Doc, today: DayKey): number | undefined {
  if (!doc.expires || !doc.every) return undefined;
  const start = addMonthsClamped(doc.expires, -doc.every);
  const total = Math.max(1, diffDays(doc.expires, start));
  return Math.min(1, Math.max(0, diffDays(today, start) / total));
}

function useRenew() {
  const t = useT();
  const locale = useLocale();
  return (doc: Doc, today: DayKey) => {
    const next = renewedExpiry(doc, today);
    if (!next) return;
    const { renewDoc, updateDoc } = useStore.getState();
    renewDoc(doc.id, today);
    toast.success(t("docs.renewed", { title: doc.title, date: formatShortDay(locale, next) }), { action: { label: t("common.undo"), onClick: () => updateDoc(doc.id, { expires: doc.expires }) } });
  };
}

function Overview({ today }: { today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const docs = useStore((s) => s.documents);
  const countdown = useCountdown();
  const dated = docs.filter((d) => d.expires);
  const attention = needsAttention(docs, today);
  const inOrder = dated.length ? (dated.length - attention.length) / dated.length : 1;
  const next = dated.filter((d) => d.expires! >= today).sort((a, b) => a.expires!.localeCompare(b.expires!))[0];
  const left = next ? daysLeft(next, today)! : undefined;
  const costs = Object.entries(yearlyCost(docs)).sort((a, b) => b[1] - a[1]);
  const ringColor = inOrder >= 0.85 ? "var(--success)" : inOrder >= 0.6 ? "var(--warning)" : "var(--danger)";

  return (
    <Stagger className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4" data-testid="docs-overview">
      <Card className="col-span-2 flex cursor-pointer items-center gap-4 text-left transition-transform hover:-translate-y-0.5 md:col-span-1" role="button" tabIndex={0} onClick={() => scrollTo("docs-attention")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && scrollTo("docs-attention")}>
        <ProgressRing value={inOrder} size={76} stroke={7} color={ringColor} label={t("docs.inOrder")}>
          <span className="tabular text-sm font-semibold">{Math.round(inOrder * 100)}%</span>
        </ProgressRing>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("docs.inOrder")}</p>
          <p className="tabular text-2xl font-semibold tracking-tight"><AnimatedNumber value={dated.length - attention.length} /><span className="text-base text-fg-subtle"> / {dated.length}</span></p>
          <p className="truncate text-xs text-fg-subtle">{attention.length ? t("docs.toCheck", { count: String(attention.length) }) : t("docs.allClear")}</p>
        </div>
      </Card>
      <Card className="flex items-center gap-4 p-4 sm:p-5">
        <div className="glass-soft relative hidden size-[76px] shrink-0 place-items-center rounded-full text-accent-text md:grid">
          <motion.span animate={{ rotate: [0, 0, 180, 180] }} transition={{ duration: 4, repeat: Infinity, times: [0, 0.45, 0.55, 1] }}><Hourglass className="size-7" /></motion.span>
          {left !== undefined && left <= (next?.notice ?? 0) && <motion.span className="absolute inset-0 rounded-full border-2" style={{ borderColor: "var(--warning)" }} animate={{ scale: [1, 1.15, 1], opacity: [0.8, 0, 0.8] }} transition={{ duration: 2, repeat: Infinity }} />}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">{t("docs.nextDeadline")}</p>
          {next ? (
            <>
              <p className="mt-1 line-clamp-2 text-base leading-snug font-semibold tracking-tight wrap-anywhere sm:text-xl">{next.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-fg-subtle wrap-anywhere">{countdown(next, today)} · {formatDayMonth(locale, next.expires!)}</p>
            </>
          ) : (
            <p className="text-sm text-fg-subtle">{t("docs.noDeadlines")}</p>
          )}
        </div>
      </Card>
      <Card className="flex items-center gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-fg-muted">{t("docs.yearly")}</p>
          {costs.length ? (
            <>
              <p className="tabular mt-1 text-lg font-semibold tracking-tight wrap-anywhere sm:text-2xl">
                <AnimatedNumber value={Math.round(costs[0][1])} format={(n) => formatNumber(locale, n, { style: "currency", currency: costs[0][0], maximumFractionDigits: 0 })} />
              </p>
              <p className="truncate text-xs text-fg-subtle">{costs.slice(1).map(([c, n]) => formatNumber(locale, n, { style: "currency", currency: c, maximumFractionDigits: 0 })).join(" · ") || t("docs.all")}</p>
            </>
          ) : (
            <p className="text-sm text-fg-subtle">{t("docs.noCosts")}</p>
          )}
        </div>
        <div className="hidden h-16 shrink-0 items-end gap-1 xl:flex" aria-hidden>
          {DOC_KINDS.map((k, i) => {
            const n = docs.filter((d) => d.kind === k).length;
            const max = Math.max(1, ...DOC_KINDS.map((x) => docs.filter((d) => d.kind === x).length));
            return <motion.span key={k} className="w-2.5 rounded-full" style={{ background: `hsl(${KIND_HUE[k]} 70% 55%)`, opacity: n ? 1 : 0.2 }} initial={{ height: 2 }} animate={{ height: Math.max(3, (n / max) * 64) }} transition={{ type: "spring", stiffness: 140, damping: 18, delay: i * 0.04 }} />;
          })}
        </div>
      </Card>
    </Stagger>
  );
}

function Timeline({ today, selected, onSelect }: { today: DayKey; selected?: ID; onSelect: (id: ID) => void }) {
  const t = useT();
  const locale = useLocale();
  const docs = useStore((s) => s.documents);
  const months = expiryMonths(docs, today, MONTHS);
  return (
    <Card className="mt-4" data-testid="docs-timeline">
      <CardHeader title={t("docs.timeline")} icon={<CalendarClock />} action={<span className="text-xs text-fg-subtle">{t("docs.timelineHint")}</span>} />
      <div className="-mx-1 overflow-x-auto pb-1">
        <div className="grid min-w-[640px] grid-cols-12 gap-1 px-1">
          {months.map(({ month, docs: inMonth }, i) => (
            <div key={month} className={cn("flex min-h-30 flex-col items-center justify-end gap-1.5 rounded-xl py-2", i === 0 ? "bg-fill" : "hover:bg-fill")}>
              <div className="flex flex-col-reverse items-center gap-1.5">
                {inMonth.map((d, j) => {
                  const status = docStatus(d, today);
                  return (
                    <motion.button
                      key={d.id}
                      type="button"
                      title={`${d.title} · ${formatDayMonth(locale, d.expires!)}`}
                      aria-label={`${d.title} · ${formatDayMonth(locale, d.expires!)}`}
                      onClick={() => onSelect(d.id)}
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      whileHover={{ scale: 1.35 }}
                      transition={{ type: "spring", stiffness: 260, damping: 18, delay: i * 0.03 + j * 0.05 }}
                      className={cn("grid size-7 place-items-center rounded-full text-white shadow-sm ring-offset-2 ring-offset-transparent focus-visible:ring-2 focus-visible:ring-accent [&_svg]:size-3.5", selected === d.id && "ring-2 ring-accent")}
                      style={{ background: status === "ok" ? `hsl(${KIND_HUE[d.kind]} 70% 52%)` : STATUS_COLOR[status] }}
                    >
                      {KIND_ICON[d.kind]}
                    </motion.button>
                  );
                })}
              </div>
              <span className={cn("text-[11px] capitalize", i === 0 ? "font-semibold text-accent-text" : "text-fg-subtle")}>{formatMonthShort(locale, month)}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Attention({ today, onSelect }: { today: DayKey; onSelect: (id: ID) => void }) {
  const t = useT();
  const docs = useStore((s) => s.documents);
  const countdown = useCountdown();
  const renew = useRenew();
  const due = needsAttention(docs, today);
  return (
    <Card id="docs-attention" data-testid="docs-attention">
      <CardHeader title={t("docs.attention")} icon={<Hourglass />} action={due.length ? <span className="tabular rounded-full bg-warning/15 px-2 py-0.5 text-xs" style={{ color: "var(--warning)" }}>{due.length}</span> : null} />
      {due.length === 0 ? (
        <EmptyState icon={<ShieldCheck />} title={t("docs.allClear")} hint={t("docs.allClearHint")} />
      ) : (
        <ul className="-mx-2 space-y-1">
          <AnimatePresence initial={false}>
            {due.map((d) => {
              const status = docStatus(d, today);
              const left = daysLeft(d, today)!;
              return (
                <motion.li key={d.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-fill">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onSelect(d.id)}>
                    <KindBadge kind={d.kind} size={42} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{d.title}</span>
                      <span className="block truncate text-xs" style={{ color: STATUS_COLOR[status] }}>{countdown(d, today)}</span>
                    </span>
                  </button>
                  <span className="tabular hidden text-right sm:block">
                    <span className="block text-lg font-semibold leading-none" style={{ color: STATUS_COLOR[status] }}>{Math.abs(left)}</span>
                    <span className="text-[10px] uppercase tracking-wide text-fg-subtle">{t("docs.days")}</span>
                  </span>
                  {d.every && <Button size="sm" variant="glass" onClick={() => renew(d, today)}><Repeat />{t("docs.renew")}</Button>}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}

function AddDoc({ onAdded }: { onAdded: (id: ID) => void }) {
  const t = useT();
  const addDoc = useStore((s) => s.addDoc);
  const everyLabel = useEveryLabel();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<DocKind>("contract");
  const [expires, setExpires] = useState("");
  const [every, setEvery] = useState<number | undefined>(12);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const d = addDoc({ title, kind, expires: expires || undefined, every });
    toast.success(t("docs.added", { title: d.title }));
    setTitle("");
    setExpires("");
    onAdded(d.id);
  };
  return (
    <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} onSubmit={submit} className="mb-3 space-y-2 overflow-hidden">
      <Field label={t("docs.title")}><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus /></Field>
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label={t("docs.kind")}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>{DOC_KINDS.map((k) => <option key={k} value={k}>{t(`docs.kind.${k}`)}</option>)}</Select>
        </Field>
        <Field label={t("docs.expires")}><CalendarPicker value={expires} onChange={setExpires} /></Field>
        <Field label={t("docs.every")}>
          <Select value={every ?? ""} onChange={(e) => setEvery(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">{everyLabel()}</option>
            {RENEW_MONTHS.map((m) => <option key={m} value={m}>{everyLabel(m)}</option>)}
          </Select>
        </Field>
      </div>
      <Button type="submit" variant="primary" className="w-full" disabled={!title.trim()}><Plus />{t("docs.add")}</Button>
    </motion.form>
  );
}

function DocList({ today, selected, onSelect }: { today: DayKey; selected?: ID; onSelect: (id: ID) => void }) {
  const t = useT();
  const locale = useLocale();
  const docs = useStore((s) => s.documents);
  const countdown = useCountdown();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<DocKind | "all">("all");
  const [adding, setAdding] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return docs
      .filter((d) => (kind === "all" || d.kind === kind) && (!q || [d.title, d.provider, d.number, d.notes].some((x) => x?.toLocaleLowerCase().includes(q))))
      .sort((a, b) => (a.expires ?? "9999").localeCompare(b.expires ?? "9999") || a.title.localeCompare(b.title));
  }, [docs, query, kind]);

  return (
    <Card data-testid="docs-list">
      <CardHeader title={t("docs.all")} icon={<FileText />} action={<Button size="sm" variant={adding ? "ghost" : "glass"} onClick={() => setAdding((v) => !v)} aria-expanded={adding}><Plus />{t("docs.add")}</Button>} />
      <AnimatePresence>{adding && <AddDoc onAdded={(id) => { setAdding(false); onSelect(id); }} />}</AnimatePresence>
      <div className="relative mb-2">
        <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("docs.search")} aria-label={t("docs.search")} className="pl-9" />
      </div>
      <div className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label={t("docs.kind")}>
        {(["all", ...DOC_KINDS] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("relative shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors", kind === k ? "text-accent-fg" : "text-fg-muted hover:bg-fill")}>
            {kind === k && <motion.span layoutId="docs-kind" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
            <span className="relative">{k === "all" ? t("docs.filterAll") : t(`docs.kind.${k}`)}</span>
          </button>
        ))}
      </div>
      {docs.length === 0 ? (
        <EmptyState icon={<FileText />} title={t("docs.empty")} hint={t("docs.emptyHint")} />
      ) : shown.length === 0 ? (
        <EmptyState icon={<MagnifyingGlass />} title={t("docs.noMatch")} />
      ) : (
        <ul className="-mx-2 space-y-0.5">
          <AnimatePresence initial={false}>
            {shown.map((d) => {
              const status = docStatus(d, today);
              const progress = periodProgress(d, today);
              return (
                <motion.li key={d.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <button type="button" onClick={() => onSelect(d.id)} aria-current={selected === d.id} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors", selected === d.id ? "bg-accent/10" : "hover:bg-fill")}>
                    <KindBadge kind={d.kind} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{d.title}</span>
                        <StatusPill status={status} />
                      </span>
                      <span className="block truncate text-xs text-fg-subtle">{[d.expires ? `${formatShortDay(locale, d.expires)} · ${countdown(d, today)}` : t("docs.noExpiry"), d.provider].filter(Boolean).join(" · ")}</span>
                      {progress !== undefined && (
                        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-fill">
                          <motion.span className="block h-full rounded-full" style={{ background: STATUS_COLOR[status] }} initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
                        </span>
                      )}
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}

function TextField({ label, value, onCommit, multiline, maxLength = 2000 }: { label: string; value: string; onCommit: (v: string) => void; multiline?: boolean; maxLength?: number }) {
  const [draft, setDraft] = useDraft(value);
  const commit = () => draft !== value && onCommit(draft);
  return (
    <Field label={label}>
      {multiline ? (
        <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} maxLength={maxLength} rows={3} />
      ) : (
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} maxLength={maxLength} />
      )}
    </Field>
  );
}

/** Scans attached to one document: attach several at once, open one, or drop one. */
function DocFiles({ doc }: { doc: Doc }) {
  const t = useT();
  const updateDoc = useStore((s) => s.updateDoc);
  const files = doc.files ?? [];
  const mb = String(MAX_DOC_FILE_BYTES / 1024 / 1024);

  const open = async (file: DocFile) => {
    // The key can outlive its bytes: a restored backup or cleared storage leaves nothing to open.
    if (!(await openAttachment(file))) toast.error(t("docs.files.missing", { name: file.name }));
  };

  const attach = async (picked: File[]) => {
    const room = MAX_DOC_FILES - files.length;
    if (room <= 0) return void toast.error(t("docs.files.full", { count: String(MAX_DOC_FILES) }));
    const added: DocFile[] = [];
    for (const f of picked.slice(0, room)) {
      if (f.size > MAX_DOC_FILE_BYTES) { toast.error(t("docs.files.tooBig", { name: f.name, size: mb })); continue; }
      added.push({ blobKey: await putAttachment(f), mime: f.type || "application/octet-stream", name: f.name });
    }
    if (picked.length > room) toast.error(t("docs.files.full", { count: String(MAX_DOC_FILES) }));
    // The picks were awaited, so read the files again rather than trusting the render this started in.
    const current = useStore.getState().documents.find((d) => d.id === doc.id)?.files ?? [];
    if (added.length) updateDoc(doc.id, { files: [...current, ...added] });
  };

  const remove = (file: DocFile) => {
    updateDoc(doc.id, { files: files.filter((f) => f.blobKey !== file.blobKey) });
    void removeAttachment(file.blobKey);
  };

  return (
    <Field label={t("docs.files")}>
      <div className="space-y-2" data-testid="docs-files">
        {files.length === 0 ? (
          <p className="text-sm text-fg-subtle">{t("docs.files.empty")}</p>
        ) : (
          <ul className="space-y-1">
            {files.map((f) => (
              <li key={f.blobKey} className="flex min-w-0 items-center gap-2">
                <FileText size={14} className="shrink-0 text-fg-subtle" />
                <button type="button" onClick={() => void open(f)} className="min-w-0 flex-1 truncate text-left text-sm underline" aria-label={`${t("docs.files.open")}: ${f.name}`}>{f.name}</button>
                <Button type="button" size="sm" variant="glass" onPress={() => remove(f)} aria-label={`${t("docs.files.remove")}: ${f.name}`}><Trash /></Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="glass" onPress={() => document.getElementById(`docs-file-input-${doc.id}`)?.click()}><Plus />{t("docs.files.add")}</Button>
          <input
            id={`docs-file-input-${doc.id}`}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])];
              e.target.value = "";
              void attach(picked);
            }}
          />
          <span className="text-xs text-fg-subtle">{t("docs.files.limit", { count: String(MAX_DOC_FILES), size: mb })}</span>
        </div>
      </div>
    </Field>
  );
}

function Detail({ doc, today, onDeleted }: { doc: Doc; today: DayKey; onDeleted: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { updateDoc, deleteDoc, restoreDoc } = useStore.getState();
  const budgetCurrency = useStore((s) => s.budget.currency);
  const countdown = useCountdown();
  const everyLabel = useEveryLabel();
  const renew = useRenew();
  const status = docStatus(doc, today);
  const progress = periodProgress(doc, today);
  const [amount, setAmount] = useDraft(doc.amount ? String(doc.amount) : "");
  const currency = doc.currency ?? (CURRENCIES.includes(budgetCurrency) ? budgetCurrency : "CZK");
  const commitAmount = () => {
    const n = Number(amount.replace(",", "."));
    updateDoc(doc.id, n > 0 ? { amount: n, currency } : { amount: undefined, currency: undefined });
  };
  const remove = () => {
    deleteDoc(doc.id);
    onDeleted();
    toast(t("docs.removed", { title: doc.title }), { action: { label: t("common.undo"), onClick: () => restoreDoc(doc) } });
  };

  return (
    <Card strong data-testid="docs-detail">
      <motion.div key={doc.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          {progress !== undefined ? (
            <ProgressRing value={1 - progress} size={68} stroke={5} color={STATUS_COLOR[status]} label={countdown(doc, today)}><KindBadge kind={doc.kind} size={44} /></ProgressRing>
          ) : (
            <KindBadge kind={doc.kind} size={56} />
          )}
          <div className="min-w-28 flex-1">
            <h2 className="truncate text-xl font-semibold tracking-tight">{doc.title}</h2>
            <p className="flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
              <StatusPill status={status} />
              <span>{doc.expires ? `${t("docs.until", { date: formatShortDay(locale, doc.expires) })} · ${countdown(doc, today)}` : t("docs.noExpiry")}</span>
            </p>
          </div>
          {doc.every && doc.expires && <Button variant="glass" onClick={() => renew(doc, today)}><Repeat />{t("docs.renew")}</Button>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("docs.title")} value={doc.title} onCommit={(v) => v.trim() && updateDoc(doc.id, { title: v })} maxLength={200} />
          <Field label={t("docs.kind")}>
            <Select value={doc.kind} onChange={(e) => updateDoc(doc.id, { kind: e.target.value as DocKind })}>{DOC_KINDS.map((k) => <option key={k} value={k}>{t(`docs.kind.${k}`)}</option>)}</Select>
          </Field>
          <Field label={t("docs.expires")}><CalendarPicker value={doc.expires ?? ""} onChange={(v) => updateDoc(doc.id, { expires: v || undefined })} /></Field>
          <Field label={t("docs.every")}>
            <Select value={doc.every ?? ""} onChange={(e) => updateDoc(doc.id, { every: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">{everyLabel()}</option>
              {[...new Set([...RENEW_MONTHS, ...(doc.every ? [doc.every] : [])])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{everyLabel(m)}</option>)}
            </Select>
          </Field>
          <Field label={t("docs.notice")}>
            <Select value={doc.notice} onChange={(e) => updateDoc(doc.id, { notice: Number(e.target.value) })}>
              {[...new Set([...NOTICES, doc.notice])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{t("docs.noticeDays", { count: String(n) })}</option>)}
            </Select>
          </Field>
          <TextField label={t("docs.provider")} value={doc.provider ?? ""} onCommit={(v) => updateDoc(doc.id, { provider: v })} />
          <TextField label={t("docs.number")} value={doc.number ?? ""} onCommit={(v) => updateDoc(doc.id, { number: v })} />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Field label={t("docs.amount")}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={commitAmount} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /></Field>
            <Field label={t("docs.currency")}>
              <Select value={currency} onChange={(e) => doc.amount && updateDoc(doc.id, { currency: e.target.value })} disabled={!doc.amount}>
                {[...new Set([...CURRENCIES, currency])].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
          </div>
        </div>
        <TextField label={t("docs.notes")} value={doc.notes ?? ""} onCommit={(v) => updateDoc(doc.id, { notes: v })} multiline />
        <DocFiles doc={doc} />
        <div className="flex justify-end">
          <Button variant="ghost" className="text-danger" onClick={remove}><Trash />{t("docs.delete")}</Button>
        </div>
      </motion.div>
    </Card>
  );
}

export function DocumentsView() {
  const t = useT();
  const today = useToday();
  const docs = useStore((s) => s.documents);
  const wanted = useSearchParams().get("id") ?? undefined;
  const [selectedId, setSelectedId] = useState<ID | undefined>(wanted);
  // Spotlight links to `/documents?id=…`; a new id picks that document even when the page is already open.
  const [seen, setSeen] = useState(wanted);
  if (wanted !== seen) {
    setSeen(wanted);
    if (wanted) setSelectedId(wanted);
  }
  const selected = docs.find((d) => d.id === selectedId) ?? needsAttention(docs, today)[0] ?? [...docs].sort((a, b) => (a.expires ?? "9999").localeCompare(b.expires ?? "9999"))[0];
  if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  const select = (id: ID) => {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => scrollTo("docs-detail"));
  };
  return (
    <Page title={t("nav.documents")} subtitle={t("docs.subtitle")}>
      <Overview today={today} />
      <Timeline today={today} selected={selected?.id} onSelect={select} />
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-6">
          <Attention today={today} onSelect={select} />
          <DocList today={today} selected={selected?.id} onSelect={select} />
        </div>
        <div id="docs-detail" className="lg:sticky lg:top-4 lg:self-start">
          {selected && <Detail key={selected.id} doc={selected} today={today} onDeleted={() => setSelectedId(undefined)} />}
        </div>
      </div>
    </Page>
  );
}
