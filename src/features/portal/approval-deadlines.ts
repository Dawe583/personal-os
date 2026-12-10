import type { ApprovalRequest } from "./approval-data";
import type { PortalDeliverable } from "./data";

const UTC_DAY_MS = 86_400_000;

export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const instant = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(instant.getTime()) && utcDay(instant) === value;
}

export type OverdueApproval = { id: string; title: string; reviewBy: string };

/** Intersect approval requests with this portal's already scoped deliverables. */
export function findOverdueApprovals(
  deliverables: readonly PortalDeliverable[],
  requests: readonly ApprovalRequest[],
  decided: ReadonlySet<string>,
  today: string,
): OverdueApproval[] {
  if (!isCalendarDate(today)) return [];
  const deadlines = new Map(requests.map(({ deliverable_id, review_by }) => [deliverable_id, review_by]));
  const overdue: OverdueApproval[] = [];
  for (const { id, title, status } of deliverables) {
    const reviewBy = deadlines.get(id);
    if (status === "delivered" && !decided.has(id) && reviewBy && reviewBy < today && isCalendarDate(reviewBy)) {
      overdue.push({ id, title, reviewBy });
    }
  }
  return overdue.sort((a, b) => a.reviewBy.localeCompare(b.reviewBy) || a.title.localeCompare(b.title));
}

/** Wake only at midnight UTC, or when the tab becomes visible again. */
export function subscribeToUtcDay(onChange: () => void): () => void {
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { onChange(); schedule(); }, UTC_DAY_MS - Date.now() % UTC_DAY_MS);
  }
  function onVisibilityChange() {
    if (document.visibilityState === "visible") { onChange(); schedule(); }
  }
  schedule();
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
