"use client";

import { useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarCheck, CaretRight, Flask, Plus, Trash } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { DateInput, type DateDraft } from "@/components/ui/date-fields";
import { Dialog } from "@/components/ui/overlays";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { addDays, dayKey } from "@/lib/dates";
import { decisionHref, MAX_DECISIONS, MAX_DECISION_TEXT, MAX_DECISION_TITLE, NEXT_STEPS, validDecisionPlan, type Decision, type DecisionPlan } from "@/lib/decisions";
import { formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey } from "@/lib/types";
import { useUI } from "@/lib/ui";

const PLAN_FIELDS = ["reason", "experiment", "forecast", "criteria"] as const;
const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

export function DecisionLabView() {
  const t = useT();
  const id = useSearchParams().get("decision");
  const decisions = useStore((state) => state.decisions);
  const [creating, setCreating] = useState(false);
  const today = useToday();
  const selected = decisions.find((entry) => entry.id === id);
  const full = decisions.length >= MAX_DECISIONS;
  const create = <Button variant="primary" disabled={full} onPress={() => setCreating(true)}><Plus />{t("decision.new")}</Button>;
  return (
    <Page title={t("nav.decisions")} subtitle={t("decision.subtitle")} actions={!id && decisions.length > 0 ? create : undefined}>
      {id ? (
        <div className="space-y-4">
          <ShellLink href="/decision-lab" className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-medium text-accent-text hover:underline">
            <ArrowLeft aria-hidden />{t("decision.list")}
          </ShellLink>
          {selected ? <DecisionDetail key={selected.id} decision={selected} today={today} /> : <Card>{t("decision.notFound")}</Card>}
        </div>
      ) : decisions.length ? (
        <div className="space-y-5">
          {full && <p className="text-sm text-fg-muted">{t("decision.limit")}</p>}
          <DecisionSection label={t("decision.active")} empty={t("decision.noActive")} today={today}
            decisions={decisions.filter((item) => !item.review).sort((a, b) => a.reviewOn.localeCompare(b.reviewOn))} />
          <DecisionSection label={t("decision.history")} empty={t("decision.noHistory")} today={today}
            decisions={decisions.filter((item) => item.review).sort((a, b) => b.review!.reviewedAt.localeCompare(a.review!.reviewedAt))} />
        </div>
      ) : (
        <Card className="mx-auto max-w-3xl">
          <EmptyState icon={<Flask weight="duotone" />} title={t("decision.empty")} hint={t("decision.emptyHint")} action={create} />
        </Card>
      )}
      {creating && <StartDialog today={today} close={() => setCreating(false)} onSave={(entry) => {
        setCreating(false);
        window.history.pushState(null, "", decisionHref(entry.id));
      }} />}
    </Page>
  );
}

function Status({ decision, today }: { decision: Decision; today: DayKey }) {
  const t = useT();
  return decision.review ? <Badge>{t("decision.history")}</Badge>
    : decision.reviewOn < today ? <Badge className="bg-danger/10 text-danger">{t("decision.overdue")}</Badge>
    : decision.reviewOn === today ? <Badge className="bg-accent-soft text-accent-text">{t("decision.dueNow")}</Badge>
    : <Badge>{t("decision.active")}</Badge>;
}

function DecisionSection({ label, empty, decisions, today }: { label: string; empty: string; decisions: Decision[]; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  return <section className="space-y-3">
    <h2 className="text-base font-semibold tracking-tight">{label}</h2>
    {decisions.length ? <ul className="grid gap-3 md:grid-cols-2">
      {decisions.map((entry) => <li key={entry.id} className="min-w-0">
        <ShellLink href={decisionHref(entry.id)} prefetch={false} className="group block h-full rounded-(--radius-card) focus-visible:outline-2 focus-visible:outline-accent">
          <Card className="flex h-full items-start gap-3 transition-colors group-hover:border-hairline-strong">
            <div className="min-w-0 flex-1">
              <Status decision={entry} today={today} />
              <p className="mt-2 text-base font-semibold tracking-tight wrap-anywhere">{entry.question}</p>
              <p className="mt-1 flex items-start gap-1.5 text-xs text-fg-muted">
                <CalendarCheck aria-hidden className="size-4 shrink-0" />
                {entry.review
                  ? t("decision.reviewedOn", { date: formatShortDay(locale, dayKey(new Date(entry.review.reviewedAt))) })
                  : <>{t("decision.due")}: {formatShortDay(locale, entry.reviewOn)}</>}
              </p>
            </div>
            <CaretRight aria-hidden className="mt-1 size-4 shrink-0 text-fg-muted" />
          </Card>
        </ShellLink>
      </li>)}
    </ul> : <Card><p className="text-sm text-fg-muted">{empty}</p></Card>}
  </section>;
}

function StartDialog({ today, close, onSave }: { today: DayKey; close: () => void; onSave: (decision: Decision) => void }) {
  const t = useT();
  const tasks = useStore((s) => s.tasks);
  const [reviewOn, setReviewOn] = useState<DayKey>(() => addDays(today, 7));
  const [error, setError] = useState("");
  const dateDraft = useRef<DateDraft>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const chosen = text(data, "choice");
    const plan: DecisionPlan = {
      question: text(data, "question"), options: [text(data, "optionA"), text(data, "optionB")],
      choice: chosen === "1" ? 1 : 0, reason: text(data, "reason"), experiment: text(data, "experiment"),
      forecast: text(data, "forecast"), criteria: text(data, "criteria"), reviewOn, taskId: text(data, "taskId") || undefined,
    };
    if (!dateDraft.current?.isValid() || (chosen !== "0" && chosen !== "1") || reviewOn < today || !validDecisionPlan(plan)) {
      setError(t("decision.badPlan"));
      return;
    }
    const decision = useStore.getState().startDecision(plan);
    if (decision) onSave(decision);
    else setError(t("decision.notSaved"));
  }
  return <Dialog open onOpenChange={close} title={t("decision.new")} description={t("decision.startHint")}>
    <form onSubmit={submit} className="space-y-4">
      <Field label={t("decision.question")}><Input name="question" required maxLength={MAX_DECISION_TITLE} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("decision.optionA")}><Input name="optionA" required maxLength={MAX_DECISION_TITLE} /></Field>
        <Field label={t("decision.optionB")}><Input name="optionB" required maxLength={MAX_DECISION_TITLE} /></Field>
      </div>
      <Field label={t("decision.choice")}>
        <Select name="choice" required defaultValue="">
          <option value="" disabled>{t("decision.choose")}</option>
          <option value="0">{t("decision.optionA")}</option>
          <option value="1">{t("decision.optionB")}</option>
        </Select>
      </Field>
      {PLAN_FIELDS.map((field) => <Field key={field} label={t(`decision.${field}`)}><Textarea name={field} rows={2} required maxLength={MAX_DECISION_TEXT} /></Field>)}
      <Field label={t("decision.due")}><DateInput value={reviewOn} onChange={setReviewOn} required min={today} draftRef={dateDraft} /></Field>
      {tasks.length > 0 && <Field label={t("decision.linkTask")}>
        <Select name="taskId" defaultValue="">
          <option value="">{t("decision.noTask")}</option>
          {tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
        </Select>
      </Field>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onPress={close}>{t("common.cancel")}</Button>
        <Button variant="primary" type="submit">{t("decision.start")}</Button>
      </div>
    </form>
  </Dialog>;
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0">
    <dt className="mb-1 text-xs font-medium text-fg-muted">{label}</dt>
    <dd className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{value}</dd>
  </div>;
}

function DecisionDetail({ decision, today }: { decision: Decision; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const task = useStore((s) => s.tasks.find((entry) => entry.id === decision.taskId));
  const [reviewing, setReviewing] = useState(false);
  const [removing, setRemoving] = useState(false);
  return <>
    <Card strong className="space-y-3">
      <Status decision={decision} today={today} />
      <h2 className="text-xl font-semibold tracking-tight wrap-anywhere sm:text-2xl">{decision.question}</h2>
      <p className="text-sm text-fg-muted">{t("decision.due")}: {formatShortDay(locale, decision.reviewOn)}</p>
    </Card>
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="space-y-4">
        <h3 className="text-base font-semibold">{t("decision.before")}</h3>
        <dl className="space-y-3">
          <DetailRow label={t("decision.optionA")} value={decision.options[0]} />
          <DetailRow label={t("decision.optionB")} value={decision.options[1]} />
          <DetailRow label={t("decision.choice")} value={decision.options[decision.choice]} />
          {PLAN_FIELDS.map((field) => <DetailRow key={field} label={t(`decision.${field}`)} value={decision[field]} />)}
          {decision.taskId && <DetailRow label={t("decision.linkedTask")} value={task
            ? <button type="button" className="min-h-8 text-left text-accent-text underline" onClick={() => useUI.getState().openTask(task.id)}>{task.title}</button>
            : t("decision.missingTask")} />}
        </dl>
      </Card>
      <Card className="space-y-4">
        <h3 className="text-base font-semibold">{t("decision.history")}</h3>
        {decision.review ? <dl className="space-y-3">
          <DetailRow label={t("decision.result")} value={decision.review.result} />
          <DetailRow label={t("decision.learning")} value={decision.review.learning} />
          <DetailRow label={t("decision.next")} value={t(`decision.${decision.review.next}`)} />
        </dl> : <>
          <p className="text-sm text-fg-muted">{t("decision.reviewHint")}</p>
          <Button variant="primary" onPress={() => setReviewing(true)}><CalendarCheck />{t("decision.review")}</Button>
        </>}
      </Card>
    </div>
    <div className="flex justify-end"><Button variant="danger" onPress={() => setRemoving(true)}><Trash />{t("decision.remove")}</Button></div>
    {reviewing && !decision.review && <ReviewDialog decision={decision} close={() => setReviewing(false)} />}
    {removing && <Dialog open onOpenChange={() => setRemoving(false)} title={t("decision.remove")} description={t("decision.removeHint")}>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onPress={() => setRemoving(false)}>{t("common.cancel")}</Button>
        <Button variant="danger" onPress={() => {
          useStore.getState().deleteDecision(decision.id);
          window.history.replaceState(null, "", "/decision-lab");
        }}>{t("common.delete")}</Button>
      </div>
    </Dialog>}
  </>;
}

function ReviewDialog({ decision, close }: { decision: Decision; close: () => void }) {
  const t = useT();
  const [error, setError] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = NEXT_STEPS.find((item) => item === data.get("next"));
    const saved = next && useStore.getState().reviewDecision(decision.id, { result: text(data, "result"), learning: text(data, "learning"), next });
    if (saved) close();
    else setError(true);
  }
  return <Dialog open onOpenChange={close} title={t("decision.review")}>
    <form onSubmit={submit} className="space-y-4">
      <dl className="space-y-3 rounded-xl border border-hairline bg-fill p-3">
        <DetailRow label={t("decision.forecast")} value={decision.forecast} />
        <DetailRow label={t("decision.criteria")} value={decision.criteria} />
      </dl>
      <Field label={t("decision.result")}><Textarea name="result" required rows={3} maxLength={MAX_DECISION_TEXT} /></Field>
      <Field label={t("decision.learning")}><Textarea name="learning" required rows={3} maxLength={MAX_DECISION_TEXT} /></Field>
      <Field label={t("decision.next")}><Select name="next" required defaultValue="">
        <option value="" disabled>{t("decision.choose")}</option>
        {NEXT_STEPS.map((step) => <option key={step} value={step}>{t(`decision.${step}`)}</option>)}
      </Select></Field>
      {error && <p role="alert" className="text-sm text-danger">{t("decision.badReview")}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onPress={close}>{t("common.cancel")}</Button>
        <Button variant="primary" type="submit">{t("decision.saveReview")}</Button>
      </div>
    </form>
  </Dialog>;
}
