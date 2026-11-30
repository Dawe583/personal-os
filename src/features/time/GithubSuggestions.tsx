"use client";

import { Checkbox } from "@heroui/react/checkbox";
import { Label } from "@heroui/react/label";
import { Input } from "@heroui/react/input";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowsClockwise, Check, GithubLogo, GitPullRequest, X } from "@/components/icons";
import { Button, Card, CardHeader, EmptyState } from "@/components/ui/primitives";
import { AppleSelect, useJobFormat } from "@/features/jobs/ui";
import { formatDayMonth } from "@/lib/format";
import type { GithubSnapshot } from "@/lib/github";
import { cachedSnapshot, fetchSnapshot, saveSnapshot } from "@/lib/github-client";
import { githubNote, handledGithubIds, markGithubHandled, suggestGithubEntries, type GithubSuggestion } from "@/lib/github-time";
import { useOnline, useToday } from "@/lib/hooks";
import { plural, useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { jobRateMinorPerHour } from "@/lib/time";
import type { ID } from "@/lib/types";
import { cn } from "@/lib/utils";

const NO_JOB = "__none";

interface Edit {
  minutes: string;
  jobId: string;
  billable: boolean;
}

function SuggestionRow({ suggestion, jobs, onDone }: { suggestion: GithubSuggestion; jobs: ReturnType<typeof useStore.getState>["jobs"]; onDone: (id: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const [edit, setEdit] = useState<Edit>({ minutes: String(suggestion.minutes), jobId: suggestion.jobId ?? "", billable: !!suggestion.jobId });
  const [touched, setTouched] = useState(false);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const job = jobs.find((j) => j.id === edit.jobId);
  const minutesText = touched ? edit.minutes : String(suggestion.minutes);
  const minutes = Number(minutesText);
  const valid = Number.isInteger(minutes) && minutes > 0 && minutes <= 1440;
  const jobOptions = [{ id: NO_JOB, label: t("time.timer.none") }, ...jobs.filter((j) => j.status === "active" || j.id === edit.jobId).map((j) => ({ id: j.id, label: j.title }))];
  const summary = [
    plural(locale, suggestion.commits, [t("time.gh.commits.one", { n: suggestion.commits }), t("time.gh.commits.few", { n: suggestion.commits }), t("time.gh.commits.many", { n: suggestion.commits })]),
    suggestion.prs ? plural(locale, suggestion.prs, [t("time.gh.prs.one", { n: suggestion.prs }), t("time.gh.prs.few", { n: suggestion.prs }), t("time.gh.prs.many", { n: suggestion.prs })]) : null,
  ].filter(Boolean).join(" · ");
  const confirm = () => {
    if (!valid || saving.current) return;
    saving.current = true;
    setBusy(true);
    const entry = useStore.getState().addTimeEntry({
      date: suggestion.date,
      minutes,
      billable: edit.billable,
      jobId: edit.jobId || undefined,
      clientId: job?.client,
      rateMinorPerHour: job ? jobRateMinorPerHour(job) : undefined,
      currency: job?.currency,
      note: githubNote(suggestion),
    });
    if (!entry) { saving.current = false; setBusy(false); return; }
    onDone(suggestion.id);
    toast.success(t("time.gh.logged", { minutes }));
  };
  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -12 }} className="rounded-2xl border border-hairline p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="w-16 shrink-0 text-xs tabular text-fg-muted">{formatDayMonth(locale, suggestion.date)}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{suggestion.repo}</span>
        <span className="flex items-center gap-1.5 text-xs text-fg-subtle"><GitPullRequest className="size-3.5" />{summary}</span>
      </div>
      {suggestion.titles.length > 0 && <p className="mt-1 truncate text-xs text-fg-subtle sm:pl-[4.75rem]">{suggestion.titles.join(" · ")}</p>}
      <div className="mt-2.5 flex flex-wrap items-end gap-2.5 sm:pl-[4.75rem]">
        <div className="w-16 shrink-0 sm:w-20">
          <Input className="w-full min-w-0" aria-label={t("time.entry.minutes")} inputMode="numeric" value={minutesText} onChange={(e) => { setTouched(true); setEdit((s) => ({ ...s, minutes: e.target.value })); }} />
        </div>
        <div className="min-w-0 flex-1 basis-32 sm:min-w-36">
          <AppleSelect label={t("time.timer.job")} hideLabel value={edit.jobId || NO_JOB} onChange={(v) => setEdit((s) => ({ ...s, jobId: v === NO_JOB ? "" : v }))} options={jobOptions} />
        </div>
        <Checkbox isSelected={edit.billable} onChange={(v) => setEdit((s) => ({ ...s, billable: v }))}>
          <Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><Label className="text-xs">{t("time.entry.billable")}</Label></Checkbox.Content>
        </Checkbox>
        <div className="ml-auto flex gap-1.5">
          <Button size="sm" variant="glass" onPress={() => onDone(suggestion.id)} aria-label={t("time.gh.dismiss")}><X /></Button>
          <Button size="sm" isDisabled={!valid || busy} onPress={confirm}><Check />{t("time.gh.add")}</Button>
        </div>
      </div>
    </motion.li>
  );
}

/** Suggested draft time entries from recent GitHub commits and PRs, confirmed into the day log with one click. */
export function GithubSuggestions() {
  const t = useT();
  const router = useRouter();
  const today = useToday();
  const online = useOnline();
  const login = useStore((s) => s.settings.githubLogin);
  const hydrated = useStore((s) => s.hydrated);
  const jobs = useStore((s) => s.jobs);
  const entries = useStore((s) => s.timeEntries);
  const { hours } = useJobFormat();
  const [snap, setSnap] = useState<GithubSnapshot>();
  const [busy, setBusy] = useState(false);
  const [handled, setHandled] = useState<Set<ID>>(() => handledGithubIds());
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the offline copy lives outside React
  useEffect(() => { if (hydrated && login) setSnap(cachedSnapshot(login)); }, [hydrated, login]);
  const suggestions = useMemo(
    () => (snap?.activity ? suggestGithubEntries(snap.activity, jobs, handled, entries, today) : []),
    [snap, jobs, handled, entries, today],
  );
  const refresh = async () => {
    if (!login) return;
    setBusy(true);
    try {
      const next = await fetchSnapshot(login);
      // A failed events request yields no activity; keep the cached one rather than lose suggestions.
      next.activity ??= snap?.activity;
      saveSnapshot(next);
      setSnap(next);
    } catch {
      toast.error(t("gh.err.network"));
    } finally {
      setBusy(false);
    }
  };
  const done = (id: string) => setHandled(markGithubHandled(id));

  if (!login) {
    return (
      <Card data-testid="time-github">
        <CardHeader icon={<GithubLogo />} title={t("time.gh.title")} />
        <EmptyState icon={<GithubLogo />} title={t("time.gh.unconfigured")} action={<Button variant="glass" onPress={() => router.push("/github")}><GithubLogo />{t("time.gh.connect")}</Button>} />
      </Card>
    );
  }

  return (
    <Card data-testid="time-github">
      <CardHeader icon={<GithubLogo />} title={t("time.gh.title")} action={<Button size="sm" variant="ghost" onPress={refresh} disabled={busy || !online} aria-label={t("time.gh.refresh")}><ArrowsClockwise className={cn(busy && "animate-spin")} /></Button>} />
      {suggestions.length === 0 ? (
        <EmptyState icon={<GithubLogo />} title={t("time.gh.empty")} action={online ? <Button variant="glass" onPress={refresh} disabled={busy}><ArrowsClockwise className={cn(busy && "animate-spin")} />{t("time.gh.refresh")}</Button> : undefined} />
      ) : (
        <>
          <p className="mb-2 text-xs text-fg-muted">{t("time.gh.hint", { hours: hours(suggestions.reduce((s, g) => s + g.minutes, 0)) })}</p>
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {suggestions.slice(0, 12).map((s) => <SuggestionRow key={s.id} suggestion={s} jobs={jobs} onDone={done} />)}
            </AnimatePresence>
          </ul>
        </>
      )}
    </Card>
  );
}
