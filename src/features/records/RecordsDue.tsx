"use client";

import { useMemo } from "react";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { ArrowRight } from "@/components/icons";
import { dueSubmissions, submissionDue, submissionsOf } from "@/lib/paperwork";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";

/** Today signal: the most overdue (or soonest due) open submission. */
export function RecordsDue({ today }: { today: string }) {
  const t = useT();
  const paperwork = useStore((s) => s.paperwork);
  const next = useMemo(() => dueSubmissions(submissionsOf(paperwork), today)[0], [paperwork, today]);
  if (!next) return null;
  const days = submissionDue(next, today)!;
  return <Link href="/records" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-bg-elevated p-4 text-sm text-fg">
    <span>{t(days < 0 ? "records.submission.dueOverdue" : "records.submission.dueNext", { title: next.title, days: Math.abs(days) })}</span>
    <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
  </Link>;
}
