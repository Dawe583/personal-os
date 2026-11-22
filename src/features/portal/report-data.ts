import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReportDraft } from "@/lib/client-reports";
import type { PortalClientRow } from "./data";

export type ReportDestination = Pick<PortalClientRow, "id" | "name" | "slug" | "project_title">;

export async function listReportDestinations(db: SupabaseClient, signal: AbortSignal): Promise<ReportDestination[]> {
  const grants = await db.from("portal_report_publishers").select("client_id").abortSignal(signal);
  if (grants.error) throw grants.error;
  if (!grants.data.length) return [];
  const { data, error } = await db.from("portal_clients").select("id,name,slug,project_title")
    .in("id", grants.data.map((grant) => grant.client_id)).order("name").abortSignal(signal);
  if (error) throw error;
  return data;
}

export async function publishPortalReport(db: SupabaseClient, clientId: string, weekOf: string, draft: ReportDraft, signal: AbortSignal) {
  const { error } = await db.from("portal_weekly_reports").insert({
    client_id: clientId, week_of: weekOf, title: draft.title.trim(), body: draft.body.trim(),
  }).abortSignal(signal);
  if (error) throw new Error(error.code === "23505" ? "duplicate" : "publish");
}
