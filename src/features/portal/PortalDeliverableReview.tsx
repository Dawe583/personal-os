import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays } from "@/components/icons";
import { FEEDBACK_LIMIT, type ApprovalDecision, type ApprovalInput, type ApprovalRequest, type SubmitApproval } from "./approval-data";

const formatDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function PortalDeliverableReview({ request, outcome, onDecision, submit }: {
  request: ApprovalRequest; outcome?: ApprovalDecision; onDecision: (decision: ApprovalDecision) => void; submit?: SubmitApproval;
}) {
  const [choice, setChoice] = useState<ApprovalInput["decision"]>();
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!submit || !choice || active.current || (choice === "changes_requested" && !feedback.trim())) return;
    const controller = new AbortController();
    active.current = controller;
    setSaving(true);
    setError(false);
    try {
      const result = await submit(request.deliverable_id, {
        decision: choice,
        feedback: choice === "changes_requested" ? feedback.trim() : "",
      }, controller.signal);
      if (result.deliverable_id !== request.deliverable_id) throw new Error("Approval does not match the request");
      if (!controller.signal.aborted) onDecision(result);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return <div className="portal-review">
    <div role="status">
      <div className="portal-review-meta">
        <span className="portal-chip" data-status={outcome?.decision ?? "pending_review"}>
          {outcome?.decision === "approved" ? "Approved" : outcome?.decision === "changes_requested" ? "Changes requested" : "Awaiting approval"}
        </span>
        {outcome ? <span className="portal-date">Decided <time dateTime={outcome.decided_at}>{formatDate.format(new Date(outcome.decided_at))}</time></span>
          : request.review_by && <span className="portal-date"><CalendarDays size={14} aria-hidden /> Review by <time dateTime={request.review_by}>{formatDate.format(new Date(request.review_by + "T00:00:00Z"))}</time></span>}
      </div>
      {outcome?.feedback && <p>{outcome.feedback}</p>}
    </div>
    {!outcome && submit && (choice ? <form className="portal-form portal-review-form" onSubmit={(event) => void send(event)}>
      {choice === "changes_requested" && <label>What should change?
        <textarea rows={3} required maxLength={FEEDBACK_LIMIT} disabled={saving} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
      </label>}
      <p>This decision can’t be changed after you send it.</p>
      {error && <p className="portal-error" role="alert">Could not submit the decision. Check your connection and try again.</p>}
      <div className="portal-actions">
        <button type="submit" className="portal-button" disabled={saving || (choice === "changes_requested" && !feedback.trim())}>
          {saving ? "Sending…" : choice === "approved" ? "Confirm approval" : "Send change request"}
        </button>
        <button type="button" className="portal-secondary" disabled={saving} onClick={() => { setChoice(undefined); setError(false); }}>Cancel</button>
      </div>
    </form> : <div className="portal-actions">
      <button type="button" className="portal-button" onClick={() => setChoice("approved")}>Approve</button>
      <button type="button" className="portal-secondary" onClick={() => setChoice("changes_requested")}>Request changes</button>
    </div>)}
  </div>;
}
