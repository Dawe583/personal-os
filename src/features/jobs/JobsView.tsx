"use client";

import { ShellLink as Link } from "@/components/shell/ShellLink";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@heroui/react/button";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { TextArea } from "@heroui/react/textarea";
import { ArrowRight, Hourglass, Plus, Stack, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Card, EmptyState, Field, Stat } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { matches } from "@/lib/domain";
import { JOB_CURRENCIES, jobBudget } from "@/lib/jobs";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { toast } from "sonner";
import { APPLE_THEME, AppleSelect, AppleSegments, ClientPicker, JobFrame, JobStatus, NumberField, minor, numeric, useJobFormat, navigateJobOffline } from "./ui";
import { JobDetail } from "./JobDetail";

function CreateJob({ onCreated, close }: { onCreated: (id: string) => void; close: () => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [price, setPrice] = useState("");
  const [hours, setHours] = useState("");
  const [rate, setRate] = useState("");
  const [expenses, setExpenses] = useState("0");
  const [scope, setScope] = useState("");
  const [due, setDue] = useState("");
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [currency, setCurrency] = useState<string>(JOB_CURRENCIES.includes(budgetCurrency as typeof JOB_CURRENCIES[number]) ? budgetCurrency : "CZK");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (numeric(hours) === undefined || minor(price) === undefined) return;
    const job = useStore.getState().addJob({ title, client, currency, baselinePriceMinor: minor(price)!, baselineMinutes: Math.round(numeric(hours)! * 60), baselineScope: scope.trim(), directCostMinor: minor(expenses)!, ...(due ? { baselineDue: due } : {}), ...(minor(rate) === undefined ? {} : { costRateMinor: minor(rate) }) });
    if (job) { toast.success(t("jobs.created")); onCreated(job.id); }
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><Stack /></Modal.Icon><Modal.Heading>{t("jobs.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <Field label={t("jobs.title")}><Input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <ClientPicker label={t("jobs.client")} value={client} onChange={setClient} clients={[...new Set(jobs.map((j) => j.client))]} />
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3"><NumberField label={t("jobs.price")} value={price} onChange={setPrice} required /><AppleSelect label={t("jobs.currency")} value={currency} onChange={setCurrency} options={JOB_CURRENCIES} /></div>
      <div className="grid gap-3 sm:grid-cols-2"><NumberField label={t("jobs.hours")} value={hours} onChange={setHours} step="0.25" max={100000} min={0.25} required /><NumberField label={t("jobs.rate")} value={rate} onChange={setRate} max={1000000} /></div>
      <p className="text-xs text-fg-muted">{t("jobs.rateHint")}</p>
      <NumberField label={`${t("jobs.baselineDirect")} (${currency})`} value={expenses} onChange={setExpenses} required />
      <Field label={t("jobs.scope")}><TextArea required rows={3} value={scope} maxLength={8000} onChange={(e) => setScope(e.target.value)} /></Field>
      <Field label={t("jobs.due")}><CalendarPicker value={due} onChange={setDue} /></Field>
      <p className="text-xs text-fg-muted">{t("jobs.baselineHint")}</p>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="tertiary" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!title.trim() || !client.trim() || !scope.trim() || price === "" || !(Number(hours) > 0)}>{t("jobs.create")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function JobsOverview() {
  const t = useT();
  const router = useRouter();
  const jobs = useStore((s) => s.jobs);
  const { money, hours } = useJobFormat();
  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const budgets = useMemo(() => jobs.map((job) => ({ job, budget: jobBudget(job) })), [jobs]);
  const active = budgets.filter(({ job }) => job.status === "active");
  const shown = budgets.filter(({ job }) => (filter === "all" || job.status === filter) && matches(`${job.title} ${job.client}`, query))
    .sort((a, b) => Number(b.budget.atRisk) - Number(a.budget.atRisk) || b.job.updatedAt.localeCompare(a.job.updatedAt));
  return <JobFrame><Page title={t("nav.jobs")} subtitle={t("jobs.subtitle")} hideActionsOnMobile hideCaptureOnMobile mobileActions={<Button isIconOnly aria-label={t("jobs.new")} onPress={() => setAdding(true)}><Plus /></Button>} actions={
    <Modal isOpen={adding} onOpenChange={setAdding}><Button onPress={() => setAdding(true)}><Plus />{t("jobs.new")}</Button><Modal.Backdrop className={APPLE_THEME}><Modal.Container><CreateJob close={() => setAdding(false)} onCreated={(id) => { setAdding(false); const href = `/jobs?job=${encodeURIComponent(id)}`; if (!navigateJobOffline(href)) router.push(href); }} /></Modal.Container></Modal.Backdrop></Modal>
  }>
    <div className="compact-overview grid grid-cols-2 gap-3 sm:grid-cols-3"><Card className="p-3 sm:p-4"><Stat icon={<Stack weight="duotone" />} label={t("jobs.active")} value={active.length} /></Card><Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("jobs.risk")} value={active.filter(({ budget }) => budget.atRisk).length} /></Card><Card className="p-3 sm:p-4"><Stat icon={<Hourglass weight="duotone" />} wrapLabel label={t("jobs.pending")} value={active.reduce((sum, { budget }) => sum + budget.pending, 0)} /></Card></div>
    <Card className="mt-5" data-testid="jobs-list">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><AppleSegments label={t("nav.jobs")} value={filter} onChange={setFilter} options={(["active", "completed", "all"] as const).map((value) => ({ value, label: t(`jobs.${value}`) }))} /><Input aria-label={t("jobs.search")} placeholder={t("jobs.search")} value={query} onChange={(e) => setQuery(e.target.value)} className="sm:max-w-72" /></div>
      {jobs.length === 0 ? <EmptyState icon={<Stack />} title={t("jobs.empty")} hint={t("jobs.emptyHint")} /> : shown.length === 0 ? <EmptyState icon={<Stack />} title={t("jobs.noMatch")} /> : <ul className="space-y-3">{shown.map(({ job, budget: b }) => {
        return <li key={job.id}><Link href={`/jobs?job=${encodeURIComponent(job.id)}`} className="job-link block rounded-2xl border border-hairline p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="mb-1 text-xs text-fg-muted break-words">{job.client}</p><h2 className="text-lg font-semibold tracking-tight break-words">{job.title}</h2></div><ArrowRight aria-hidden className="mt-1 size-5 shrink-0 text-fg-subtle" /></div>
          <div className="my-3 flex flex-wrap gap-2"><JobStatus job={job} />{b.pending > 0 && <span className="job-status">{t("jobs.pending")} · {b.pending}</span>}</div>
          <div className="grid gap-3 text-sm min-[480px]:grid-cols-3"><div><p className="text-xs text-fg-muted">{t("jobs.confirmed")}</p><p className="tabular mt-1 font-medium">{money(b.priceMinor, job.currency)}</p></div><div><p className="text-xs text-fg-muted">{t("jobs.forecast")}</p><p className="tabular mt-1 font-medium">{hours(b.forecastMinutes)} / {hours(b.plannedMinutes)}</p></div><div><p className="text-xs text-fg-muted">{t("jobs.margin")}</p><p className="tabular mt-1 font-medium">{money(b.marginMinor, job.currency)}</p></div></div>
        </Link></li>;
      })}</ul>}
    </Card>
    <p className="mt-4 text-xs text-fg-subtle">{t("jobs.local")}</p>
  </Page></JobFrame>;
}

/** One precached route also opens brand-new jobs while entirely offline. */
export function JobsView() {
  const params = useSearchParams();
  const id = params.get("job");
  return id ? <JobDetail key={id} id={id} /> : <JobsOverview />;
}
