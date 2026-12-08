"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@heroui/react/button";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { Select } from "@heroui/react/select";
import { Label } from "@heroui/react/label";
import { ListBox } from "@heroui/react/list-box";
import { TextArea } from "@heroui/react/textarea";
import { ArrowLeft, ArrowRight, ArrowSquareOut, CheckCircle, DownloadSimple, ListChecks, Plus, Rocket, ShieldCheck, Trash, WarningCircle } from "@/components/icons";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { Page } from "@/components/shell/Page";
import { Button as UiButton, Card, CardHeader, EmptyState, Field, ProgressBar, Stat } from "@/components/ui/primitives";
import { APPLE_THEME, AppleSegments, ClientPicker, JobFrame, navigateJobOffline } from "@/features/jobs/ui";
import { matches } from "@/lib/domain";
import { useLocale, useT } from "@/lib/i18n";
import { assessLaunch, launchBlockers, launchClientSummary, MAX_LAUNCHES, type LaunchCheck, type LaunchResult, type LaunchRun } from "@/lib/launches";
import { DraftPanel } from "@/features/voice/DraftPanel";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { toast } from "sonner";
import "./launches.css";

function useGo() {
  const router = useRouter();
  return (href: string) => { if (!navigateJobOffline(href)) router.push(href); };
}
const runHref = (id: string) => `/launches?run=${encodeURIComponent(id)}`;
const runState = (run: LaunchRun) => run.handedOverAt ? "handedOver" : launchBlockers(run).length ? "inProgress" : "ready";

function Status({ run }: { run: LaunchRun }) {
  const t = useT();
  const state = runState(run);
  return <span className="launch-badge" data-tone={state === "inProgress" ? "neutral" : "success"}>{state !== "inProgress" && <CheckCircle aria-hidden className="size-3.5" />}{t(`launches.${state}`)}</span>;
}

function CreateRun({ initialJobId, close, created }: { initialJobId?: string; close: () => void; created: (run: LaunchRun) => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const initial = jobs.find((j) => j.id === initialJobId);
  const [jobId, setJobId] = useState(initial?.id ?? "none");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [client, setClient] = useState(initial?.client ?? "");
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const run = useStore.getState().addLaunch({ title, client, ...(jobId !== "none" ? { jobId } : {}) });
    if (run) { toast.success(t("launches.created")); created(run); }
    else toast.error(t("launches.createFailed"));
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><Rocket /></Modal.Icon><Modal.Heading>{t("launches.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <div className="rounded-2xl border border-hairline bg-fill p-4"><p className="text-sm font-semibold">{t("launches.template")}</p><p className="mt-1 text-xs leading-relaxed text-fg-muted">{t("launches.templateHint")}</p></div>
      {jobs.length > 0 && <Select value={jobId} onChange={(key) => { const next = String(key); setJobId(next); const job = jobs.find((j) => j.id === next); if (job) { setTitle(job.title); setClient(job.client); } }}>
        <Label>{t("launches.linkJob")}</Label><Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
        <Select.Popover className={APPLE_THEME}><ListBox><ListBox.Item id="none" textValue={t("launches.standalone")}><Label>{t("launches.standalone")}</Label><ListBox.ItemIndicator /></ListBox.Item>{jobs.map((j) => <ListBox.Item key={j.id} id={j.id} textValue={`${j.title} · ${j.client}`}><Label>{j.title} · {j.client}</Label><ListBox.ItemIndicator /></ListBox.Item>)}</ListBox></Select.Popover>
      </Select>}
      <Field label={t("launches.title")}><Input autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <ClientPicker label={t("jobs.client")} value={client} onChange={setClient} clients={[...new Set(jobs.map((j) => j.client))]} />
      <p className="text-xs leading-relaxed text-fg-muted">{t("launches.manualHint")}</p>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button variant="tertiary" type="button" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!title.trim() || !client.trim()}>{t("launches.start")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function Overview() {
  const t = useT();
  const go = useGo();
  const params = useSearchParams();
  const runs = useStore((s) => s.launches);
  const [manuallyAdding, setManuallyAdding] = useState(false);
  const requested = params.has("new");
  const adding = requested || manuallyAdding;
  const initialJobId = requested ? params.get("job") ?? undefined : undefined;
  const changeAdding = (next: boolean) => {
    setManuallyAdding(next);
    if (!next) {
      // Consume the job entry request without fetching route payloads, including offline.
      const url = new URL(window.location.href);
      url.searchParams.delete("new");
      url.searchParams.delete("job");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"active" | "handedOver" | "all">("active");
  const open = runs.filter((r) => !r.handedOverAt);
  const shown = runs.filter((r) => (filter === "all" || (filter === "handedOver" ? !!r.handedOverAt : !r.handedOverAt)) && matches(`${r.title} ${r.client}`, query)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const newLaunchModal = (trigger: ReactNode) => <Modal isOpen={adding} onOpenChange={changeAdding}>{trigger}<Modal.Backdrop className={APPLE_THEME}><Modal.Container scroll="inside"><CreateRun key={initialJobId ?? "standalone"} initialJobId={initialJobId} close={() => changeAdding(false)} created={(run) => { changeAdding(false); go(runHref(run.id)); }} /></Modal.Container></Modal.Backdrop></Modal>;
  return <Page
    title={t("nav.launches")}
    subtitle={t("launches.subtitle")}
    hideActionsOnMobile
    hideCaptureOnMobile
    actions={newLaunchModal(<Button onPress={() => changeAdding(true)} isDisabled={runs.length >= MAX_LAUNCHES}><Plus />{t("launches.new")}</Button>)}
    mobileActions={newLaunchModal(<UiButton isIconOnly variant="primary" aria-label={t("launches.new")} onPress={() => changeAdding(true)} isDisabled={runs.length >= MAX_LAUNCHES}><Plus weight="bold" /></UiButton>)}
  >
    <div className="compact-overview grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3" data-testid="launch-metrics"><Card className="p-3 sm:p-4"><Stat icon={<ListChecks weight="duotone" />} label={t("launches.inProgress")} value={open.filter((r) => launchBlockers(r).length).length} wrapLabel /></Card><Card className="p-3 sm:p-4"><Stat icon={<ShieldCheck weight="duotone" />} label={t("launches.ready")} value={open.filter((r) => !launchBlockers(r).length).length} wrapLabel /></Card><Card className="col-span-2 p-3 sm:col-span-1 sm:p-4"><Stat icon={<CheckCircle weight="duotone" />} label={t("launches.handedOver")} value={runs.length - open.length} wrapLabel /></Card></div>
    <Card className="mt-5"><div className="flex flex-wrap items-center justify-between gap-3"><AppleSegments label={t("launches.filter")} value={filter} onChange={setFilter} options={[{ value: "active", label: t("jobs.active") }, { value: "handedOver", label: t("launches.handedOver") }, { value: "all", label: t("jobs.all") }]} /><Input aria-label={t("launches.search")} placeholder={t("launches.search")} value={query} onChange={(e) => setQuery(e.target.value)} className="w-full sm:max-w-64" /></div>
      {shown.length ? <div className="mt-5 divide-y divide-hairline" data-testid="launch-list">{shown.map((run) => <Link key={run.id} href={runHref(run.id)} className="launch-row group flex items-center gap-3 rounded-xl px-2 py-4 sm:gap-4"><span className="module-tile hidden size-11 shrink-0 rounded-2xl sm:grid"><Rocket weight="duotone" className="size-6" /></span><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{run.title}</p><p className="mt-1 break-words text-xs text-fg-muted">{run.client} · {run.template.title} v{run.template.version}</p><div className="mt-2 flex flex-wrap items-center gap-2"><Status run={run} /><span className="tabular text-xs text-fg-subtle">{run.checks.length - launchBlockers(run).length}/{run.checks.length}</span></div></div><ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-1" /></Link>)}</div> : <EmptyState icon={<Rocket />} title={t(query || runs.length ? "jobs.noMatch" : "launches.empty")} hint={t("launches.emptyHint")} />}
    </Card><p className="mt-4 text-xs text-fg-subtle">{t("launches.local")}</p>
  </Page>;
}

function AssessmentForm({ run, check, close }: { run: LaunchRun; check: LaunchCheck; close: () => void }) {
  const t = useT();
  const [result, setResult] = useState<LaunchResult>(check.result === "pending" ? "passed" : check.result);
  const [note, setNote] = useState(check.note);
  const [url, setUrl] = useState(check.evidenceUrl);
  const [reason, setReason] = useState(check.exceptionReason);
  const input = { result, note, evidenceUrl: url, exceptionReason: reason };
  const canSave = assessLaunch(run, check.id, input, new Date().toISOString()) !== run;
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSave) return;
    useStore.getState().assessLaunch(run.id, check.id, input);
    close(); toast.success(t("launches.saved"));
  };
  return <Modal.Dialog><form onSubmit={save} className="flex min-h-0 flex-col">
    <Modal.CloseTrigger aria-label={t("common.close")} /><Modal.Header><Modal.Heading>{check.title}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4"><p className="text-sm leading-relaxed text-fg-muted">{check.instruction}</p>
      <div className="launch-results"><AppleSegments label={t("launches.result")} value={result} onChange={setResult} options={(["passed", "failed", "waived", "pending"] as const).map((value) => ({ value, label: t(`launches.${value}`) }))} /></div>
      {result !== "pending" && <>
        <Field label={t("launches.note")}><TextArea autoFocus rows={3} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("launches.noteHint")} /></Field>
        <Field label={t("launches.evidence")}><Input type="url" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
        {result === "waived" && <Field label={t("launches.exceptionReason")}><TextArea required rows={3} maxLength={4000} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        <p className="text-xs leading-relaxed text-fg-muted">{t("launches.evidenceHint")}</p>
      </>}
    </Modal.Body><Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="tertiary" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!canSave}>{t("launches.saveResult")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function CheckCard({ run, check, index }: { run: LaunchRun; check: LaunchCheck; index: number }) {
  const t = useT();
  const locale = useLocale();
  const task = useStore((s) => s.tasks.find((task) => task.id === check.taskId));
  const [editing, setEditing] = useState(false);
  return <Card className="launch-check" data-testid={`launch-check-${check.id}`}>
    <div className="flex items-start gap-3"><span className="launch-step tabular" data-result={check.result}>{check.result === "passed" ? <CheckCircle aria-hidden className="size-5" /> : String(index + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">{check.title}</h2><span className="launch-badge" data-tone={check.result === "failed" ? "danger" : check.result === "passed" ? "success" : "neutral"}>{t(`launches.${check.result}`)}</span></div><p className="mt-2 text-xs leading-relaxed text-fg-muted">{check.instruction}</p></div></div>
    {check.checkedAt && <div className="mt-4 space-y-2 rounded-xl bg-fill p-3 text-xs leading-relaxed"><p className="whitespace-pre-wrap break-words">{check.note}</p>{check.evidenceUrl && <a href={check.evidenceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-accent-text underline"><span className="truncate">{t("launches.openEvidence")}</span><ArrowSquareOut className="size-3 shrink-0" /></a>}{check.result === "waived" && <p className="whitespace-pre-wrap break-words"><strong>{t("launches.exceptionReason")}:</strong> {check.exceptionReason}</p>}<p className="text-[11px] text-fg-subtle">{new Date(check.checkedAt).toLocaleString(locale)}</p></div>}
    <div className="mt-4 flex flex-wrap gap-2">{!run.handedOverAt && <Modal isOpen={editing} onOpenChange={setEditing}><Button variant="secondary" size="sm" onPress={() => setEditing(true)}>{t(check.result === "pending" ? "launches.record" : "launches.edit")}</Button><Modal.Backdrop className={APPLE_THEME}><Modal.Container scroll="inside"><AssessmentForm key={`${check.checkedAt}:${check.result}`} run={run} check={check} close={() => setEditing(false)} /></Modal.Container></Modal.Backdrop></Modal>}
      {task ? <Button size="sm" variant="tertiary" onPress={() => useUI.getState().openTask(task.id)}>{t("launches.openTask")}</Button> : !run.handedOverAt && (check.result === "failed" || check.result === "waived") && <Button size="sm" variant="tertiary" onPress={() => { if (useStore.getState().launchExceptionTask(run.id, check.id)) toast.success(t("launches.taskCreated")); }}><Plus />{t("launches.createTask")}</Button>}
    </div>
    {(check.result === "failed" || check.result === "waived") && <p className="mt-3 text-xs leading-relaxed text-fg-subtle">{t("launches.taskPrivacy")}</p>}
  </Card>;
}

function Handover({ run }: { run: LaunchRun }) {
  const t = useT();
  const locale = useLocale();
  const blockers = launchBlockers(run);
  const summary = launchClientSummary(run, locale);
  const download = () => {
    if (!summary) return;
    const url = URL.createObjectURL(new Blob([summary], { type: "text/plain;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `handover-${run.id}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return <Card data-testid="launch-handover"><CardHeader icon={<ShieldCheck weight="duotone" />} title={t("launches.clientSummary")} />
    {summary ? <><p className="mb-4 text-xs leading-relaxed text-fg-muted">{t("launches.safeHint")}</p><pre className="launch-summary rounded-xl bg-fill p-4 text-xs leading-relaxed" data-testid="launch-client-text">{summary}</pre><div className="mt-4 flex flex-wrap gap-2"><Button variant="secondary" onPress={download}><DownloadSimple />{t("launches.download")}</Button><Button variant="tertiary" onPress={async () => { try { await navigator.clipboard.writeText(summary); toast.success(t("launches.copied")); } catch { toast.error(t("jobs.copyFailed")); } }}>{t("launches.copy")}</Button></div><div className="mt-4"><DraftPanel kind="handover" subject={run.title} context={{ title: run.title, client: run.client, summary: summary.slice(0, 2000) }} /></div></> : <div className="rounded-2xl border border-hairline bg-fill p-4"><WarningCircle aria-hidden className="mb-3 size-6 text-fg-muted" /><p className="text-sm font-medium">{t("launches.blocked", { count: blockers.length })}</p><ul className="mt-3 space-y-2 text-xs text-fg-muted">{blockers.map((c) => <li key={c.id} className="flex items-start gap-2"><span className="mt-1 size-1 shrink-0 rounded-full bg-current" />{c.title}</li>)}</ul><p className="mt-4 text-xs leading-relaxed text-fg-subtle">{t("launches.blockedHint")}</p></div>}
    <div className="mt-5 border-t border-hairline pt-4">{run.handedOverAt ? <p className="text-xs leading-relaxed text-fg-muted">{t("launches.locked")}</p> : <><p className="mb-3 text-xs leading-relaxed text-fg-muted">{t("launches.handoverHint")}</p><Button className="w-full" isDisabled={!summary} onPress={() => { useStore.getState().handOverLaunch(run.id); toast.success(t("launches.handedOverToast")); }}><CheckCircle />{t("launches.markHandedOver")}</Button></>}</div>
  </Card>;
}

function Detail({ id }: { id: string }) {
  const t = useT();
  const go = useGo();
  const run = useStore((s) => s.launches.find((r) => r.id === id));
  const jobExists = useStore((s) => run?.jobId && s.jobs.some((j) => j.id === run.jobId));
  if (!run) return <Page title={t("launches.notFound")}><Link href="/launches" className="text-accent-text underline">{t("launches.back")}</Link></Page>;
  const blockers = launchBlockers(run);
  const resolved = run.checks.length - blockers.length;
  return <Page title={run.title} subtitle={run.client} actions={<Status run={run} />}>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><Link href="/launches" className="inline-flex items-center gap-2 text-sm text-fg-muted"><ArrowLeft className="size-4" />{t("launches.back")}</Link>{jobExists && <Link href={`/jobs?job=${encodeURIComponent(run.jobId!)}`} className="text-xs text-accent-text underline">{t("offers.openJob")}</Link>}</div>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-bg-elevated p-4"><div className="flex items-center gap-3"><ListChecks aria-hidden className="size-5 text-accent-text" /><div><p className="text-sm font-medium">{run.template.title} <span className="text-fg-muted">v{run.template.version}</span></p><p className="mt-1 text-xs text-fg-subtle">{t("launches.versionHint")}</p></div></div><div className="min-w-32"><p className="tabular mb-2 text-right text-xs text-fg-muted">{t("launches.progress", { count: resolved, total: run.checks.length })}</p><ProgressBar label={t("launches.progress", { count: resolved, total: run.checks.length })} value={resolved / run.checks.length} /></div></div>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><div className="space-y-3">{run.checks.map((check, index) => <CheckCard key={check.id} run={run} check={check} index={index} />)}</div><div className="xl:sticky xl:top-5"><Handover run={run} /></div></div>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4"><p className="max-w-lg text-xs leading-relaxed text-fg-subtle">{t("launches.local")}</p><Button variant="tertiary" className="text-danger" onPress={() => { useStore.getState().deleteLaunch(run.id); go("/launches"); toast(t("launches.removed"), { action: { label: t("common.undo"), onClick: () => { useStore.getState().restoreLaunch(run); go(runHref(run.id)); } } }); }}><Trash />{t("launches.delete")}</Button></div>
  </Page>;
}

export function LaunchesView() {
  const params = useSearchParams();
  const id = params.get("run");
  return <JobFrame><div className="launches-theme">{id ? <Detail key={id} id={id} /> : <Overview />}</div></JobFrame>;
}
