"use client";

import { ShellLink as Link } from "@/components/shell/ShellLink";
import { ClientLink } from "@/features/clients/ClientLink";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@heroui/react/button";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { TextArea } from "@heroui/react/textarea";
import { ArrowLeft, ArrowRight, CalendarClock, DownloadSimple, Plus, ReceiptText, Target, Trash, Tray } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Card, CardHeader, EmptyState, Field, Stat } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { addDays, dayKey } from "@/lib/dates";
import { navigateOffline } from "@/lib/pwa";
import { formatShortDay } from "@/lib/format";
import { matches } from "@/lib/domain";
import { JOB_CURRENCIES } from "@/lib/jobs";
import { canSendOffer, offerClientText, offerStage, offerToJob, offerTotals } from "@/lib/offers";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Offer } from "@/lib/types";
import { toast } from "sonner";
import { FOLLOW_UP_DAYS, needsFollowUp } from "./followUp";
import { DraftPanel } from "@/features/voice/DraftPanel";
import { APPLE_THEME, AppleSelect, AppleSegments, ClientPicker, JobFrame, Metric, NumberField, minor, numeric, useJobFormat, navigateJobOffline } from "@/features/jobs/ui";

type Stage = ReturnType<typeof offerStage>;

function useGo() {
  const router = useRouter();
  return (href: string) => { if (!(href.startsWith("/offers") ? navigateJobOffline(href) : navigateOffline(href))) router.push(href); };
}

function StageBadge({ stage }: { stage: Stage }) {
  const t = useT();
  return <span className="job-status" data-risk={stage === "expired" || stage === "declined"} data-approved={stage === "approved"}>{t(`offers.stage.${stage}`)}</span>;
}

function CreateOffer({ onCreated, close }: { onCreated: (id: string) => void; close: () => void }) {
  const t = useT();
  const clients = useStore((s) => [...new Set([...s.offers.map((o) => o.client), ...s.jobs.map((j) => j.client)])].join("\n"));
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [source, setSource] = useState("");
  const [inquiry, setInquiry] = useState("");
  const [receivedOn, setReceivedOn] = useState(dayKey());
  const [currency, setCurrency] = useState<string>(JOB_CURRENCIES.includes(budgetCurrency as typeof JOB_CURRENCIES[number]) ? budgetCurrency : "CZK");
  const packages = useStore((s) => s.packages);
  const [pkgId, setPkgId] = useState("");
  const applyPackage = (id: string) => {
    setPkgId(id);
    if (id === "custom") return;
    const pkg = packages.find((p) => p.id === id);
    if (!pkg) return;
    if (!title.trim()) setTitle(pkg.name);
    if (JOB_CURRENCIES.includes(pkg.currency as typeof JOB_CURRENCIES[number])) setCurrency(pkg.currency);
    if (!inquiry.trim()) setInquiry(pkg.description || pkg.name);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pkg = packages.find((p) => p.id === pkgId);
    const offer = useStore.getState().addOffer({ title, client, currency, inquiry, receivedOn, source: source || (pkg ? t("offers.fromPackage") : undefined) });
    if (offer) {
      if (pkg) {
        useStore.getState().updateOffer(offer.id, { scope: pkg.scope });
        useStore.getState().addOfferWork(offer.id, { title: pkg.name, minutes: Math.max(60, pkg.deliveryDays * 60), rateMinor: Math.round(pkg.priceMinor * 60 / Math.max(60, pkg.deliveryDays * 60)) });
        if (pkg.deliveryDays) useStore.getState().updateOffer(offer.id, { deliveryDays: pkg.deliveryDays });
      }
      toast.success(t("offers.created"));
      onCreated(offer.id);
    }
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><Tray /></Modal.Icon><Modal.Heading>{t("offers.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      {packages.length > 0 && <AppleSelect label={t("offers.package")} value={pkgId} onChange={applyPackage} options={[{ id: "custom", label: t("offers.noPackage") }, ...packages.map((p) => ({ id: p.id, label: p.name }))]} />}
      <Field label={t("offers.title")}><Input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <ClientPicker label={t("jobs.client")} value={client} onChange={setClient} clients={clients ? clients.split("\n") : []} />
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3"><Field label={t("offers.source")}><Input maxLength={200} placeholder={t("offers.sourceHint")} value={source} onChange={(e) => setSource(e.target.value)} /></Field><AppleSelect label={t("jobs.currency")} value={currency} onChange={setCurrency} options={JOB_CURRENCIES} /></div>
      <Field label={t("offers.received")}><CalendarPicker required value={receivedOn} onChange={setReceivedOn} /></Field>
      <Field label={t("offers.inquiry")}><TextArea rows={4} maxLength={8000} placeholder={t("offers.inquiryHint")} value={inquiry} onChange={(e) => setInquiry(e.target.value)} /></Field>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="tertiary" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!title.trim() || !client.trim() || !receivedOn}>{t("offers.create")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function OffersOverview() {
  const t = useT();
  const go = useGo();
  const locale = useLocale();
  const offers = useStore((s) => s.offers);
  const { money, percent } = useJobFormat();
  const [filter, setFilter] = useState<"pipeline" | "won" | "lost" | "all">("pipeline");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const today = dayKey();
  const rows = useMemo(() => offers.map((offer) => ({ offer, stage: offerStage(offer, today), totals: offerTotals(offer) })), [offers, today]);
  const pipeline = rows.filter(({ offer }) => offer.status === "open" || offer.status === "sent");
  const decided = rows.filter(({ offer }) => offer.status === "approved" || offer.status === "declined");
  const won = decided.filter(({ offer }) => offer.status === "approved");
  const currencies = [...new Set(pipeline.filter(({ offer }) => offer.status === "sent").map(({ offer }) => offer.currency))];
  const awaiting = currencies.length === 1 ? money(pipeline.filter(({ offer }) => offer.status === "sent").reduce((sum, r) => sum + r.totals.priceMinor, 0), currencies[0]) : currencies.length ? t("offers.mixed") : "—";
  const inGroup = (o: Offer) => filter === "all" || (filter === "pipeline" ? o.status === "open" || o.status === "sent" : filter === "won" ? o.status === "approved" : o.status === "declined");
  const order: Stage[] = ["expired", "sent", "draft", "inquiry", "approved", "declined"];
  const shown = rows.filter(({ offer }) => inGroup(offer) && matches(`${offer.title} ${offer.client} ${offer.source ?? ""}`, query))
    .sort((a, b) => Number(needsFollowUp(b.offer, today)) - Number(needsFollowUp(a.offer, today)) || order.indexOf(a.stage) - order.indexOf(b.stage) || b.offer.updatedAt.localeCompare(a.offer.updatedAt));
  return <JobFrame><Page title={t("nav.offers")} subtitle={t("offers.subtitle")} hideActionsOnMobile hideCaptureOnMobile mobileActions={<Button isIconOnly aria-label={t("offers.new")} onPress={() => setAdding(true)}><Plus /></Button>} actions={
    <Modal isOpen={adding} onOpenChange={setAdding}><Button onPress={() => setAdding(true)}><Plus />{t("offers.new")}</Button><Modal.Backdrop className={APPLE_THEME}><Modal.Container><CreateOffer close={() => setAdding(false)} onCreated={(id) => { setAdding(false); go(`/offers?offer=${encodeURIComponent(id)}`); }} /></Modal.Container></Modal.Backdrop></Modal>
  }>
    <div className="compact-overview grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="offers-metrics">
      <Card className="p-3 sm:p-4"><Stat icon={<Tray weight="duotone" />} label={t("offers.metric.inquiries")} value={pipeline.filter(({ offer }) => offer.status === "open").length} /></Card>
      <Card className="p-3 sm:p-4"><Stat icon={<ReceiptText weight="duotone" />} label={t("offers.metric.awaiting")} value={awaiting} sub={t("offers.metric.awaitingHint", { count: pipeline.filter(({ offer }) => offer.status === "sent").length })} wrapSub /></Card>
      <Card className="p-3 sm:p-4"><Stat icon={<CalendarClock weight="duotone" />} label={t("offers.metric.followUp")} value={pipeline.filter(({ offer }) => needsFollowUp(offer, today)).length} sub={t("offers.metric.followUpHint", { days: FOLLOW_UP_DAYS })} wrapSub /></Card>
      <Card className="p-3 sm:p-4"><Stat icon={<Target weight="duotone" />} label={t("offers.metric.winRate")} value={decided.length ? percent(won.length / decided.length * 100) : "—"} sub={t("offers.metric.winRateHint", { won: won.length, total: decided.length })} wrapSub /></Card>
    </div>
    <Card className="mt-5" data-testid="offers-list">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><AppleSegments label={t("nav.offers")} value={filter} onChange={setFilter} options={(["pipeline", "won", "lost", "all"] as const).map((value) => ({ value, label: t(`offers.filter.${value}`) }))} /><Input aria-label={t("offers.search")} placeholder={t("offers.search")} value={query} onChange={(e) => setQuery(e.target.value)} className="sm:max-w-72" /></div>
      {offers.length === 0 ? <EmptyState icon={<Tray />} title={t("offers.empty")} hint={t("offers.emptyHint")} /> : shown.length === 0 ? <EmptyState icon={<Tray />} title={t("offers.noMatch")} /> : <ul className="space-y-3">{shown.map(({ offer, stage, totals }) => (
        <li key={offer.id}><Link href={`/offers?offer=${encodeURIComponent(offer.id)}`} className="job-link block rounded-2xl border border-hairline p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="mb-1 text-xs text-fg-muted break-words">{offer.client}{offer.source ? ` · ${offer.source}` : ""}</p><h2 className="text-lg font-semibold tracking-tight break-words">{offer.title}</h2></div><ArrowRight aria-hidden className="mt-1 size-5 shrink-0 text-fg-subtle" /></div>
          <div className="my-3 flex flex-wrap gap-2"><StageBadge stage={stage} />{needsFollowUp(offer, today) && <span className="job-status" data-risk>{t("offers.followUp")}</span>}{offer.jobId && <span className="job-status" data-approved>{t("offers.converted")}</span>}</div>
          <div className="grid gap-3 text-sm min-[480px]:grid-cols-3"><div><p className="text-xs text-fg-muted">{t("offers.price")}</p><p className="tabular mt-1 font-medium">{totals.priceMinor ? money(totals.priceMinor, offer.currency) : "—"}</p></div><div><p className="text-xs text-fg-muted">{t("offers.received")}</p><p className="tabular mt-1 font-medium">{formatShortDay(locale, offer.receivedOn)}</p></div><div><p className="text-xs text-fg-muted">{t("jobs.margin")}</p><p className="tabular mt-1 font-medium">{percent(totals.marginPercent)}</p></div></div>
        </Link></li>))}</ul>}
    </Card>
  </Page></JobFrame>;
}

function InquiryTab({ offer }: { offer: Offer }) {
  const t = useT();
  const locale = useLocale();
  const editable = offer.status === "open";
  const [title, setTitle] = useState(offer.title);
  const [client, setClient] = useState(offer.client);
  const [source, setSource] = useState(offer.source ?? "");
  const [inquiry, setInquiry] = useState(offer.inquiry);
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    useStore.getState().updateOffer(offer.id, { title, client, source: source.trim() || undefined, inquiry });
    toast.success(t("offers.saved"));
  };
  if (!editable) return <Card data-testid="offer-inquiry"><CardHeader title={t("offers.inquiry")} /><p className="mb-3 text-xs text-fg-muted">{t("offers.received")}: {formatShortDay(locale, offer.receivedOn)}{offer.source ? ` · ${offer.source}` : ""}</p><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{offer.inquiry || "—"}</p><div className="mt-4"><DraftPanel kind="inquiry_reply" subject={offer.title} context={{ title: offer.title, client: offer.client, notes: offer.inquiry.slice(0, 1500), received: formatShortDay(locale, offer.receivedOn), replyBy: formatShortDay(locale, addDays(dayKey(), 3)) }} /></div></Card>;
  return <Card data-testid="offer-inquiry"><form onSubmit={save} className="space-y-4">
    <CardHeader title={t("offers.inquiry")} />
    <div className="grid gap-3 sm:grid-cols-2"><Field label={t("offers.title")}><Input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label={t("jobs.client")}><Input required maxLength={200} value={client} onChange={(e) => setClient(e.target.value)} /></Field></div>
    <Field label={t("offers.source")}><Input maxLength={200} value={source} onChange={(e) => setSource(e.target.value)} /></Field>
    <Field label={t("offers.inquiry")}><TextArea rows={6} maxLength={8000} value={inquiry} onChange={(e) => setInquiry(e.target.value)} /></Field>
    <p className="text-xs text-fg-muted">{t("offers.inquiryPrivate")}</p>
    <Button type="submit" isDisabled={!title.trim() || !client.trim()}>{t("offers.save")}</Button>
    <DraftPanel kind="inquiry_reply" subject={offer.title} context={{ title: offer.title, client: offer.client, notes: offer.inquiry.slice(0, 1500), received: formatShortDay(locale, offer.receivedOn), replyBy: formatShortDay(locale, addDays(dayKey(), 3)) }} />
  </form></Card>;
}

function ItemForms({ offer }: { offer: Offer }) {
  const t = useT();
  const [workTitle, setWorkTitle] = useState("");
  const [workHours, setWorkHours] = useState("");
  const [rate, setRate] = useState(offer.work.at(-1) ? String(offer.work.at(-1)!.rateMinor / 100) : "");
  const [expenseTitle, setExpenseTitle] = useState("");
  const [cost, setCost] = useState("");
  const [price, setPrice] = useState("");
  const addWork = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    useStore.getState().addOfferWork(offer.id, { title: workTitle, minutes: Math.round(numeric(workHours)! * 60), rateMinor: minor(rate)! });
    setWorkTitle(""); setWorkHours("");
  };
  const addExpense = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    useStore.getState().addOfferExpense(offer.id, { title: expenseTitle, costMinor: minor(cost) ?? 0, priceMinor: minor(price)! });
    setExpenseTitle(""); setCost(""); setPrice("");
  };
  return <div className="grid items-start gap-6 lg:grid-cols-2">
    <Card><form onSubmit={addWork} className="space-y-3" data-testid="offer-work-form"><CardHeader title={t("offers.addWork")} />
      <Field label={t("offers.item")}><Input required maxLength={200} value={workTitle} onChange={(e) => setWorkTitle(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3"><NumberField label={t("offers.hours")} value={workHours} onChange={setWorkHours} step="0.25" min={0.25} max={100000} required /><NumberField label={`${t("offers.rate")} (${offer.currency})`} value={rate} onChange={setRate} max={1000000} required /></div>
      <Button type="submit" variant="secondary" isDisabled={!workTitle.trim() || !(Number(workHours) > 0) || rate === ""}><Plus />{t("offers.addWork")}</Button>
    </form></Card>
    <Card><form onSubmit={addExpense} className="space-y-3" data-testid="offer-expense-form"><CardHeader title={t("offers.addExpense")} />
      <Field label={t("offers.item")}><Input required maxLength={200} value={expenseTitle} onChange={(e) => setExpenseTitle(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3"><NumberField label={`${t("offers.cost")} (${offer.currency})`} value={cost} onChange={setCost} /><NumberField label={`${t("offers.price")} (${offer.currency})`} value={price} onChange={setPrice} required /></div>
      <Button type="submit" variant="secondary" isDisabled={!expenseTitle.trim() || price === ""}><Plus />{t("offers.addExpense")}</Button>
    </form></Card>
  </div>;
}

function TermsForm({ offer }: { offer: Offer }) {
  const t = useT();
  const [scope, setScope] = useState(offer.scope);
  const [buffer, setBuffer] = useState(String(offer.contingencyPercent));
  const [discount, setDiscount] = useState(String(offer.discountPercent));
  const [costRate, setCostRate] = useState(offer.costRateMinor === undefined ? "" : String(offer.costRateMinor / 100));
  const [delivery, setDelivery] = useState(offer.deliveryDays === undefined ? "" : String(offer.deliveryDays));
  const [validUntil, setValidUntil] = useState(offer.validUntil ?? "");
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    useStore.getState().updateOffer(offer.id, { scope, contingencyPercent: Math.round(numeric(buffer) ?? 0), discountPercent: Math.round(numeric(discount) ?? 0), costRateMinor: minor(costRate), deliveryDays: numeric(delivery) === undefined ? undefined : Math.round(numeric(delivery)!), validUntil: validUntil || undefined });
    toast.success(t("offers.saved"));
  };
  return <Card><form onSubmit={save} className="space-y-4" data-testid="offer-terms"><CardHeader title={t("offers.terms")} />
    <Field label={t("jobs.scope")}><TextArea rows={4} maxLength={8000} value={scope} placeholder={t("offers.scopeHint")} onChange={(e) => setScope(e.target.value)} /></Field>
    <div className="grid gap-3 sm:grid-cols-3"><NumberField label={t("offers.buffer")} value={buffer} onChange={setBuffer} step="1" max={100} /><NumberField label={t("offers.discount")} value={discount} onChange={setDiscount} step="1" max={100} /><NumberField label={`${t("jobs.rate")} (${offer.currency})`} value={costRate} onChange={setCostRate} max={1000000} /></div>
    <p className="text-xs text-fg-muted">{t("offers.bufferHint")}</p>
    <div className="grid gap-3 sm:grid-cols-2"><NumberField label={t("offers.delivery")} value={delivery} onChange={setDelivery} step="1" max={3650} /><Field label={t("offers.validUntil")}><CalendarPicker value={validUntil} onChange={setValidUntil} /></Field></div>
    <Button type="submit">{t("offers.save")}</Button>
  </form></Card>;
}

function CalculationTab({ offer }: { offer: Offer }) {
  const t = useT();
  const { money, hours, percent } = useJobFormat();
  const q = offerTotals(offer);
  const editable = offer.status === "open";
  const remove = (itemId: string) => useStore.getState().removeOfferItem(offer.id, itemId);
  return <div className="space-y-6">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="offer-totals">
      <Metric label={t("offers.price")} value={money(q.priceMinor, offer.currency)} detail={q.discountMinor ? `${t("offers.discount")}: −${money(q.discountMinor, offer.currency)}` : t("offers.noVat")} />
      <Metric label={t("offers.plannedTime")} value={hours(q.plannedMinutes)} detail={offer.contingencyPercent ? `${hours(q.baseMinutes)} + ${offer.contingencyPercent} %` : undefined} />
      <Metric label={t("jobs.margin")} value={percent(q.marginPercent)} danger={(q.marginMinor ?? 0) < 0} detail={q.marginMinor === undefined ? t("offers.costUnknown") : money(q.marginMinor, offer.currency)} />
      <Metric label={t("offers.effectiveRate")} value={q.hourlyMinor === undefined ? "—" : `${money(q.hourlyMinor, offer.currency)}/h`} detail={t("offers.effectiveRateHint")} />
    </div>
    <Card data-testid="offer-items"><CardHeader title={t("offers.items")} />
      {offer.work.length + offer.expenses.length === 0 ? <EmptyState icon={<Plus />} title={t("offers.noItems")} hint={t("offers.noItemsHint")} /> : <ul className="divide-y divide-hairline">
        {offer.work.map((w) => <li key={w.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{w.title}</p><p className="tabular mt-1 text-xs text-fg-muted">{hours(w.minutes)} × {money(w.rateMinor, offer.currency)}/h = {money(Math.round(w.minutes * w.rateMinor / 60), offer.currency)}</p></div>{editable && <Button isIconOnly size="sm" variant="tertiary" aria-label={`${t("offers.removeItem")} ${w.title}`} onPress={() => remove(w.id)}><Trash /></Button>}</li>)}
        {offer.expenses.map((e) => <li key={e.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{e.title}</p><p className="tabular mt-1 text-xs text-fg-muted">{t("offers.cost")}: {money(e.costMinor, offer.currency)} · {t("offers.price")}: {money(e.priceMinor, offer.currency)}</p></div>{editable && <Button isIconOnly size="sm" variant="tertiary" aria-label={`${t("offers.removeItem")} ${e.title}`} onPress={() => remove(e.id)}><Trash /></Button>}</li>)}
      </ul>}
    </Card>
    {editable ? <><ItemForms offer={offer} /><TermsForm offer={offer} /></> : <p className="text-xs text-fg-muted">{t("offers.locked")}</p>}
  </div>;
}

function Decision({ offer }: { offer: Offer }) {
  const t = useT();
  const [note, setNote] = useState("");
  const decide = (status: "approved" | "declined") => { useStore.getState().decideOffer(offer.id, status, note); toast.success(t(status === "approved" ? "offers.approvedToast" : "offers.declinedToast")); };
  return <Card data-testid="offer-decision"><CardHeader title={t("offers.decision")} />
    <Field label={t("offers.decisionNote")}><TextArea rows={2} maxLength={2000} placeholder={t("offers.decisionHint")} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    <div className="mt-4 flex flex-wrap gap-2"><Button isDisabled={!note.trim()} onPress={() => decide("approved")}>{t("offers.approve")}</Button><Button variant="secondary" isDisabled={!note.trim()} onPress={() => decide("declined")}>{t("offers.decline")}</Button><Button variant="tertiary" onPress={() => useStore.getState().reviseOffer(offer.id)}>{t("offers.revise")}</Button></div>
  </Card>;
}

function OfferTab({ offer }: { offer: Offer }) {
  const today = dayKey();
  const t = useT();
  const locale = useLocale();
  const go = useGo();
  const jobExists = useStore((s) => !!offer.jobId && s.jobs.some((j) => j.id === offer.jobId));
  const text = offerClientText(offer, locale);
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `quote-${offer.id}.txt` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const contracts = useStore((s) => s.contracts);
  const linkedContract = contracts.find((c) => c.offerIds.includes(offer.id));
  const draftContract = () => {
    const c = useStore.getState().draftContractFromOffer(offer.id);
    if (c) { toast.success(t("ofv.contract.done")); go("/contracts"); }
  };
  const convert = () => {
    const job = useStore.getState().convertOffer(offer.id);
    if (job) { toast.success(t("offers.convertedToast")); go(`/jobs?job=${encodeURIComponent(job.id)}`); }
  };
  return <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
    <Card data-testid="offer-client-text"><CardHeader title={t("offers.clientText")} /><p className="mb-4 text-xs leading-relaxed text-fg-muted">{t("offers.clientHint")}</p><pre className="job-brief rounded-xl bg-fill p-4 text-xs leading-relaxed">{text}</pre>
      <div className="mt-4 flex flex-wrap gap-2"><Button variant="secondary" onPress={download}><DownloadSimple />{t("offers.download")}</Button><Button variant="tertiary" onPress={async () => { try { await navigator.clipboard.writeText(text); toast.success(t("jobs.copied")); } catch { toast.error(t("jobs.copyFailed")); } }}>{t("offers.copy")}</Button></div></Card>
    <div className="space-y-6">
      {offer.status === "open" && <Card><CardHeader title={t("offers.send")} /><p className="mb-4 text-xs leading-relaxed text-fg-muted">{t(canSendOffer(offer) ? "offers.sendHint" : "offers.sendBlocked")}</p>{offer.validUntil && offer.validUntil < dayKey() && <p className="mb-4 text-xs leading-relaxed text-warning" data-testid="offer-send-expired">{t("offers.sendExpired")}</p>}<Button isDisabled={!canSendOffer(offer)} onPress={() => { useStore.getState().sendOffer(offer.id); toast.success(t("offers.sentToast")); }}>{t("offers.markSent")}</Button></Card>}
      {offer.status === "sent" && <Decision offer={offer} />}
      {(offer.status === "open" || offer.status === "sent") && offer.inquiry.trim() && <Card><CardHeader title={t("voice.draft.inquiry_reply")} /><DraftPanel kind="inquiry_reply" subject={`Re: ${offer.title}`} context={{ title: offer.title, client: offer.client, inquiry: offer.inquiry.slice(0, 2000), replyBy: formatShortDay(locale, addDays(today, 2)) }} /></Card>}
      {offer.status === "sent" && <Card><CardHeader title={t("voice.draft.quote_followup")} /><DraftPanel kind="quote_followup" subject={offer.title} context={{ title: offer.title, client: offer.client, quote: offerClientText(offer, locale).slice(0, 2000), sentAt: offer.sentAt ? formatShortDay(locale, dayKey(new Date(offer.sentAt))) : "", validUntil: offer.validUntil ? formatShortDay(locale, offer.validUntil) : (locale === "cs" ? "bez termínu" : "no expiry set") }} /></Card>}
      {(offer.status === "approved" || offer.status === "declined") && <Card data-testid="offer-outcome"><CardHeader title={t(`offers.stage.${offer.status}`)} /><p className="whitespace-pre-wrap break-words text-sm">{offer.decisionNote}</p><p className="mt-2 text-xs text-fg-subtle">{formatShortDay(locale, dayKey(new Date(offer.decidedAt!)))}</p>
        {offer.status === "approved" && (offer.jobId ? <div className="mt-4">{jobExists ? <Link href={`/jobs?job=${encodeURIComponent(offer.jobId)}`} className="text-sm text-accent-text underline">{t("offers.openJob")}</Link> : <p className="text-xs text-fg-muted">{t("offers.jobRemoved")}</p>}</div>
          : <div className="mt-4"><p className="mb-3 text-xs text-fg-muted">{t("offers.convertHint")}</p><Button isDisabled={!offerToJob(offer, dayKey())} onPress={convert}>{t("offers.convert")}</Button></div>)}
        {offer.status === "approved" && <div className="mt-3">{linkedContract ? <Link href="/contracts" className="text-sm text-accent-text underline">{t("ofv.contract.open")}</Link> : <Button variant="tertiary" onPress={draftContract}>{t("ofv.contract.create")}</Button>}</div>}
      </Card>}
    </div>
  </div>;
}

function OfferDetail({ id }: { id: string }) {
  const t = useT();
  const go = useGo();
  const offer = useStore((s) => s.offers.find((o) => o.id === id));
  const [tab, setTab] = useState<"inquiry" | "calculation" | "offer">(offer && offer.work.length + offer.expenses.length ? "calculation" : "inquiry");
  if (!offer) return <JobFrame><Page title={t("offers.notFound")}><Link href="/offers" className="text-accent-text underline">{t("offers.back")}</Link></Page></JobFrame>;
  return <JobFrame><Page title={offer.title} subtitle={offer.client.trim() ? <ClientLink name={offer.client} /> : undefined} actions={<StageBadge stage={offerStage(offer, dayKey())} />}>
    <Link href="/offers" className="mb-4 inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4" />{t("offers.back")}</Link>
    <div className="mb-5"><AppleSegments label={offer.title} value={tab} onChange={setTab} options={(["inquiry", "calculation", "offer"] as const).map((value) => ({ value, label: t(`offers.tab.${value}`) }))} /></div>
    {tab === "inquiry" ? <InquiryTab key={offer.updatedAt} offer={offer} /> : tab === "calculation" ? <CalculationTab offer={offer} /> : <OfferTab offer={offer} />}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4"><p className="text-xs text-fg-subtle">{t("jobs.local")}</p><Button variant="tertiary" className="text-danger" onPress={() => { useStore.getState().deleteOffer(offer.id); go("/offers"); toast(t("offers.removed"), { action: { label: t("common.undo"), onClick: () => { useStore.getState().restoreOffer(offer); go(`/offers?offer=${encodeURIComponent(offer.id)}`); } } }); }}><Trash />{t("offers.delete")}</Button></div>
  </Page></JobFrame>;
}

export function OffersView() {
  const id = useSearchParams().get("offer");
  return id ? <OfferDetail key={id} id={id} /> : <OffersOverview />;
}
