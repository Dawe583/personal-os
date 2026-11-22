import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PortalConfig } from "./config";
import { loadPortalApprovals, type PortalApprovals } from "./approval-data";

export type PortalClientRow = {
  id: string;
  slug: string;
  name: string;
  brand_color: string;
  project_title: string;
  status: "on_track" | "needs_attention" | "complete";
  summary: string;
  updated_at: string;
};
export type PortalDeliverable = {
  id: string;
  title: string;
  description: string;
  status: "planned" | "in_progress" | "delivered";
  due_on: string | null;
};
export type PortalFile = { id: string; filename: string; object_key: string };
export type PortalReport = { id: string; week_of: string; title: string; body: string };
export type PortalDashboardData = {
  client: PortalClientRow;
  deliverables: PortalDeliverable[];
  files: PortalFile[];
  reports: PortalReport[] | null;
  approvals: PortalApprovals | null;
};
export type PortalChoice = Pick<PortalClientRow, "slug" | "name" | "project_title">;

const BUCKET = "agency-portal";
let browserClient: { config: PortalConfig; db: SupabaseClient } | undefined;

export function portalDb(config: PortalConfig) {
  if (browserClient?.config.url === config.url && browserClient.config.key === config.key) return browserClient.db;
  let storage: Storage | undefined;
  try { storage = window.sessionStorage; } catch { /* In-memory sessions still work. */ }
  const db = createClient(config.url, config.key, { auth: {
    storage,
    storageKey: "agency-portal-auth-v1",
    persistSession: !!storage,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  } });
  browserClient = { config, db };
  return db;
}

export async function listPortals(db: SupabaseClient, signal: AbortSignal): Promise<PortalChoice[]> {
  const { data, error } = await db.from("portal_clients").select("slug,name,project_title").order("name").abortSignal(signal);
  if (error) throw error;
  return data;
}

export async function loadPortal(db: SupabaseClient, slug: string, signal: AbortSignal): Promise<PortalDashboardData | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) return null;
  const { data: client, error } = await db.from("portal_clients")
    .select("id,slug,name,brand_color,project_title,status,summary,updated_at").eq("slug", slug).abortSignal(signal).maybeSingle();
  if (error) throw error;
  if (!client) return null;

  const [deliverables, files, reports, approvals] = await Promise.all([
    db.from("portal_deliverables").select("id,title,description,status,due_on").eq("client_id", client.id).order("due_on").order("title").abortSignal(signal),
    db.from("portal_files").select("id,filename,object_key").eq("client_id", client.id).order("filename").abortSignal(signal),
    db.from("portal_weekly_reports").select("id,week_of,title,body").eq("client_id", client.id).order("week_of", { ascending: false }).limit(12).abortSignal(signal),
    loadPortalApprovals(db, client.id, signal),
  ]);
  if (deliverables.error) throw deliverables.error;
  if (files.error) throw files.error;
  return { client, deliverables: deliverables.data, files: files.data, reports: reports.data, approvals };
}

export async function downloadPortalFile(db: SupabaseClient, file: PortalFile, signal: AbortSignal) {
  const { data, error } = await db.storage.from(BUCKET).download(file.object_key, {}, { cache: "no-store", signal });
  if (error) throw error;
  return data;
}
