"use client";

import { Checkbox } from "@heroui/react/checkbox";
import { ClientLink } from "@/features/clients/ClientLink";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FileSignature, FileText, Plus, Trash, Wallet, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, CheckCircleMark, EmptyState, Field, ProgressBar, Stagger, Stat } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { APPLE_THEME, AppleSelect, minor, useJobFormat } from "@/features/jobs/ui";
import { openAttachment, putAttachment, removeAttachment } from "@/lib/attachments";
import { dayKey } from "@/lib/dates";
import { formatDayMonth } from "@/lib/format";
import { CONTRACT_KINDS, CONTRACT_STATUSES, contractDeadlines, contractValue, OBLIGATION_EVERY, obligationDone, obligationsDue, RETAINER_EVERY, type Contract, type ContractFile, type ContractKind, type ContractObligation, type ContractStatus, type ObligationEvery, type RetainerEvery } from "@/lib/contracts";
import { useLocale, useT } from "@/lib/i18n";
import { useToday } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { spring } from "@/lib/motion";
import { cn, uid } from "@/lib/utils";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function ContractDialog({ contract, onClose }: { contract?: Contract; onClose: () => void }) {
  const t = useT();
  const people = useStore((s) => s.people);
  const currency0 = useStore((s) => s.budget.currency);
  const saveContract = useStore((s) => s.saveContract);
  const [title, setTitle] = useState(contract?.title ?? "");
  const [clientId, setClientId] = useState(contract?.clientId ?? "");
  const [kind, setKind] = useState<ContractKind>(contract?.kind ?? "work");
  const [status, setStatus] = useState<ContractStatus>(contract?.status ?? "draft");
  const [signedOn, setSignedOn] = useState(contract?.signedOn ?? "");
  const [startsOn, setStartsOn] = useState(contract?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(contract?.endsOn ?? "");
  const [autoRenew, setAutoRenew] = useState(contract?.autoRenew ?? false);
  const [noticeDays, setNoticeDays] = useState(contract?.noticeDays ? String(contract.noticeDays) : "");
  const [value, setValue] = useState(contract?.valueMinor !== undefined ? String(contract.valueMinor / 100) : "");
  const currency = contract?.currency ?? currency0;
  const [valueKind, setValueKind] = useState<"total" | "monthly">(contract?.valueKind ?? "total");
  const [every, setEvery] = useState<RetainerEvery | "">(contract?.retainer?.every ?? "");
  const [retainerAmount, setRetainerAmount] = useState(contract?.retainer ? String(contract.retainer.amountMinor / 100) : "");
  const [retainerStart, setRetainerStart] = useState(contract?.retainer?.startsOn ?? "");
  const [obligations, setObligations] = useState<ContractObligation[]>(contract?.obligations ?? []);
  const [file, setFile] = useState<ContractFile | undefined>(contract?.file);
  const [baseFileKey, setBaseFileKey] = useState(contract?.file?.blobKey);
  if (baseFileKey !== contract?.file?.blobKey) {
    setBaseFileKey(contract?.file?.blobKey);
    setFile(contract?.file);
  }
  const staged = useRef<string[]>([]);
  useEffect(() => () => { staged.current.forEach((key) => { if (key !== contract?.file?.blobKey) void removeAttachment(key); }); }, [contract?.file?.blobKey]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = saveContract({
      id: contract?.id,
      clientId: clientId || undefined,
      client: clientId ? people.find((p) => p.id === clientId)?.name : contract?.client,
      title: title.trim(),
      kind, status,
      signedOn: signedOn || undefined, startsOn: startsOn || undefined, endsOn: endsOn || undefined,
      autoRenew, noticeDays: noticeDays ? Number(noticeDays) : undefined,
      valueMinor: value.trim() ? minor(value) : undefined, currency, valueKind,
      retainer: every && (minor(retainerAmount) ?? 0) > 0 ? { every, amountMinor: minor(retainerAmount)!, startsOn: retainerStart || (startsOn ? undefined : dayKey()) } : undefined,
      file,
      obligations: obligations.map((o) => ({ ...o, title: o.title.trim() })).filter((o) => o.title),
      jobIds: contract?.jobIds ?? [], offerIds: contract?.offerIds ?? [], docIds: contract?.docIds ?? [],
    });
    if (!next) return;
    staged.current = staged.current.filter((key) => key !== file?.blobKey);
    if (contract?.file && contract.file.blobKey !== file?.blobKey) void removeAttachment(contract.file.blobKey);
    toast.success(t("ctr.saved"));
    onClose();
  };

  const pickFile = async (f: File | undefined) => {
    if (!f || f.size > MAX_FILE_BYTES) return;
    const blobKey = await putAttachment(f);
    staged.current.push(blobKey);
    setFile({ blobKey, mime: f.type || "application/octet-stream", name: f.name });
  };

  return (
    <Modal.Dialog>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" data-testid="contract-dialog">
        <Modal.CloseTrigger aria-label={t("common.close")} onPress={onClose} />
        <Modal.Header><Modal.Icon><FileSignature /></Modal.Icon><Modal.Heading>{contract ? t("ctr.edit") : t("ctr.add")}</Modal.Heading></Modal.Header>
        <Modal.Body className="space-y-4">
          <Field label={t("ctr.name")}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("ctr.name.ph")} required /></Field>
          <Field label={t("ctr.client")}><AppleSelect label={t("ctr.client")} hideLabel placeholder={t("ctr.client.ph")} value={clientId} onChange={setClientId} options={people.map((p) => ({ id: p.id, label: p.name }))} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("ctr.kind")}><AppleSelect label={t("ctr.kind")} hideLabel placeholder={t("ctr.kind.ph")} value={kind} onChange={(v) => setKind(v as ContractKind)} options={CONTRACT_KINDS.map((k) => ({ id: k, label: t(`ctr.kind.${k}`) }))} /></Field>
            <Field label={t("ctr.status")}><AppleSelect label={t("ctr.status")} hideLabel placeholder={t("ctr.status.ph")} value={status} onChange={(v) => setStatus(v as ContractStatus)} options={CONTRACT_STATUSES.map((s) => ({ id: s, label: t(`ctr.status.${s}`) }))} /></Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("ctr.signedOn")}><CalendarPicker value={signedOn} onChange={setSignedOn} /></Field>
            <Field label={t("ctr.startsOn")}><CalendarPicker value={startsOn} onChange={setStartsOn} /></Field>
            <Field label={t("ctr.endsOn")}><CalendarPicker value={endsOn} onChange={setEndsOn} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("ctr.value")}><Input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" /></Field>
            <Field label={t("ctr.valueKind")}><AppleSelect label={t("ctr.valueKind")} hideLabel placeholder={t("ctr.valueKind.ph")} value={valueKind} onChange={(v) => setValueKind(v as "total" | "monthly")} options={[{ id: "total", label: t("ctr.valueKind.total") }, { id: "monthly", label: t("ctr.valueKind.monthly") }]} /></Field>
          </div>
          <fieldset className="space-y-3 rounded-2xl border border-hairline p-3" data-testid="contract-retainer">
            <legend className="px-1 text-xs font-medium text-fg-muted">{t("ctr.retainer")}</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t("ctr.retainer.every")}><AppleSelect label={t("ctr.retainer.every")} hideLabel placeholder={t("ctr.retainer.none")} value={every} onChange={(v) => { setEvery(v as RetainerEvery | ""); if (v && !retainerAmount && valueKind === "monthly" && value) setRetainerAmount(value); }} options={[{ id: "", label: t("ctr.retainer.none") }, ...RETAINER_EVERY.map((r) => ({ id: r, label: t(`ctr.retainer.${r}`) }))]} /></Field>
              <Field label={t("ctr.retainer.amount")}><Input value={retainerAmount} onChange={(e) => setRetainerAmount(e.target.value)} inputMode="decimal" disabled={!every} /></Field>
              <Field label={t("ctr.retainer.from")}><CalendarPicker value={retainerStart || startsOn} onChange={setRetainerStart} /></Field>
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-4">
            <Checkbox isSelected={autoRenew} onChange={setAutoRenew}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><Label>{t("ctr.autoRenew")}</Label></Checkbox.Content></Checkbox>
            <Field label={t("ctr.noticeDays")} className="w-28"><Input value={noticeDays} onChange={(e) => setNoticeDays(e.target.value)} inputMode="numeric" /></Field>
          </div>
          <Field label={t("ctr.file")}>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="glass" onPress={() => document.getElementById("ctr-file-input")?.click()}><FileText />{file ? file.name : t("ctr.file.add")}</Button>
              <input id="ctr-file-input" type="file" className="hidden" onChange={(e) => void pickFile(e.target.files?.[0])} />
              {file && <Button type="button" size="sm" variant="glass" onPress={() => void openAttachment(file)}>{t("ctr.file.open")}</Button>}
              {file && <Button type="button" size="sm" variant="glass" onPress={() => setFile(undefined)} aria-label={t("ctr.file.remove")}><Trash /></Button>}
            </div>
          </Field>
          <Field label={t("ctr.obligations")}>
            <div className="flex flex-col gap-2">
              {obligations.map((o, i) => (
                <div key={o.id} className="flex flex-wrap items-center gap-2">
                  <div className="min-w-40 flex-1"><Input value={o.title} placeholder={t("ctr.obligation.ph")} onChange={(e) => setObligations(obligations.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} /></div>
                  <div className="w-32"><AppleSelect label={t("ctr.obligation.every")} hideLabel placeholder={t("ctr.obligation.every")} value={o.every ?? "once"} onChange={(v) => setObligations(obligations.map((x, j) => j === i ? { ...x, every: v as ObligationEvery } : x))} options={OBLIGATION_EVERY.map((ev) => ({ id: ev, label: t(`ctr.obligation.${ev}`) }))} /></div>
                  <div className="w-40"><CalendarPicker value={o.dueOn ?? ""} onChange={(d) => setObligations(obligations.map((x, j) => j === i ? { ...x, dueOn: d || undefined } : x))} /></div>
                  <Button type="button" size="sm" variant="glass" onPress={() => setObligations(obligations.filter((_, j) => j !== i))} aria-label={t("ctr.delete")}><Trash /></Button>
                </div>
              ))}
              <Button type="button" size="sm" variant="glass" onPress={() => setObligations([...obligations, { id: uid(), title: "", every: "once" }])}><Plus />{t("ctr.obligation.add")}</Button>
            </div>
          </Field>
        </Modal.Body>
        <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="glass" onPress={onClose}>{t("ctr.cancel")}</Button><Button type="submit" isDisabled={!title.trim()}>{t("ctr.save")}</Button></Modal.Footer>
      </form>
    </Modal.Dialog>
  );
}

const STATUS_TONE: Record<ContractStatus, string> = { draft: "var(--muted)", sent: "var(--accent)", signed: "color-mix(in oklab, var(--accent) 50%, var(--success))", active: "var(--success)", ended: "var(--muted)", terminated: "var(--danger)" };

export function ContractsView() {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const today = useToday();
  const contracts = useStore((s) => s.contracts);
  const people = useStore((s) => s.people);
  const jobs = useStore((s) => s.jobs);
  const offers = useStore((s) => s.offers);
  const deleteContract = useStore((s) => s.deleteContract);
  const restoreContract = useStore((s) => s.restoreContract);
  const saveContract = useStore((s) => s.saveContract);
  const [dialog, setDialog] = useState<Contract | "new" | null>(null);
  const [statusFilter, setStatusFilter] = useState<ContractStatus | "">("");
  const router = useRouter();
  const requestedContract = useSearchParams().get("contract");
  const closeDialog = () => {
    setDialog(null);
    if (requestedContract) router.replace("/contracts", { scroll: false });
  };
  const requested = requestedContract ? contracts.find((item) => item.id === requestedContract) : undefined;
  const activeDialog = dialog ?? requested ?? null;
  const byStatus = CONTRACT_STATUSES.map((st) => ({ st, count: contracts.filter((c) => c.status === st).length })).filter((x) => x.count > 0);
  const shown = statusFilter ? contracts.filter((c) => c.status === statusFilter) : contracts;
  const clientName = (c: Contract) => (c.clientId ? people.find((p) => p.id === c.clientId)?.name : undefined) || c.client || "—";
  const due = obligationsDue({ contracts, people }, today);

  const remove = (c: Contract) => {
    deleteContract(c.id);
    toast.success(t("ctr.deleted"), { action: { label: t("ctr.undo"), onClick: () => restoreContract(c) } });
  };

  const toggleObligation = (c: Contract, o: ContractObligation, done: boolean) => {
    // Unchecking removes only the latest completion, so past periods keep their history.
    const doneOn = done ? (o.doneOn ?? []).slice(0, -1) : [...(o.doneOn ?? []), today];
    saveContract({ ...c, obligations: c.obligations.map((x) => x.id === o.id ? { ...x, doneOn: doneOn.length ? doneOn : undefined } : x) });
  };

  const activeCount = contracts.filter((c) => c.status === "active").length;
  const monthlyByCurrency = contracts.filter((contract) => contract.status === "active").reduce<Record<string, number>>((sum, contract) => {
    const monthly = contractValue(contract);
    if (monthly !== undefined) sum[contract.currency ?? "CZK"] = (sum[contract.currency ?? "CZK"] ?? 0) + monthly;
    return sum;
  }, {});
  const monthlyCurrencies = Object.entries(monthlyByCurrency);
  const monthlyTotal = monthlyCurrencies.length === 1 ? fmt.money(monthlyCurrencies[0][1], monthlyCurrencies[0][0]) : monthlyCurrencies.length ? t("ctr.overview.mixed") : "—";

  return (
    <Page title={t("ctr.title")} subtitle={t("ctr.sub")} hideActionsOnMobile hideCaptureOnMobile mobileActions={<Button isIconOnly aria-label={t("ctr.add")} onPress={() => setDialog("new")}><Plus /></Button>} actions={<Button onPress={() => setDialog("new")}><Plus />{t("ctr.add")}</Button>}>
      {contracts.length > 0 && (
        <div className="compact-overview mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="contracts-overview">
          <Card className="p-3 sm:p-4"><Stat icon={<FileSignature weight="duotone" />} label={t("ctr.overview.contracts")} value={contracts.length} sub={t("ctr.overview.contractsSub")} wrapSub /></Card>
          <Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("ctr.calendar")} value={due.length} sub={due.length ? t("ctr.overview.nextDue", { date: formatDayMonth(locale, due[0].dueOn) }) : t("ctr.calendar.empty")} wrapSub /></Card>
          <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("ctr.overview.monthly")} value={monthlyTotal} sub={activeCount ? `${activeCount} × ${t("ctr.status.active").toLowerCase()}` : t("ctr.overview.noValue")} wrapSub /></Card>
        </div>
      )}
      <Stagger>
        <Card>
          <CardHeader title={t("ctr.calendar")} icon={<FileSignature size={18} />} />
          {due.length === 0 && <p className="text-sm text-fg-muted">{t("ctr.calendar.empty")}</p>}
          {due.map(({ contract, obligation, dueOn }) => (
            <div key={`${contract.id}:${obligation.id}`} className="flex items-center justify-between gap-2 border-b border-hairline py-2 last:border-0">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{obligation.title}</p>
                <p className="text-xs text-fg-muted">{contract.title} · {clientName(contract) === "—" ? "—" : <ClientLink name={clientName(contract)} />}</p>
              </div>
              <Badge color={dueOn <= today ? "var(--danger)" : "var(--accent)"}>{formatDayMonth(locale, dueOn)}</Badge>
            </div>
          ))}
        </Card>
        {contracts.length > 1 && (
          <Card data-testid="contract-status-summary">
            <CardHeader title={t("ctr.status")} icon={<FileSignature size={18} />} />
            <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-fill">
              {byStatus.map(({ st, count }) => (
                <motion.span key={st} className="h-full" style={{ background: STATUS_TONE[st] }} initial={false} animate={{ flexGrow: count, opacity: statusFilter && statusFilter !== st ? 0.3 : 1 }} transition={spring.gentle} />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t("ctr.status")}>
              {byStatus.map(({ st, count }) => {
                const active = statusFilter === st;
                return (
                  <motion.button key={st} type="button" aria-pressed={active} onClick={() => setStatusFilter(active ? "" : st)} whileTap={{ scale: 0.95 }} transition={spring.snappy}
                    className={cn("relative inline-flex items-center gap-1.5 rounded-full border border-hairline px-2.5 py-1 text-xs transition-colors", active ? "text-fg" : "text-fg-muted hover:text-fg")}>
                    {active && <motion.span layoutId="contract-status-pill" className="glass-pill absolute inset-0 rounded-full" transition={spring.indicator} />}
                    <span aria-hidden className="relative size-2 rounded-full" style={{ background: STATUS_TONE[st] }} />
                    <span className="relative font-medium">{t(`ctr.status.${st}`)}</span>
                    <span className="tabular relative">{count}</span>
                  </motion.button>
                );
              })}
            </div>
          </Card>
        )}
        {contracts.length === 0 && <EmptyState icon={<FileSignature size={28} />} title={t("ctr.empty.title")} hint={t("ctr.empty.sub")} action={<Button onPress={() => setDialog("new")}><Plus />{t("ctr.add")}</Button>} />}
        <AnimatePresence mode="popLayout" initial={false}>
        {shown.map((c) => {
          const deadlines = contractDeadlines(c, today);
          const monthly = contractValue(c);
          const linkedJobs = jobs.filter((j) => c.jobIds.includes(j.id));
          const linkedOffers = offers.filter((o) => c.offerIds.includes(o.id));
          return (
            <Card key={c.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15 } }} transition={spring.gentle} data-testid={`contract-${c.id}`}>
              <CardHeader
                title={<button type="button" className="text-left font-semibold" onClick={() => setDialog(c)}>{c.title}</button>}
                icon={<FileSignature size={18} />}
                action={<Badge color={STATUS_TONE[c.status]}>{t(`ctr.status.${c.status}`)}</Badge>} />
              <p className="text-sm text-fg-muted">
                {clientName(c) === "—" ? "—" : <ClientLink name={clientName(c)} />} · {t(`ctr.kind.${c.kind}`)}
                {c.startsOn && ` · ${formatDayMonth(locale, c.startsOn)}`}{c.endsOn && ` – ${formatDayMonth(locale, c.endsOn)}`}
                {c.endsOn && c.autoRenew ? ` · ${t("ctr.autoRenew")}` : ""}
              </p>
              {monthly !== undefined && <p className="mt-1 text-sm font-medium">{fmt.money(monthly, c.currency ?? "CZK")}{c.valueKind === "monthly" ? ` / ${t("ctr.valueKind.monthly").toLowerCase()}` : ""}</p>}
              {deadlines.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {deadlines.slice(0, 4).map((d, i) => (
                    <Badge key={i} color={d.date <= today ? "var(--danger)" : "var(--warning)"}>
                      {d.kind === "notice" ? t("ctr.due.notice", { date: formatDayMonth(locale, d.date) }) : d.kind === "end" ? t("ctr.due.end", { date: formatDayMonth(locale, d.date) }) : `${d.title} · ${formatDayMonth(locale, d.date)}`}
                    </Badge>
                  ))}
                </div>
              )}
              {c.obligations.length > 0 && (
                <div className="mt-2 flex flex-col gap-1">
                  <ProgressBar className="mb-1" color="var(--success)" label={t("ctr.obligations")} value={c.obligations.filter((o) => obligationDone(o, today)).length / c.obligations.length} />
                  {c.obligations.map((o) => {
                    const done = obligationDone(o, today);
                    return (
                      <button key={o.id} type="button" onClick={() => toggleObligation(c, o, done)} className="flex items-center gap-2 text-left text-sm">
                        <CheckCircleMark checked={done} color="var(--success)" size={18} />
                        <span className={done ? "text-fg-muted line-through" : ""}>{o.title}</span>
                        {o.every && o.every !== "once" && <Badge>{t(`ctr.obligation.${o.every}`)}</Badge>}
                      </button>
                    );
                  })}
                </div>
              )}
              {(linkedJobs.length > 0 || linkedOffers.length > 0 || c.file) && (
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-fg-muted">
                  {linkedJobs.map((j) => <Link key={j.id} href={`/jobs?job=${encodeURIComponent(j.id)}`} className="text-accent-text underline">{j.client} · {t("ctr.jobs")}</Link>)}
                  {linkedOffers.map((o) => <Link key={o.id} href={`/offers?offer=${encodeURIComponent(o.id)}`} className="text-accent-text underline">{o.title} · {t("ctr.offers")}</Link>)}
                  {c.file && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => void openAttachment(c.file!)}><FileText size={12} />{c.file.name}</button>}
                </div>
              )}
              <div className="mt-2 flex justify-end gap-2">
                <Button size="sm" variant="glass" onPress={() => setDialog(c)}>{t("ctr.edit")}</Button>
                <Button size="sm" variant="glass" onPress={() => remove(c)} aria-label={t("ctr.delete")}><Trash /></Button>
              </div>
            </Card>
          );
        })}
        </AnimatePresence>
      </Stagger>
      <Modal isOpen={activeDialog !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <Modal.Backdrop className={APPLE_THEME}><Modal.Container>{activeDialog && <ContractDialog contract={activeDialog === "new" ? undefined : activeDialog} onClose={closeDialog} />}</Modal.Container></Modal.Backdrop>
      </Modal>
    </Page>
  );
}
