"use client";

import { useContext, useImperativeHandle, useMemo, useRef, useState, type FormEvent, type Ref } from "react";
import { Modal } from "@heroui/react/modal";
import { DateField } from "@heroui/react/date-field";
import { Label } from "@heroui/react/label";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { DateFieldStateContext, type DateValue } from "react-aria-components/DateField";
import { FieldError } from "react-aria-components/FieldError";
import { parseDate } from "@internationalized/date";
import { toast } from "sonner";
import { DownloadSimple, FileText, House, IdCard, ListChecks, Plus, Trash, UsersThree, Warning } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, Field, Input, Select, Stat } from "@/components/ui/primitives";
import { APPLE_THEME, AppleSegments, JobFrame, Metric } from "@/features/jobs/ui";
import { dayKey } from "@/lib/dates";
import { uid } from "@/lib/utils";
import { formatShortDay } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { packetExportFile } from "@/lib/paperwork-export";
import { AccountantSection, download } from "./AccountantSection";
import {
  CZECH_INSURERS, OPEN_SUBMISSION_STATUSES, bankAccountOk, dicOk, dueSubmissions, icoOk, incomeConfirmation,
  newPacket, newSubmission,
  packetStatus, packetsOf, profileOf, setSubmissionStatus, submissionDue, submissionsOf, validPaperwork,
  type PaperworkItem, type PaperworkPacket, type PaperworkProfile, type PaperworkSubmission, type PacketItem, type PacketPurpose, type PacketItemStatus, type SubmissionStatus,
} from "@/lib/paperwork";
import { packetTemplate, templateItems } from "@/lib/paperwork-templates";
import type { DayKey, Doc } from "@/lib/types";

const PURPOSES: PacketPurpose[] = ["mortgage", "rental", "grant", "tender", "custom"];

/** Lets a form ask whether the field's visible draft is safe to submit (not partial, not an implausible year). */
type DateDraft = { isValid: () => boolean };

function LocalizedDateInput({ draftRef }: { draftRef?: Ref<DateDraft> }) {
  const state = useContext(DateFieldStateContext);
  // React Aria retains the last complete value while individual segments are
  // placeholders, so a nullable onChange value alone cannot validate this draft.
  useImperativeHandle(draftRef, () => ({
    isValid: () => {
      const segments = state?.segments.filter((s) => s.isEditable) ?? [];
      const partial = segments.some((s) => s.isPlaceholder) && segments.some((s) => !s.isPlaceholder);
      return !partial && !(state?.value && state.value.year < 1900);
    },
  }), [state]);
  return <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>;
}

/** A locale-aware date field that commits a complete calendar date (clear all segments to unset). Holds its own draft so mid-edit values (e.g. a shortened year) render without persisting — shortened years never commit and are flagged as invalid. */
function LocalizedDateField({ label, value, onChange, draftRef }: { label: string; value?: string; onChange: (v: string | undefined) => void; draftRef?: Ref<DateDraft> }) {
  const t = useT();
  const [draft, setDraft] = useState<DateValue | null>(() => value ? parseDate(value) : null);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value ? parseDate(value) : null);
  }
  const invalid = draft !== null && draft.year < 1900;
  return <DateField value={draft} onChange={(v) => { setDraft(v); if (v === null || v.year >= 1900) onChange(v ? v.toString() : undefined); }} granularity="day" isInvalid={invalid}>
    <Label>{label}</Label>
    <DateField.Group><LocalizedDateInput draftRef={draftRef} /></DateField.Group>
    {invalid && <div role="alert"><FieldError className="text-[11px] text-danger">{t("records.date.tooEarly")}</FieldError></div>}
  </DateField>;
}

/** A field that commits its draft on blur and follows external saves. */
function TextField({ label, value, onCommit, placeholder, type = "text", warn }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string; type?: string; warn?: boolean }) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }
  const t = useT();
  return <Field label={label}>
    <Input type={type} value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== value && onCommit(draft)} aria-invalid={warn || undefined} />
    {warn && <p className="text-[11px] text-danger" role="alert">{t("records.profile.invalid")}</p>}
  </Field>;
}


export function RecordsView() {
  const t = useT();
  const locale = useLocale();
  const today = dayKey();
  const paperwork = useStore((s) => s.paperwork);
  const [tab, setTab] = useState("profile");
  const packets = packetsOf(paperwork);
  const submissions = submissionsOf(paperwork);
  const due = dueSubmissions(submissions, today).filter((s) => (submissionDue(s, today) ?? 1) <= 0);
  const profile = profileOf(paperwork);
  const profileDone = [
    !!profile.businessId && icoOk(profile.businessId),
    !!profile.vatId && dicOk(profile.vatId),
    !!profile.bankAccount && bankAccountOk(profile.bankAccount),
    !!profile.healthInsurer,
    profile.addresses.some((a) => a.street && a.city && a.zip),
    profile.household.some((m) => m.name && m.relation),
  ].filter(Boolean).length;
  const openSubmissions = submissions.filter((s) => OPEN_SUBMISSION_STATUSES.includes(s.status)).length;

  return <I18nProvider locale={locale === "cs" ? "cs-CZ" : "en-GB"}><JobFrame><Page title={t("records.title")} subtitle={t("records.subtitle")}>
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppleSegments label={t("records.title")} value={tab} onChange={setTab} options={[{ value: "profile", label: t("records.tab.profile") }, { value: "packets", label: t("records.tab.packets") }, { value: "submissions", label: t("records.tab.submissions") }, { value: "accountant", label: t("records.tab.accountant") }]} />
      </div>
      <p className="text-xs text-fg-subtle">{t("records.privacy")}</p>
      <div className="compact-overview grid gap-3 sm:grid-cols-3" data-testid="records-overview">
        <Card className="p-3 sm:p-4"><Stat icon={<IdCard weight="duotone" />} label={t("records.tab.profile")} value={`${profileDone}/6`} sub={profileDone === 6 ? t("records.overview.profileComplete") : t("records.overview.profileIncomplete")} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<ListChecks weight="duotone" />} label={t("records.tab.packets")} value={packets.length} sub={t("records.overview.packetsHint")} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<FileText weight="duotone" />} label={t("records.tab.submissions")} value={openSubmissions} sub={due.length ? t("records.overview.submissionsDue", { count: due.length }) : t("records.overview.submissionsClear")} wrapSub /></Card>
      </div>
      {tab === "profile" && <ProfileSection locale={locale} />}
      {tab === "packets" && <PacketsSection today={today} locale={locale} packets={packets} paperwork={paperwork} />}
      {tab === "accountant" && <AccountantSection today={today} />}
      {tab === "submissions" && <SubmissionsSection today={today} locale={locale} submissions={submissions} packets={packets} overdue={due} />}
    </div>
  </Page></JobFrame></I18nProvider>;
}

function ProfileSection({ locale }: { locale: "cs" | "en" }) {
  const t = useT();
  const paperwork = useStore((s) => s.paperwork);
  const profile = useMemo(() => profileOf(paperwork), [paperwork]);
  // Members and addresses carry no id — keep stable row keys so edits don't remount fields and deletions don't leak drafts. Only an external change (e.g. a restore from another tab) rekeys rows.
  const [lastSaved, setLastSaved] = useState<PaperworkProfile | null>(null);
  const save = (patch: Partial<PaperworkProfile>) => {
    const next = { ...profile, ...patch, updatedAt: new Date().toISOString() };
    if (!validPaperwork(next)) return false;
    setLastSaved(next);
    useStore.getState().savePaperwork(next);
    return true;
  };
  const setAddress = (i: number, patch: Partial<PaperworkProfile["addresses"][number]>) =>
    save({ addresses: profile.addresses.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const setMember = (i: number, patch: Partial<PaperworkProfile["household"][number]>) =>
    save({ household: profile.household.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const [rowKeys, setRowKeys] = useState(() => ({ addresses: profile.addresses.map(() => uid()), household: profile.household.map(() => uid()) }));
  const [keyed, setKeyed] = useState(() => ({ addresses: profile.addresses, household: profile.household }));
  if (keyed.addresses !== profile.addresses || keyed.household !== profile.household) {
    setKeyed({ addresses: profile.addresses, household: profile.household });
    if (profile !== lastSaved) setRowKeys({ addresses: profile.addresses.map(() => uid()), household: profile.household.map(() => uid()) });
  }
  const removeAddress = (i: number) => { if (save({ addresses: profile.addresses.filter((_, j) => j !== i) })) setRowKeys((k) => ({ ...k, addresses: k.addresses.filter((_, j) => j !== i) })); };
  const addAddress = () => { if (save({ addresses: [...profile.addresses, { label: locale === "cs" ? "Domů" : "Home", street: "", city: "", zip: "" }] })) setRowKeys((k) => ({ ...k, addresses: [...k.addresses, uid()] })); };
  const removeMember = (i: number) => { if (save({ household: profile.household.filter((_, j) => j !== i) })) setRowKeys((k) => ({ ...k, household: k.household.filter((_, j) => j !== i) })); };
  const addMember = () => { if (save({ household: [...profile.household, { name: "", relation: "" }] })) setRowKeys((k) => ({ ...k, household: [...k.household, uid()] })); };

  const insurerOptions = CZECH_INSURERS.map(([code, name]) => `${code} ${name}`);
  // A restored profile can hold a value the list does not know — keep it selectable.
  const insurerChoices = profile.healthInsurer && !insurerOptions.includes(profile.healthInsurer) ? [profile.healthInsurer, ...insurerOptions] : insurerOptions;
  const checks: [boolean, string][] = [
    [!!profile.businessId && icoOk(profile.businessId), "businessId"],
    [!!profile.vatId && dicOk(profile.vatId), "vatId"],
    [!!profile.bankAccount && bankAccountOk(profile.bankAccount), "bankAccount"],
    [!!profile.healthInsurer, "healthInsurer"],
    [profile.addresses.some((a) => a.street && a.city && a.zip), "addresses"],
    [profile.household.some((m) => m.name && m.relation), "household"],
  ];
  const doneCount = checks.filter(([ok]) => ok).length;
  return <div className="space-y-6" data-testid="records-profile">
    <Card><CardHeader title={t("records.tab.profile")} icon={<IdCard />} action={<Badge color={doneCount === checks.length ? "var(--success)" : "var(--warning)"}>{t("records.profile.completeness", { done: doneCount, total: checks.length })}</Badge>} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("records.profile.businessId")} value={profile.businessId ?? ""} onCommit={(v) => save({ businessId: v.trim() || undefined })} placeholder="25596641" warn={!!profile.businessId && !icoOk(profile.businessId)} />
        <TextField label={t("records.profile.vatId")} value={profile.vatId ?? ""} onCommit={(v) => save({ vatId: v.trim() || undefined })} placeholder="CZ25596641" warn={!!profile.vatId && !dicOk(profile.vatId)} />
        <TextField label={t("records.profile.bankAccount")} value={profile.bankAccount ?? ""} onCommit={(v) => save({ bankAccount: v.trim() || undefined })} placeholder="19-2000145399/0800" warn={!!profile.bankAccount && !bankAccountOk(profile.bankAccount)} />
        <Field label={t("records.profile.healthInsurer")}><Select value={profile.healthInsurer ?? ""} onChange={(e) => save({ healthInsurer: e.target.value || undefined })}>
          <option value="">—</option>
          {insurerChoices.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select></Field>
      </div>
    </Card>

    <Card><CardHeader title={t("records.profile.addresses")} icon={<House />} />
      <div className="space-y-4">
        {profile.addresses.map((a, i) => <div key={rowKeys.addresses[i]} className="rounded-xl border border-hairline p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("records.profile.addressLabel")} value={a.label} onCommit={(v) => setAddress(i, { label: v })} placeholder={locale === "cs" ? "Domů" : "Home"} />
            <TextField label={t("records.profile.street")} value={a.street} onCommit={(v) => setAddress(i, { street: v })} placeholder={locale === "cs" ? "Václavské náměstí 1" : "1 Main St"} />
            <TextField label={t("records.profile.city")} value={a.city} onCommit={(v) => setAddress(i, { city: v })} placeholder={locale === "cs" ? "Praha" : "Prague"} />
            <div className="flex items-end gap-2">
              <TextField label={t("records.profile.zip")} value={a.zip} onCommit={(v) => setAddress(i, { zip: v })} placeholder="110 00" />
              <Button size="sm" variant="glass" aria-label={t("records.remove")} onPress={() => removeAddress(i)}><Trash className="size-4" /></Button>
            </div>
          </div>
        </div>)}
        <Button size="sm" variant="glass" onPress={addAddress}><Plus className="size-4" />{t("records.profile.addAddress")}</Button>
      </div>
    </Card>

    <Card><CardHeader title={t("records.profile.household")} icon={<UsersThree />} />
      <div className="space-y-4">
        {profile.household.map((m, i) => <div key={rowKeys.household[i]} className="grid gap-3 rounded-xl border border-hairline p-3 sm:grid-cols-4 sm:items-end">
          <TextField label={t("records.profile.memberName")} value={m.name} onCommit={(v) => setMember(i, { name: v })} />
          <TextField label={t("records.profile.memberRelation")} value={m.relation} onCommit={(v) => setMember(i, { relation: v })} />
          <LocalizedDateField label={t("records.profile.memberBorn")} value={m.born} onChange={(v) => setMember(i, { born: v })} />
          <Button size="sm" variant="glass" aria-label={t("records.remove")} onPress={() => removeMember(i)}><Trash className="size-4" /></Button>
        </div>)}
        <Button size="sm" variant="glass" onPress={addMember}><Plus className="size-4" />{t("records.profile.addMember")}</Button>
      </div>
    </Card>
  </div>;
}

function NewPacketDialog({ close, today, locale, initialPurpose }: { close: () => void; today: DayKey; locale: "cs" | "en"; initialPurpose?: PacketPurpose }) {
  const t = useT();
  const [purpose, setPurpose] = useState<PacketPurpose>(initialPurpose ?? "mortgage");
  const [title, setTitle] = useState(() => (initialPurpose ? t(`records.packet.purpose.${initialPurpose}`) : ""));
  const [targetDate, setTargetDate] = useState("");
  const targetDateDraft = useRef<DateDraft>(null);
  const [dateError, setDateError] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (targetDateDraft.current && !targetDateDraft.current.isValid()) { setDateError(true); return; }
    const packet = newPacket(purpose, title, templateItems(purpose, today, locale), targetDate || undefined);
    useStore.getState().savePaperwork(packet);
    toast.success(t("records.packet.create"));
    close();
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><ListChecks /></Modal.Icon><Modal.Heading>{t("records.packet.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <Field label={t("records.packet.purpose")}><Select value={purpose} onChange={(e) => { const next = e.target.value as PacketPurpose; setPurpose(next); if (!title.trim() || title === t(`records.packet.purpose.${purpose}`)) setTitle(t(`records.packet.purpose.${next}`)); }}>{PURPOSES.map((p) => <option key={p} value={p}>{t(`records.packet.purpose.${p}`)}</option>)}</Select></Field>
      <Field label={t("records.packet.title")}><Input value={title} placeholder={t("records.packet.titleHint")} onChange={(e) => setTitle(e.target.value)} required maxLength={200} /></Field>
      <LocalizedDateField label={t("records.packet.targetDate")} value={targetDate} onChange={(v) => { setTargetDate(v ?? ""); setDateError(false); }} draftRef={targetDateDraft} />
      {dateError && <p className="text-[11px] text-danger" role="alert">{t("records.packet.dateInvalid")}</p>}
      <p className="text-xs text-fg-muted">{t("records.packet.templateItems", { count: packetTemplate(purpose).items.length })}</p>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="ghost" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!title.trim()}>{t("records.packet.create")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function ExportDialog({ packet, today, locale, close }: { packet: PaperworkPacket; today: DayKey; locale: "cs" | "en"; close: () => void }) {
  const t = useT();
  const [pending, setPending] = useState(false);
  const docs = useStore((s) => s.documents);
  const invoices = useStore((s) => s.invoices);
  const paperwork = useStore((s) => s.paperwork);
  const proofs = packet.items.filter((i) => i.source.type === "income_confirmation").length;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      const file = await packetExportFile(packet, docs, invoices, profileOf(paperwork), locale, today);
      download(file.blob, file.name);
      close();
    } catch {
      toast.error(t("records.export.error"));
    } finally {
      setPending(false);
    }
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><DownloadSimple /></Modal.Icon><Modal.Heading>{t("records.export.title")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <p className="text-sm text-fg-muted">{t("records.export.contains", { proofs })}</p>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="ghost" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={pending}>{t("records.export.download")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function ItemStatePill({ status, targetDate }: { status: PacketItemStatus; targetDate?: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const fmt = (d: string) => formatShortDay(locale, d);
  const { item, state, expires } = status;
  const beforeTarget = !!expires && !!targetDate && expires < targetDate;
  const [label, tone] = state === "ready" && !beforeTarget ? [t("records.item.done"), "var(--success)"]
    : state === "expired" || (expires && targetDate && expires < targetDate && item.doneAt) ? [t("records.item.expiringBefore", { date: fmt(expires!) }), "var(--danger)"]
      : beforeTarget ? [t("records.item.expiringBefore", { date: fmt(expires!) }), "var(--warning)"]
        : state === "expiring" ? [t("records.item.expiring", { date: fmt(expires!) }), "var(--warning)"]
          : [t("records.item.missing"), "var(--fg-subtle)"];
  return <span className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color: tone, background: `color-mix(in oklab, ${tone} 14%, transparent)` }}>{label}</span>;
}

function PacketItemRow({ packet, status, docs, locale }: { packet: PaperworkPacket; status: PacketItemStatus; docs: Doc[]; locale: "cs" | "en" }) {
  const t = useT();
  const { item, doc } = status;
  const invoices = useStore((s) => s.invoices);
  const taxYears = useStore((s) => s.taxYears);
  const paperwork = useStore((s) => s.paperwork);
  const patchItem = (patch: Partial<PacketItem>) => {
    const next = { ...packet, items: packet.items.map((i) => (i.id === item.id ? { ...i, ...patch } : i)), updatedAt: new Date().toISOString() };
    if (validPaperwork(next)) useStore.getState().savePaperwork(next);
  };
  const done = !!item.doneAt && status.state !== "missing";
  const markDone = () => patchItem({ doneAt: done ? undefined : new Date().toISOString(), ...(item.source.type === "document" && item.source.docId && !doc ? { source: { type: "document" } } : {}) });
  const printIncome = () => {
    if (item.source.type !== "income_confirmation") return;
    const html = incomeConfirmation(invoices, profileOf(paperwork), item.source.from, item.source.to, locale);
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.print();
    patchItem({ doneAt: new Date().toISOString() });
  };
  const addDoc = useStore((s) => s.addDoc);
  const createDoc = () => {
    const created = addDoc({ title: item.label, kind: "other" });
    toast.success(t("docs.added", { title: created.title }));
    patchItem({ source: { type: "document", docId: created.id }, doneAt: item.doneAt ?? new Date().toISOString() });
  };
  const taxYear = item.source.type === "tax_return" ? item.source.year : undefined;
  const taxFiled = taxYear === undefined ? undefined : taxYears.find((y) => y.year === taxYear)?.filedOn.find((f) => f.filingId === "return");
  const toggleTax = () => {
    if (done) patchItem({ doneAt: undefined });
    else if (taxFiled) patchItem({ doneAt: taxFiled.date });
  };

  return <li className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`records-item-${item.id}`}>
    <div className="min-w-0 flex-1">
      <p className={`text-sm font-medium ${done ? "text-fg-subtle line-through" : ""}`}>{item.label}</p>
      <p className="mt-0.5 text-xs text-fg-muted">
        {item.source.type === "document" && (doc ? doc.title : t("records.item.noDoc"))}
        {item.source.type === "income_confirmation" && `${item.source.from} – ${item.source.to}`}
        {item.source.type === "tax_return" && (taxFiled ? t("records.item.taxReturnFiled", { year: (item.source as { year: number }).year, date: formatShortDay(locale, taxFiled.date) }) : t("records.item.taxReturnMissing", { year: (item.source as { year: number }).year }))}
        {item.source.type === "manual" && (item.validUntil ? t("records.item.validUntil") + " " + formatShortDay(locale, item.validUntil) : "")}
      </p>
    </div>
    <ItemStatePill status={status} targetDate={packet.targetDate} />
    <div className="flex flex-wrap items-center justify-end gap-2">
      {item.source.type === "document" && <Select aria-label={t("records.item.pickDoc")} value={item.source.docId ?? ""} onChange={(e) => patchItem({ source: { type: "document", docId: e.target.value || undefined }, doneAt: e.target.value ? (item.doneAt ?? new Date().toISOString()) : undefined })} className="w-40">
        <option value="">{t("records.item.pickDoc")}</option>
        {docs.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
      </Select>}
      {item.source.type === "document" && !doc && <Button size="sm" variant="glass" onPress={createDoc}><Plus className="size-4" />{t("records.item.newDoc")}</Button>}
      {item.source.type === "income_confirmation" && <Button size="sm" variant="glass" onPress={printIncome}><FileText className="size-4" />{t("records.item.printIncome")}</Button>}
      {item.source.type === "tax_return" && <Button size="sm" variant={done ? "glass" : "primary"} isDisabled={!taxFiled && !done} onPress={toggleTax}>{done ? t("records.item.undone") : t("records.item.done")}</Button>}
      {(item.source.type === "manual" || item.source.type === "document") && <Button size="sm" variant={done ? "glass" : "primary"} onPress={markDone}>{done ? t("records.item.undone") : t("records.item.done")}</Button>}
    </div>
  </li>;
}

function PacketCard({ packet, today, locale }: { packet: PaperworkPacket; today: DayKey; locale: "cs" | "en" }) {
  const t = useT();
  const docs = useStore((s) => s.documents);
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [newItem, setNewItem] = useState("");
  const status = packetStatus(packet, docs, today);
  const doneCount = status.items.filter((i) => i.state === "ready").length;
  const deletePacket = () => useStore.getState().deletePaperwork(packet.id);

  return <Card>
    <CardHeader title={packet.title} icon={<ListChecks />} action={<span className="tabular text-xs text-fg-subtle">{t("records.packet.progress", { done: doneCount, total: packet.items.length })}</span>} />
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
      {t(`records.packet.purpose.${packet.purpose}`) !== packet.title && <span>{t(`records.packet.purpose.${packet.purpose}`)}</span>}
      {packet.targetDate && <span>· {t("records.packet.targetDate")}: {formatShortDay(locale, packet.targetDate)}</span>}
      {status.complete && <span className="rounded-full px-2 py-0.5 font-medium" style={{ color: "var(--success)", background: "color-mix(in oklab, var(--success) 14%, transparent)" }}>{t("records.packet.complete")}</span>}
      {status.expiring.length > 0 && <span className="inline-flex items-center gap-1 text-danger"><Warning className="size-3.5" />{status.expiring.length}</span>}
    </div>
    {open && <>
      <ul className="divide-y divide-hairline" data-testid={`records-packet-${packet.id}`}>{status.items.map((s) => <PacketItemRow key={s.item.id} packet={packet} status={s} docs={docs} locale={locale} />)}</ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        const label = newItem.trim();
        if (!label) return;
        useStore.getState().savePaperwork({ ...packet, items: [...packet.items, { id: uid(), label, source: { type: "manual" } }], updatedAt: new Date().toISOString() });
        setNewItem("");
      }}>
        <Input aria-label={t("records.item.addProof")} value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder={t("records.item.addProof")} maxLength={300} />
        <Button type="submit" size="sm" variant="glass" isDisabled={!newItem.trim()}><Plus className="size-4" />{t("records.item.addProof")}</Button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="glass" onPress={() => setExporting(true)}><DownloadSimple className="size-4" />{t("records.export.title")}</Button>
        <Button size="sm" variant="glass" className="text-danger" onPress={deletePacket}><Trash className="size-4" />{t("records.packet.delete")}</Button>
      </div>
    </>}
    {!open && <Button size="sm" variant="glass" onPress={() => setOpen(true)}>{t("records.packet.open")}</Button>}
    <Modal isOpen={exporting} onOpenChange={setExporting}><Modal.Backdrop className={APPLE_THEME}><Modal.Container><ExportDialog packet={packet} today={today} locale={locale} close={() => setExporting(false)} /></Modal.Container></Modal.Backdrop></Modal>
  </Card>;
}

function PacketsSection({ today, locale, packets }: { today: DayKey; locale: "cs" | "en"; packets: PaperworkPacket[]; paperwork: PaperworkItem[] }) {
  const t = useT();
  const [adding, setAdding] = useState<PacketPurpose | null>(null);
  return <div className="space-y-5" data-testid="records-packets">
    <div className="flex justify-end"><Button onPress={() => setAdding("mortgage")}><Plus className="size-4" />{t("records.packet.new")}</Button></div>
    {packets.length === 0 && <div className="space-y-3">
      <p className="text-sm text-fg-muted">{t("records.packet.empty")}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {PURPOSES.map((p) => <button
          key={p}
          type="button"
          onClick={() => setAdding(p)}
          className="lift workspace-card glass flex flex-col items-start gap-1.5 rounded-(--radius-card) p-4 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-fg"><ListChecks className="size-4 text-fg-muted" />{t(`records.packet.purpose.${p}`)}</span>
          <span className="text-xs text-fg-muted">{t("records.packet.templateItems", { count: packetTemplate(p).items.length })}</span>
        </button>)}
      </div>
    </div>}
    {packets.map((p) => <PacketCard key={p.id} packet={p} today={today} locale={locale} />)}
    <Modal isOpen={adding !== null} onOpenChange={() => setAdding(null)}><Modal.Backdrop className={APPLE_THEME}><Modal.Container><NewPacketDialog close={() => setAdding(null)} today={today} locale={locale} initialPurpose={adding ?? undefined} /></Modal.Container></Modal.Backdrop></Modal>
  </div>;
}

function NewSubmissionDialog({ close }: { close: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [authority, setAuthority] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    useStore.getState().savePaperwork(newSubmission(title, authority));
    toast.success(t("records.submission.create"));
    close();
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><FileText /></Modal.Icon><Modal.Heading>{t("records.submission.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <Field label={t("records.submission.title")}><Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} /></Field>
      <Field label={t("records.submission.authority")}><Input value={authority} onChange={(e) => setAuthority(e.target.value)} required maxLength={200} /></Field>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="ghost" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!title.trim() || !authority.trim()}>{t("records.submission.create")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

const NEXT_STATUS: Record<SubmissionStatus, SubmissionStatus[]> = {
  draft: ["filed", "withdrawn"],
  filed: ["waiting", "answered", "rejected", "withdrawn"],
  waiting: ["answered", "rejected", "withdrawn"],
  answered: [], rejected: [], withdrawn: ["draft"],
};

function SubmissionCard({ submission, today, locale, packets }: { submission: PaperworkSubmission; today: DayKey; locale: "cs" | "en"; packets: PaperworkPacket[] }) {
  const t = useT();
  const people = useStore((s) => s.people);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const due = submissionDue(submission, today);
  const patch = (changes: Partial<PaperworkSubmission>) => {
    const next = { ...submission, ...changes, updatedAt: new Date().toISOString() };
    if (validPaperwork(next)) useStore.getState().savePaperwork(next);
  };
  const advance = (status: SubmissionStatus) => {
    const next = setSubmissionStatus(submission, status, note.trim() || undefined);
    useStore.getState().savePaperwork(next);
    setNote("");
  };
  const dueLabel = due === undefined ? undefined : due < 0 ? t("records.submission.overdue", { days: -due }) : due === 0 ? t("records.submission.dueToday") : t("records.submission.dueIn", { days: due });
  const dueTone = due !== undefined && due <= 0;

  return <Card>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <button type="button" className="text-left" onClick={() => setOpen((v) => !v)}>
          <p className="text-sm font-medium">{submission.title}</p>
          <p className="mt-0.5 text-xs text-fg-muted">{submission.authority}{submission.reference ? ` · ${submission.reference}` : ""}</p>
        </button>
      </div>
      <div className="flex items-center gap-2">
        {dueLabel && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${dueTone ? "text-danger" : "text-fg-muted"}`} style={{ background: dueTone ? "color-mix(in oklab, var(--danger) 14%, transparent)" : "var(--fill)" }}>{dueLabel}</span>}
        <span className="rounded-full bg-fill px-2 py-0.5 text-[11px] font-medium text-fg-muted">{t(`records.submission.status.${submission.status}`)}</span>
      </div>
    </div>
    {open && <div className="mt-4 space-y-4 border-t border-hairline pt-4" data-testid={`records-submission-${submission.id}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <LocalizedDateField label={t("records.submission.filedOn")} value={submission.filedOn} onChange={(v) => patch({ filedOn: v })} />
        <LocalizedDateField label={t("records.submission.responseDue")} value={submission.responseDue} onChange={(v) => patch({ responseDue: v })} />
        <TextField label={t("records.submission.reference")} value={submission.reference ?? ""} onCommit={(v) => patch({ reference: v.trim() || undefined })} />
        <Field label={t("records.submission.contact")}><Select value={submission.contactId ?? ""} onChange={(e) => patch({ contactId: e.target.value || undefined })}><option value="">—</option>{people.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label={t("records.submission.packet")}><Select value={submission.packetId ?? ""} onChange={(e) => patch({ packetId: e.target.value || undefined })}><option value="">—</option>{packets.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select></Field>
      </div>
      {NEXT_STATUS[submission.status].length > 0 && <div className="flex flex-wrap items-end gap-2">
        <Field label={t("records.submission.note")} className="min-w-48 flex-1"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        {NEXT_STATUS[submission.status].map((s) => <Button key={s} size="sm" variant={s === "answered" ? "primary" : "glass"} onPress={() => advance(s)}>{t(`records.submission.status.${s}`)}</Button>)}
      </div>}
      {submission.history.length > 0 && <div>
        <p className="mb-1 text-xs font-medium text-fg-muted">{t("records.submission.history")}</p>
        <ul className="space-y-1 text-xs text-fg-subtle">{[...submission.history].reverse().map((h, i) => <li key={i}>{formatShortDay(locale, h.at.slice(0, 10))} — {t(`records.submission.status.${h.status}`)}{h.note ? ` · ${h.note}` : ""}</li>)}</ul>
      </div>}
      <Button size="sm" variant="glass" className="text-danger" onPress={() => useStore.getState().deletePaperwork(submission.id)}><Trash className="size-4" />{t("records.submission.delete")}</Button>
    </div>}
  </Card>;
}

function SubmissionsSection({ today, locale, submissions, packets, overdue }: { today: DayKey; locale: "cs" | "en"; submissions: PaperworkSubmission[]; packets: PaperworkPacket[]; overdue: PaperworkSubmission[] }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const open = submissions.filter((s) => OPEN_SUBMISSION_STATUSES.includes(s.status));
  const done = submissions.filter((s) => !OPEN_SUBMISSION_STATUSES.includes(s.status));
  return <div className="space-y-5" data-testid="records-submissions">
    <div className="compact-overview grid gap-3 sm:grid-cols-2">
      <Card className="p-3 sm:p-4"><Stat icon={<FileText weight="duotone" />} label={t("records.submission.status.waiting")} value={open.length} sub={t("records.overview.openSubmissionsHint")} wrapSub /></Card>
      <Card className="p-3 sm:p-4"><Stat icon={<Warning weight="duotone" />} label={t("records.submission.responseDue")} value={overdue.length ? <span className="text-danger">{overdue.length}</span> : overdue.length} sub={overdue.length ? t("records.overview.responseDueHint") : t("records.overview.submissionsClear")} wrapSub /></Card>
    </div>
    <div className="flex justify-end"><Button onPress={() => setAdding(true)}><Plus className="size-4" />{t("records.submission.new")}</Button></div>
    {submissions.length === 0 && <Card><p className="text-sm text-fg-muted">{t("records.submission.empty")}</p></Card>}
    {[...open, ...done].map((s) => <SubmissionCard key={s.id} submission={s} today={today} locale={locale} packets={packets} />)}
    <Modal isOpen={adding} onOpenChange={setAdding}><Modal.Backdrop className={APPLE_THEME}><Modal.Container><NewSubmissionDialog close={() => setAdding(false)} /></Modal.Container></Modal.Backdrop></Modal>
  </div>;
}
