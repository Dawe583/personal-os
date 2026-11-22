import type { SupabaseClient } from "@supabase/supabase-js";

export const FEEDBACK_LIMIT = 1200;
export type ApprovalInput = { decision: "approved" | "changes_requested"; feedback: string };
export type ApprovalDecision = ApprovalInput & { deliverable_id: string; decided_at: string };
export type ApprovalRequest = { deliverable_id: string; review_by: string | null };
export type PortalApprovals = { canReview: boolean; requests: ApprovalRequest[]; decisions: ApprovalDecision[] };
export type SubmitApproval = (deliverableId: string, input: ApprovalInput, signal: AbortSignal) => Promise<ApprovalDecision>;

const DECISION_COLUMNS = "deliverable_id,decision,feedback,decided_at";

export async function loadPortalApprovals(db: SupabaseClient, clientId: string, signal: AbortSignal): Promise<PortalApprovals | null> {
  const [requests, decisions, reviewers] = await Promise.all([
    db.from("portal_approval_requests").select("deliverable_id,review_by").eq("client_id", clientId).abortSignal(signal),
    db.from("portal_approval_decisions").select(DECISION_COLUMNS).eq("client_id", clientId).abortSignal(signal),
    db.from("portal_approval_reviewers").select("client_id").eq("client_id", clientId).abortSignal(signal),
  ]);
  if (requests.error || decisions.error || reviewers.error) return null;
  return { requests: requests.data, decisions: decisions.data as ApprovalDecision[], canReview: reviewers.data.length > 0 };
}

export async function submitPortalApproval(
  db: SupabaseClient, clientId: string, deliverableId: string, input: ApprovalInput, signal: AbortSignal,
): Promise<ApprovalDecision> {
  const { data, error } = await db.from("portal_approval_decisions")
    .insert({ client_id: clientId, deliverable_id: deliverableId, decision: input.decision, feedback: input.feedback.trim() })
    .select(DECISION_COLUMNS).abortSignal(signal).single();
  if (!error) return data as ApprovalDecision;
  if (error.code !== "23505") throw error;
  const existing = await db.from("portal_approval_decisions").select(DECISION_COLUMNS)
    .eq("client_id", clientId).eq("deliverable_id", deliverableId).abortSignal(signal).single();
  if (existing.error) throw existing.error;
  return existing.data as ApprovalDecision;
}
