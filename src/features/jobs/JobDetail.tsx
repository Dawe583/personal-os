"use client";

import { ShellLink as Link } from "@/components/shell/ShellLink";
import { ClientLink } from "@/features/clients/ClientLink";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@heroui/react/button";
import { Input } from "@heroui/react/input";
import { TextArea } from "@heroui/react/textarea";
import { ArrowLeft, DownloadSimple, Plus, Rocket, Trash } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Card, CardHeader, EmptyState, Field, ProgressBar } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { downloadCsv } from "@/lib/csv";
import { dayKey } from "@/lib/dates";
import { formatShortDay } from "@/lib/format";
import { jobBudget, jobClientSummary, jobWorkCsv, MAX_JOB_CHANGES, MAX_JOB_WORK, parseJobWorkCsv, previewJobWork, realJobDay, type WorkMapping } from "@/lib/jobs";
import { useLocale, useT } from "@/lib/i18n";
import { ruleFor } from "@/lib/taxes/rules";
import { jobDriveMinor } from "@/lib/trips";
import { useStore } from "@/lib/store";
import type { Job, JobChange } from "@/lib/types";
import { toast } from "sonner";
import { AppleSelect, AppleSegments, JobFrame, JobStatus, Metric, NumberField, minor, numeric, useJobFormat, navigateJobOffline } from "./ui";

function ForecastForm({ job }: { job: Job }) {
  const t = useT();
  const [remaining, setRemaining] = useState(job.remainingMinutes === undefined ? "" : String(job.remainingMinutes));
  const [rate, setRate] = useState(job.costRateMinor === undefined ? "" : String(job.costRateMinor / 100));
  const [expenses, setExpenses] = useState(String(job.directCostMinor / 100));
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    useStore.getState().updateJob(job.id, { remainingMinutes: numeric(remaining), costRateMinor: minor(rate), directCostMinor: minor(expenses)! });
    toast.success(t("jobs.saved"));
  };
  return <form onSubmit={save} className="space-y-4">
    <h2 className="font-semibold">{t("jobs.estimate")}</h2><p className="text-xs leading-relaxed text-fg-muted">{t("jobs.estimateHint")}</p>
    <NumberField label={t("jobs.remaining")} value={remaining} onChange={setRemaining} step="1" max={6000000} />
    <NumberField label={`${t("jobs.rate")} (${job.currency})`} value={rate} onChange={setRate} max={1000000} />
    <p className="text-xs text-fg-subtle">{t("jobs.rateHint")}</p>
    <NumberField label={`${t("jobs.direct")} (${job.currency})`} value={expenses} onChange={setExpenses} required />
    <Button type="submit" isDisabled={expenses === ""}>{t("jobs.save")}</Button>
  </form>;
}

function Budget({ job }: { job: Job }) {
  const t = useT();
  const locale = useLocale();
  const { money, hours, percent } = useJobFormat();
  const b = jobBudget(job);
  const tracked = useStore((s) => s.timeEntries).filter((e) => e.jobId === job.id).reduce((sum, e) => sum + e.minutes, 0);
  const trips = useStore((s) => s.trips);
  const vehicles = useStore((s) => s.vehicles);
  const drive = jobDriveMinor(trips, vehicles, ruleFor(new Date().getFullYear())?.mileage, job.id);
  return <>
    <div className="grid gap-3 sm:grid-cols-3" data-testid="job-metrics">
      <Metric label={t("jobs.confirmed")} value={money(b.priceMinor, job.currency)} detail={t("jobs.price")} />
      <Metric label={t("jobs.forecast")} value={hours(b.forecastMinutes)} danger={(b.overMinutes ?? 0) > 0} detail={b.forecastMinutes === undefined ? t("jobs.unknown") : `${t("jobs.plan")}: ${hours(b.plannedMinutes)}`} />
      <Metric label={t("jobs.margin")} value={percent(b.marginPercent)} danger={(b.marginMinor ?? 0) < 0} detail={b.marginMinor === undefined ? t("jobs.unknown") : money(b.marginMinor, job.currency)} />
    </div>
    <Card className="mt-4" data-testid="job-progress">
      <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm"><span>{t("jobs.used")}: <strong className="tabular">{hours(b.actualMinutes)}</strong> / {hours(b.plannedMinutes)}</span>{(b.overMinutes ?? 0) > 0 && <span className="text-danger">{t("jobs.over", { hours: (b.overMinutes! / 60).toLocaleString(locale, { maximumFractionDigits: 2 }) })}</span>}</div>
      <ProgressBar label={t("jobs.used")} value={Math.min(1, b.actualMinutes / b.plannedMinutes)} color={b.atRisk ? "var(--danger)" : "var(--accent)"} />
      {tracked > 0 && <p className="mt-3 text-sm text-fg-muted">{t("time.jobTracked")}: <strong className="tabular">{hours(tracked)}</strong> / {hours(job.baselineMinutes)}{tracked > job.baselineMinutes && <span className="text-danger"> · {t("time.jobTrackedOver")}</span>}</p>}
      {drive.km > 0 && <p className="mt-2 text-sm text-fg-muted" data-testid="job-drive">{t("jobs.drive", { km: drive.km, cost: money(drive.minor, "CZK") })}</p>}
      <p className="mt-3 text-xs text-fg-muted">{t("jobs.marginHint")}</p>
    </Card>
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.15fr_1fr]">
      <Card className="job-baseline"><CardHeader title={t("jobs.original")} />
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{job.baselineScope}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm"><div><dt className="text-xs text-fg-muted">{t("jobs.price")}</dt><dd className="tabular mt-1 font-medium">{money(job.baselinePriceMinor, job.currency)}</dd></div><div><dt className="text-xs text-fg-muted">{t("jobs.hours")}</dt><dd className="tabular mt-1">{hours(job.baselineMinutes)}</dd></div>{job.baselineDue && <div><dt className="text-xs text-fg-muted">{t("jobs.due")}</dt><dd className="mt-1">{formatShortDay(locale, job.baselineDue)}</dd></div>}{b.due && <div><dt className="text-xs text-fg-muted">{t("jobs.revisedDue")}</dt><dd className="mt-1">{formatShortDay(locale, b.due)}</dd></div>}</dl>
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm"><div><dt className="text-xs text-fg-muted">{t("jobs.baselineRate")}</dt><dd className="tabular mt-1">{money(job.baselineCostRateMinor, job.currency)}</dd></div><div><dt className="text-xs text-fg-muted">{t("jobs.baselineDirect")}</dt><dd className="tabular mt-1">{money(job.baselineDirectCostMinor, job.currency)}</dd></div></dl>
        <p className="mt-5 text-xs leading-relaxed text-fg-subtle">{t("jobs.baselineHint")}</p>
      </Card>
      <Card><ForecastForm key={`${job.id}:${job.estimateUpdatedAt ?? ""}:${job.costRateMinor}:${job.directCostMinor}`} job={job} />{job.status === "completed" && <p className="mt-3 text-xs text-fg-muted">{t("jobs.completedHint")}</p>}{job.estimateUpdatedAt && <p className="mt-3 text-xs text-fg-subtle">{t("jobs.estimateUpdated", { date: new Date(job.estimateUpdatedAt).toLocaleString(locale) })}</p>}</Card>
    </div>
  </>;
}

function WorkImport({ job }: { job: Job }) {
  const t = useT();
  const [csv, setCsv] = useState("");
  const [mapping, setMapping] = useState<WorkMapping>({ date: 0, minutes: 1, note: 2 });
  const header = useMemo(() => parseJobWorkCsv(csv)?.[0] ?? [], [csv]);
  const options = header.map((name, i) => `${i}: ${name || t("jobs.column", { number: i + 1 })}`);
  const preview = useMemo(() => previewJobWork(csv, mapping, job.work), [csv, mapping, job.work]);
  const overCapacity = job.work.length + preview.entries.length > MAX_JOB_WORK;
  const changeCsv = (text: string) => { setCsv(text); };
  const commit = () => {
    const current = useStore.getState().jobs.find((j) => j.id === job.id);
    if (!current) return;
    const next = previewJobWork(csv, mapping, current.work);
    if (!next.entries.length || current.work.length + next.entries.length > MAX_JOB_WORK) return;
    useStore.getState().addJobWork(job.id, next.entries);
    setCsv("");
    toast.success(t("jobs.workAdded"));
  };
  return <details className="rounded-2xl border border-hairline p-4">
    <summary className="cursor-pointer text-sm font-medium">{t("jobs.import")}</summary>
    <div className="mt-4 space-y-4"><p className="text-xs leading-relaxed text-fg-muted">{t("jobs.importHint")}</p>
      <Input aria-label={t("jobs.import")} type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file && file.size <= 1000000) changeCsv(await file.text()); else if (file) toast.error(t("jobs.csvLimit")); e.target.value = ""; }} />
      <Field label={t("jobs.csv")}><TextArea rows={4} maxLength={1000000} value={csv} onChange={(e) => changeCsv(e.target.value)} placeholder={'date,minutes,note\n2026-11-01,60,Design'} /></Field>
      {preview.malformed && <p role="alert" className="text-xs text-danger">{t("jobs.csvMalformed")}</p>}
      {header.length > 0 && <>
        <div className="grid gap-3 sm:grid-cols-3">{(["date", "minutes", "note"] as const).map((field) => <AppleSelect key={field} label={t(`jobs.${field}`)} options={field === "note" ? [`-1: ${t("jobs.noColumn")}`, ...options] : options} value={options[mapping[field]] ?? (field === "note" ? `-1: ${t("jobs.noColumn")}` : options[0])} onChange={(value) => setMapping({ ...mapping, [field]: Number(value.split(":")[0]) })} />)}</div>
        <p role="status" className="text-xs text-fg-muted">{t("jobs.preview", { count: preview.entries.length, duplicates: preview.duplicates, invalid: preview.invalid })}</p>
        {preview.entries.length > 0 && <ul className="max-h-48 overflow-y-auto rounded-xl bg-fill p-3 text-xs">{preview.entries.slice(0, 20).map((w, i) => <li key={i} className="py-1 break-words">{w.date} · {w.minutes} min · {w.note}</li>)}</ul>}
        {preview.entries.length > 20 && <p className="text-xs text-fg-subtle">{t("jobs.previewLimit")}</p>}
        {overCapacity && <p className="text-xs text-danger">{t("jobs.capacity")}</p>}
        <Button onPress={commit} isDisabled={!preview.entries.length || overCapacity}>{t("jobs.importCommit")}</Button>
      </>}
    </div>
  </details>;
}

function WorkLog({ job }: { job: Job }) {
  const t = useT();
  const locale = useLocale();
  const { money, hours } = useJobFormat();
  const [date, setDate] = useState(dayKey());
  const [duration, setDuration] = useState("");
  const [note, setNote] = useState("");
  const log = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!realJobDay(date) || !duration) return;
    useStore.getState().addJobWork(job.id, [{ date, minutes: Number(duration), note }]);
    setDuration(""); setNote(""); toast.success(t("jobs.workAdded"));
  };
  return <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.15fr]">
    <Card><form onSubmit={log} className="space-y-4"><h2 className="font-semibold">{t("jobs.addWork")}</h2><div className="grid gap-3 sm:grid-cols-2"><Field label={t("jobs.date")}><CalendarPicker value={date} required onChange={setDate} /></Field><NumberField label={t("jobs.minutes")} value={duration} onChange={setDuration} min={1} max={1440} step="1" required /></div><Field label={t("jobs.note")}><TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} /></Field><p className="text-xs text-fg-muted">{t("jobs.recordedRate")}: {money(job.costRateMinor, job.currency)}</p><Button type="submit" isDisabled={!date || !duration || job.work.length >= MAX_JOB_WORK}><Plus />{t("jobs.addWork")}</Button></form><div className="mt-5"><WorkImport job={job} /></div></Card>
    <Card><CardHeader title={t("jobs.work")} action={<Button size="sm" variant="secondary" onPress={() => downloadCsv(`job-${job.id}-internal-work.csv`, jobWorkCsv(job))}><DownloadSimple />{t("jobs.exportWork")}</Button>} />
      <p className="mb-4 text-xs text-fg-muted">{t("jobs.exportHint")}</p>
      {job.work.length === 0 ? <EmptyState icon={<Plus />} title={t("jobs.noWork")} /> : <ul className="divide-y divide-hairline">{[...job.work].reverse().map((w) => <li key={w.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="tabular text-sm font-medium">{formatShortDay(locale, w.date)} · {hours(w.minutes)}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-fg-muted">{w.note}</p><p className="mt-1 text-xs text-fg-subtle">{t("jobs.recordedRate")}: {money(w.costRateMinor, job.currency)}</p></div><Button isIconOnly size="sm" variant="tertiary" aria-label={`${t("jobs.removeWork")} ${w.date}`} onPress={() => { useStore.getState().deleteJobWork(job.id, w.id); toast(t("jobs.removeEntry"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreJobWork(job.id, w) } }); }}><Trash /></Button></li>)}</ul>}
    </Card>
  </div>;
}

function ChangeDecision({ job, change }: { job: Job; change: JobChange }) {
  const t = useT();
  const [evidence, setEvidence] = useState("");
  return <div className="mt-4 space-y-3"><p className="text-xs leading-relaxed text-fg-muted">{t("jobs.decisionHint")}</p><Field label={t("jobs.decision")}><TextArea value={evidence} onChange={(e) => setEvidence(e.target.value)} maxLength={2000} rows={2} /></Field><div className="flex flex-wrap gap-2"><Button size="sm" isDisabled={!evidence.trim()} onPress={() => useStore.getState().decideJobChange(job.id, change.id, "approved", evidence)}>{t("jobs.approve")}</Button><Button size="sm" variant="secondary" isDisabled={!evidence.trim()} onPress={() => useStore.getState().decideJobChange(job.id, change.id, "rejected", evidence)}>{t("jobs.reject")}</Button><Button size="sm" variant="tertiary" onPress={() => useStore.getState().deleteJobChange(job.id, change.id)}>{t("jobs.cancelProposal")}</Button></div></div>;
}

function Changes({ job }: { job: Job }) {
  const t = useT();
  const locale = useLocale();
  const { money, hours } = useJobFormat();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("0");
  const [delay, setDelay] = useState("0");
  const propose = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    useStore.getState().addJobChange(job.id, { title, priceMinor: minor(price)!, minutes: Number(duration), delayDays: Number(delay) });
    setTitle(""); setPrice(""); setDuration("0"); setDelay("0");
  };
  return <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.15fr]">
    <div className="space-y-4"><Card><form onSubmit={propose} className="space-y-4"><h2 className="font-semibold">{t("jobs.addChange")}</h2><Field label={t("jobs.changeTitle")}><Input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field><NumberField label={`${t("jobs.price")} (${job.currency})`} value={price} onChange={setPrice} required /><NumberField label={t("jobs.extraMinutes")} value={duration} onChange={setDuration} max={6000000} step="1" required /><NumberField label={t("jobs.delay")} value={delay} onChange={setDelay} max={3650} step="1" required /><Button type="submit" isDisabled={!title.trim() || price === "" || job.changes.length >= MAX_JOB_CHANGES}><Plus />{t("jobs.addChange")}</Button></form></Card><ClientOutput job={job} /></div>
    <Card><CardHeader title={t("jobs.changes")} />{job.changes.length === 0 ? <EmptyState icon={<Plus />} title={t("jobs.noChanges")} /> : <ul className="space-y-4">{job.changes.map((change) => <li key={change.id} className="rounded-2xl border border-hairline p-4" data-testid="job-change"><div className="flex flex-wrap items-start justify-between gap-2"><h3 className="min-w-0 break-words text-sm font-semibold">{change.title}</h3><span className="job-status" data-approved={change.status === "approved"}>{t(`jobs.${change.status}`)}</span></div><p className="tabular mt-2 text-sm text-fg-muted">{money(change.priceMinor, job.currency)} · {hours(change.minutes)} · +{change.delayDays} {t("jobs.calendarDays")}</p>{change.status === "proposed" ? <ChangeDecision job={job} change={change} /> : <div className="mt-3 text-xs text-fg-muted"><p className="whitespace-pre-wrap break-words">{change.decisionNote}</p><p className="mt-1">{new Date(change.decidedAt!).toLocaleString(locale)}</p></div>}</li>)}</ul>}</Card>
  </div>;
}

function ClientOutput({ job }: { job: Job }) {
  const t = useT();
  const locale = useLocale();
  const brief = jobClientSummary(job, locale);
  const download = () => {
    const url = URL.createObjectURL(new Blob([brief], { type: "text/plain;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `job-${job.id}-client-brief.txt` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return <Card data-testid="job-client-output"><CardHeader title={t("jobs.clientOutput")} /><p className="mb-4 text-xs leading-relaxed text-fg-muted">{t("jobs.clientHint")}</p><pre className="job-brief rounded-xl bg-fill p-4 text-xs leading-relaxed">{brief}</pre><div className="mt-4 flex flex-wrap gap-2"><Button variant="secondary" onPress={download}><DownloadSimple />{t("jobs.download")}</Button><Button variant="tertiary" onPress={async () => { try { await navigator.clipboard.writeText(brief); toast.success(t("jobs.copied")); } catch { toast.error(t("jobs.copyFailed")); } }}>{t("jobs.copy")}</Button></div></Card>;
}

export function JobDetail({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const go = (href: string) => { if (!navigateJobOffline(href)) router.push(href); };
  const job = useStore((s) => s.jobs.find((j) => j.id === id));
  const [tab, setTab] = useState<"budget" | "work" | "changes">("budget");
  if (!job) return <JobFrame><Page title={t("jobs.notFound")}><Link href="/jobs" className="text-accent-text underline">{t("jobs.back")}</Link></Page></JobFrame>;
  return <JobFrame><Page title={job.title} subtitle={<ClientLink name={job.client} />} actions={<><JobStatus job={job} /><Button variant="secondary" onPress={() => useStore.getState().updateJob(job.id, { status: job.status === "active" ? "completed" : "active" })}>{t(job.status === "active" ? "jobs.finish" : "jobs.reopen")}</Button></>}>
    <Link href="/jobs" className="mb-5 inline-flex items-center gap-2 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4" />{t("jobs.back")}</Link>
    <Link href={`/launches?new=1&job=${encodeURIComponent(job.id)}`} className="mb-5 ml-5 inline-flex items-center gap-2 text-sm text-accent-text hover:underline"><Rocket className="size-4" />{t("launches.new")}</Link>
    <div className="mb-5"><AppleSegments label={t("jobs.tabs")} value={tab} onChange={setTab} options={(["budget", "work", "changes"] as const).map((value) => ({ value, label: t(`jobs.${value}`) }))} /></div>
    {tab === "budget" ? <Budget job={job} /> : tab === "work" ? <WorkLog job={job} /> : <Changes job={job} />}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4"><p className="text-xs text-fg-subtle">{t("jobs.local")}</p><Button variant="tertiary" className="text-danger" onPress={() => { useStore.getState().deleteJob(job.id); go("/jobs"); toast(t("jobs.removed"), { action: { label: t("common.undo"), onClick: () => { useStore.getState().restoreJob(job); go(`/jobs?job=${encodeURIComponent(job.id)}`); } } }); }}><Trash />{t("jobs.delete")}</Button></div>
  </Page></JobFrame>;
}
